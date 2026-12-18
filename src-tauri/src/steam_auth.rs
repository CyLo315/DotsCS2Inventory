//! Steam OpenID 2.0 sign-in through the user's default browser and a one-shot loopback listener.
//! The app never sees a password: Steam's own page handles the login and returns a signed
//! assertion, which is verified with Steam (check_authentication) before the SteamID64 is accepted.
use crate::error::{AppError, AppResult};
use crate::http::{Http, Provider};
use reqwest::Url;
use std::collections::HashMap;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

pub const STEAM_OPENID: &str = "https://steamcommunity.com/openid/login";
const NS: &str = "http://specs.openid.net/auth/2.0";
const SELECT: &str = "http://specs.openid.net/auth/2.0/identifier_select";
const CLAIMED_PREFIX: &str = "https://steamcommunity.com/openid/id/";
pub const TIMEOUT: Duration = Duration::from_secs(300);

pub fn login_url(return_to: &str, realm: &str) -> String {
    Url::parse_with_params(
        STEAM_OPENID,
        &[
            ("openid.ns", NS),
            ("openid.mode", "checkid_setup"),
            ("openid.return_to", return_to),
            ("openid.realm", realm),
            ("openid.identity", SELECT),
            ("openid.claimed_id", SELECT),
        ],
    )
    .expect("static URL is valid")
    .to_string()
}

/// Parses the query string of the callback request path.
pub fn parse_query(path: &str) -> HashMap<String, String> {
    Url::parse(&format!("http://127.0.0.1{path}"))
        .map(|u| u.query_pairs().into_owned().collect())
        .unwrap_or_default()
}

/// A SteamID64 for an individual account: 17 digits starting with 7656119.
pub fn valid_steamid64(id: &str) -> bool {
    id.len() == 17 && id.starts_with("7656119") && id.bytes().all(|b| b.is_ascii_digit())
}

/// Checks the assertion locally before asking Steam. Returns the SteamID64.
pub fn validate_assertion(p: &HashMap<String, String>, expected_return_to: &str) -> AppResult<String> {
    let get = |k: &str| p.get(k).map(String::as_str).unwrap_or("");
    if get("openid.mode") == "cancel" {
        return Err(AppError::new("auth_cancelled", "Sign-in was cancelled on the Steam page"));
    }
    if get("openid.mode") != "id_res" {
        return Err(AppError::new("auth_failed", "Steam did not return a sign-in result"));
    }
    if get("openid.ns") != NS || get("openid.op_endpoint") != STEAM_OPENID {
        return Err(AppError::new("auth_failed", "The sign-in response did not come from Steam"));
    }
    if get("openid.return_to") != expected_return_to {
        return Err(AppError::new("auth_failed", "The sign-in response was meant for a different request"));
    }
    let claimed = get("openid.claimed_id");
    if claimed != get("openid.identity") {
        return Err(AppError::new("auth_failed", "Inconsistent Steam identity in the response"));
    }
    let id = claimed.strip_prefix(CLAIMED_PREFIX).unwrap_or("");
    if !valid_steamid64(id) {
        return Err(AppError::new("auth_failed", "Steam returned an unexpected account id"));
    }
    for k in ["openid.sig", "openid.signed", "openid.assoc_handle", "openid.response_nonce"] {
        if get(k).is_empty() {
            return Err(AppError::new("auth_failed", format!("Missing {k} in the Steam response")));
        }
    }
    Ok(id.to_string())
}

/// Form for check_authentication: the same openid.* fields with mode switched.
pub fn verification_form(p: &HashMap<String, String>) -> Vec<(String, String)> {
    let mut form: Vec<(String, String)> = p
        .iter()
        .filter(|(k, _)| k.starts_with("openid.") && k.as_str() != "openid.mode")
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    form.push(("openid.mode".into(), "check_authentication".into()));
    form.sort();
    form
}

/// Steam answers in key-value form; the assertion is valid only with `is_valid:true`.
pub fn is_valid_response(body: &str) -> bool {
    body.lines().any(|l| l.trim() == "is_valid:true")
}

fn page(title: &str, text: &str) -> String {
    let html = format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>{title}</title>\
         <style>body{{background:#0d0f12;color:#ece9e4;font:16px 'Segoe UI',sans-serif;display:grid;place-items:center;height:100vh;margin:0}}\
         div{{text-align:center;max-width:420px}}h1{{font-size:22px}}p{{color:#b7b3ad}}b{{color:#f2a03d}}</style></head>\
         <body><div><h1><b>●●</b> {title}</h1><p>{text}</p></div></body></html>"
    );
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n{html}",
        html.len()
    )
}

/// Reads one HTTP request line from the browser and returns its path.
async fn read_path(stream: &mut tokio::net::TcpStream) -> Option<String> {
    let mut buf = vec![0u8; 16 * 1024];
    let mut n = 0;
    loop {
        let read = tokio::time::timeout(Duration::from_secs(10), stream.read(&mut buf[n..])).await.ok()?.ok()?;
        if read == 0 {
            break;
        }
        n += read;
        if buf[..n].windows(4).any(|w| w == b"\r\n\r\n") || n == buf.len() {
            break;
        }
    }
    let head = String::from_utf8_lossy(&buf[..n]);
    let line = head.lines().next()?;
    let mut parts = line.split_whitespace();
    (parts.next()? == "GET").then(|| parts.next().map(str::to_string)).flatten()
}

pub struct Prepared {
    pub listener: TcpListener,
    pub return_to: String,
    pub url: String,
}

/// Binds the loopback listener and builds the Steam login URL.
pub async fn prepare() -> AppResult<Prepared> {
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let port = listener.local_addr()?.port();
    let state: String = {
        let mut b = [0u8; 16];
        getrandom::fill(&mut b).map_err(|e| AppError::new("auth_failed", e.to_string()))?;
        b.iter().map(|x| format!("{x:02x}")).collect()
    };
    let realm = format!("http://127.0.0.1:{port}");
    let return_to = format!("{realm}/auth/callback?state={state}");
    let url = login_url(&return_to, &realm);
    Ok(Prepared { listener, return_to, url })
}

/// Waits for Steam to redirect back, verifies the assertion with Steam and returns the SteamID64.
pub async fn complete(http: &Http, p: Prepared) -> AppResult<String> {
    loop {
        let (mut stream, _) = p.listener.accept().await?;
        let Some(path) = read_path(&mut stream).await else { continue };
        if !path.starts_with("/auth/callback") {
            let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
            continue;
        }
        let params = parse_query(&path);
        let result = async {
            let id = validate_assertion(&params, &p.return_to)?;
            let (status, body) = http.post_form(Provider::Steam, STEAM_OPENID, &verification_form(&params)).await?;
            if status != 200 || !is_valid_response(&body) {
                return Err(AppError::new("auth_failed", "Steam did not confirm the sign-in"));
            }
            Ok(id)
        }
        .await;
        let reply = match &result {
            Ok(_) => page("Signed in", "You are signed in to DotsCS2Inventory. You can close this tab and return to the app."),
            Err(e) => page("Sign-in failed", &format!("{} Return to the app and try again.", e.message)),
        };
        let _ = stream.write_all(reply.as_bytes()).await;
        let _ = stream.shutdown().await;
        return result;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RT: &str = "http://127.0.0.1:50123/auth/callback?state=abc";

    fn good() -> HashMap<String, String> {
        [
            ("openid.ns", NS),
            ("openid.mode", "id_res"),
            ("openid.op_endpoint", STEAM_OPENID),
            ("openid.claimed_id", "https://steamcommunity.com/openid/id/76561197960287930"),
            ("openid.identity", "https://steamcommunity.com/openid/id/76561197960287930"),
            ("openid.return_to", RT),
            ("openid.response_nonce", "2026-12-18T18:00:00Zabc"),
            ("openid.assoc_handle", "1234567890"),
            ("openid.signed", "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle"),
            ("openid.sig", "c2lnbmF0dXJl"),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect()
    }

    #[test]
    fn login_url_encodes_return_to() {
        let u = login_url(RT, "http://127.0.0.1:50123");
        assert!(u.starts_with(STEAM_OPENID));
        assert!(u.contains("openid.mode=checkid_setup"));
        assert!(u.contains("openid.return_to=http%3A%2F%2F127.0.0.1%3A50123%2Fauth%2Fcallback%3Fstate%3Dabc"));
    }

    #[test]
    fn parses_callback_query() {
        let q = parse_query("/auth/callback?state=abc&openid.mode=id_res&openid.claimed_id=https%3A%2F%2Fsteamcommunity.com%2Fopenid%2Fid%2F76561197960287930");
        assert_eq!(q["openid.mode"], "id_res");
        assert_eq!(q["openid.claimed_id"], "https://steamcommunity.com/openid/id/76561197960287930");
    }

    #[test]
    fn accepts_a_well_formed_assertion() {
        assert_eq!(validate_assertion(&good(), RT).unwrap(), "76561197960287930");
    }

    #[test]
    fn rejects_bad_assertions() {
        let cases: Vec<(&str, &str)> = vec![
            ("openid.mode", "cancel"),
            ("openid.mode", "setup_needed"),
            ("openid.op_endpoint", "https://evil.example/openid/login"),
            ("openid.return_to", "http://127.0.0.1:50123/auth/callback?state=other"),
            ("openid.claimed_id", "https://steamcommunity.com/openid/id/123"),
            ("openid.identity", "https://steamcommunity.com/openid/id/76561197960287931"),
            ("openid.sig", ""),
        ];
        for (k, v) in cases {
            let mut p = good();
            p.insert(k.into(), v.into());
            assert!(validate_assertion(&p, RT).is_err(), "{k}={v} should be rejected");
        }
    }

    #[test]
    fn verification_form_switches_mode() {
        let f = verification_form(&good());
        assert!(f.contains(&("openid.mode".into(), "check_authentication".into())));
        assert_eq!(f.iter().filter(|(k, _)| k == "openid.mode").count(), 1);
        assert!(f.iter().any(|(k, _)| k == "openid.sig"));
    }

    #[test]
    fn reads_steam_verification_reply() {
        assert!(is_valid_response("ns:http://specs.openid.net/auth/2.0\nis_valid:true\n"));
        assert!(!is_valid_response("ns:http://specs.openid.net/auth/2.0\nis_valid:false\n"));
        assert!(!is_valid_response("<html>is_valid:true</html>"));
    }

    #[test]
    fn steamid_format() {
        assert!(valid_steamid64("76561197960287930"));
        assert!(!valid_steamid64("7656119796028793"));
        assert!(!valid_steamid64("12345678901234567"));
    }

    #[tokio::test]
    async fn loopback_listener_binds_random_port() {
        let p = prepare().await.unwrap();
        assert!(p.return_to.starts_with("http://127.0.0.1:"));
        assert!(p.url.contains("checkid_setup"));
        assert_ne!(p.listener.local_addr().unwrap().port(), 0);
    }
}
