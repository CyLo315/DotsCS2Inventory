//! Real market prices: Steam Community Market price overview and CSFloat listings / sales.
//! Every stored price carries source, price type, currency, retrieval time and (for Steam) 24 h volume.
use crate::db::now;
use crate::error::{AppError, AppResult};
use crate::http::{Http, Provider};
use crate::settings;
use reqwest::Url;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

/// Prices younger than this are reused instead of asking the market again.
pub const MAX_AGE_SECS: i64 = 6 * 60 * 60;
const STEAM_BACKOFF_KEY: &str = "steam_market_backoff_until";
const CSFLOAT_BACKOFF_KEY: &str = "csfloat_backoff_until";
const STEAM_BACKOFF_SECS: i64 = 30 * 60;
const CSFLOAT_BACKOFF_SECS: i64 = 10 * 60;
const SKINPORT_BACKOFF_KEY: &str = "skinport_backoff_until";
const SKINPORT_BACKOFF_SECS: i64 = 10 * 60;
const IMAGE_BASE: &str = "https://community.akamai.steamstatic.com/economy/image/";

// ---------- Stored prices ----------

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceEntry {
    pub market_hash_name: String,
    /// "steam" or "csfloat".
    pub source: String,
    /// "lowest listing", "median sale".
    pub price_type: String,
    pub currency: String,
    pub amount_cents: i64,
    pub retrieved_at: String,
    pub volume: Option<i64>,
}

pub fn store(conn: &Connection, e: &PriceEntry) -> AppResult<()> {
    conn.execute(
        "INSERT INTO prices (market_hash_name, source, price_type, currency, amount_cents, retrieved_at, is_live, volume)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7)",
        params![e.market_hash_name, e.source, e.price_type, e.currency, e.amount_cents, e.retrieved_at, e.volume],
    )?;
    // Keep the newest 200 snapshots per name, source and type (our own price history).
    conn.execute(
        "DELETE FROM prices WHERE market_hash_name = ?1 AND source = ?2 AND price_type = ?3 AND id NOT IN
           (SELECT id FROM prices WHERE market_hash_name = ?1 AND source = ?2 AND price_type = ?3 ORDER BY id DESC LIMIT 200)",
        params![e.market_hash_name, e.source, e.price_type],
    )?;
    Ok(())
}

/// Latest price per (name, source, type, currency), any age. Steam rows only in the given currency.
pub fn latest(conn: &Connection, names: &[String], steam_currency: &str) -> AppResult<Vec<PriceEntry>> {
    let mut out = Vec::new();
    let mut stmt = conn.prepare(
        "SELECT market_hash_name, source, price_type, currency, amount_cents, retrieved_at, volume FROM prices p
         WHERE market_hash_name = ?1 AND (source = 'csfloat' OR currency = ?2)
           AND id = (SELECT MAX(id) FROM prices q WHERE q.market_hash_name = p.market_hash_name AND q.source = p.source
                     AND q.price_type = p.price_type AND q.currency = p.currency)",
    )?;
    for n in names {
        let rows = stmt.query_map(params![n, steam_currency], |r| {
            Ok(PriceEntry {
                market_hash_name: r.get(0)?,
                source: r.get(1)?,
                price_type: r.get(2)?,
                currency: r.get(3)?,
                amount_cents: r.get(4)?,
                retrieved_at: r.get(5)?,
                volume: r.get(6)?,
            })
        })?;
        for row in rows {
            out.push(row?);
        }
    }
    Ok(out)
}

/// Every stored snapshot for one name (oldest first): the app's own price history.
pub fn history(conn: &Connection, name: &str) -> AppResult<Vec<PriceEntry>> {
    let mut stmt = conn.prepare(
        "SELECT market_hash_name, source, price_type, currency, amount_cents, retrieved_at, volume FROM prices
         WHERE market_hash_name = ?1 ORDER BY retrieved_at, id",
    )?;
    let rows = stmt.query_map([name], |r| {
        Ok(PriceEntry {
            market_hash_name: r.get(0)?,
            source: r.get(1)?,
            price_type: r.get(2)?,
            currency: r.get(3)?,
            amount_cents: r.get(4)?,
            retrieved_at: r.get(5)?,
            volume: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn age_secs(iso: &str) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(iso).ok().map(|t| chrono::Utc::now().signed_duration_since(t).num_seconds())
}

/// True when a fresh (< 6 h) entry from `source` exists for the name.
pub fn is_fresh(entries: &[PriceEntry], name: &str, source: &str) -> bool {
    entries.iter().any(|e| e.market_hash_name == name && e.source == source && age_secs(&e.retrieved_at).is_some_and(|a| a < MAX_AGE_SECS))
}

fn backoff_remaining(conn: &Connection, key: &str) -> AppResult<i64> {
    Ok(settings::get(conn, key)?.and_then(|u| age_secs(&u)).map(|a| (-a).max(0)).unwrap_or(0))
}

fn start_backoff(conn: &Connection, key: &str, secs: i64) -> AppResult<()> {
    let until = chrono::Utc::now() + chrono::Duration::seconds(secs);
    settings::set_raw(conn, key, &until.to_rfc3339_opts(chrono::SecondsFormat::Secs, true))
}

pub fn check_steam_backoff(conn: &Connection) -> AppResult<()> {
    let s = backoff_remaining(conn, STEAM_BACKOFF_KEY)?;
    if s > 0 {
        return Err(AppError::new("rate_limited", format!("Steam is limiting price requests. Try again in {} min.", (s + 59) / 60)));
    }
    Ok(())
}

pub fn check_csfloat_backoff(conn: &Connection) -> AppResult<()> {
    let s = backoff_remaining(conn, CSFLOAT_BACKOFF_KEY)?;
    if s > 0 {
        return Err(AppError::new("rate_limited", format!("CSFloat is limiting requests. Try again in {} min.", (s + 59) / 60)));
    }
    Ok(())
}

pub fn check_skinport_backoff(conn: &Connection) -> AppResult<()> {
    let s = backoff_remaining(conn, SKINPORT_BACKOFF_KEY)?;
    if s > 0 {
        return Err(AppError::new("rate_limited", format!("Skinport is limiting requests. Try again in {} min.", (s + 59) / 60)));
    }
    Ok(())
}

pub fn note_rate_limit(conn: &Connection, source: &str) -> AppResult<()> {
    match source {
        "steam" => start_backoff(conn, STEAM_BACKOFF_KEY, STEAM_BACKOFF_SECS),
        "skinport" => start_backoff(conn, SKINPORT_BACKOFF_KEY, SKINPORT_BACKOFF_SECS),
        _ => start_backoff(conn, CSFLOAT_BACKOFF_KEY, CSFLOAT_BACKOFF_SECS),
    }
}

// ---------- Skinport (every CS2 item in one request) ----------

#[derive(Deserialize)]
struct SkinportItem {
    market_hash_name: String,
    #[serde(default)]
    currency: Option<String>,
    #[serde(default)]
    min_price: Option<f64>,
    #[serde(default)]
    quantity: Option<i64>,
}

pub fn skinport_url(currency: &str) -> String {
    format!("https://api.skinport.com/v1/items?app_id=730&currency={currency}&tradable=0")
}

/// Lowest Skinport listing per market hash name. Items without listings (no min_price) are left out.
pub fn parse_skinport(json: &str, retrieved_at: &str) -> AppResult<HashMap<String, PriceEntry>> {
    let items: Vec<SkinportItem> = serde_json::from_str(json).map_err(|_| AppError::new("bad_response", "Skinport sent an unexpected answer."))?;
    Ok(items
        .into_iter()
        .filter_map(|i| {
            let cents = (i.min_price? * 100.0).round() as i64;
            (cents > 0).then(|| {
                let entry = PriceEntry {
                    market_hash_name: i.market_hash_name.clone(),
                    source: "skinport".into(),
                    price_type: "lowest listing".into(),
                    currency: i.currency.unwrap_or_else(|| "USD".into()),
                    amount_cents: cents,
                    retrieved_at: retrieved_at.to_string(),
                    volume: i.quantity,
                };
                (i.market_hash_name, entry)
            })
        })
        .collect())
}

// ---------- Steam price overview ----------

/// Steam currency codes for the currencies the app offers.
pub fn steam_currency_code(currency: &str) -> Option<u8> {
    match currency {
        "USD" => Some(1),
        "GBP" => Some(2),
        "EUR" => Some(3),
        "CAD" => Some(20),
        "AUD" => Some(21),
        _ => None,
    }
}

/// Parses Steam's formatted prices ("$1,234.56", "1.234,56€", "12,--€", "CDN$ 3.10", "A$ 2.50", "£0.24") into cents.
pub fn parse_steam_money(s: &str) -> Option<i64> {
    let cleaned: String = s.replace("--", "00").chars().filter(|c| c.is_ascii_digit() || *c == '.' || *c == ',').collect();
    let cleaned = cleaned.trim_matches(|c| c == '.' || c == ',');
    if cleaned.is_empty() {
        return None;
    }
    // The last separator followed by exactly two digits is the decimal separator.
    let (whole, cents) = match cleaned.rfind(['.', ',']) {
        Some(i) if cleaned.len() - i - 1 == 2 => (&cleaned[..i], &cleaned[i + 1..]),
        _ => (cleaned, "00"),
    };
    let whole: String = whole.chars().filter(char::is_ascii_digit).collect();
    let whole: i64 = if whole.is_empty() { 0 } else { whole.parse().ok()? };
    Some(whole.checked_mul(100)? + cents.parse::<i64>().ok()?)
}

#[derive(Debug, Deserialize)]
struct Overview {
    success: Option<Value>,
    lowest_price: Option<String>,
    median_price: Option<String>,
    volume: Option<String>,
}

/// Maps a priceoverview response into entries. Unknown items answer `{"success":false}`.
pub fn parse_overview(status: u16, body: &str, name: &str, currency: &str) -> AppResult<Vec<PriceEntry>> {
    match status {
        200 | 500 => {}
        429 => return Err(AppError::new("rate_limited", "Steam is limiting price requests. The app will wait 30 minutes.")),
        _ => return Err(AppError::new("http_status", format!("Steam Market answered HTTP {status}"))),
    }
    let o: Overview = serde_json::from_str(body).map_err(|_| AppError::validation("Unexpected answer from the Steam Market"))?;
    if !matches!(o.success, Some(Value::Bool(true))) {
        return Err(AppError::not_found(format!("Steam has no market data for \"{name}\"")));
    }
    let ts = now();
    let volume = o.volume.as_deref().and_then(|v| v.replace([',', '.'], "").parse().ok());
    let mut out = Vec::new();
    for (kind, value) in [("lowest listing", &o.lowest_price), ("median sale", &o.median_price)] {
        if let Some(cents) = value.as_deref().and_then(parse_steam_money) {
            out.push(PriceEntry {
                market_hash_name: name.into(),
                source: "steam".into(),
                price_type: kind.into(),
                currency: currency.into(),
                amount_cents: cents,
                retrieved_at: ts.clone(),
                volume,
            });
        }
    }
    if out.is_empty() {
        return Err(AppError::not_found(format!("No current Steam listings or sales for \"{name}\"")));
    }
    Ok(out)
}

pub async fn fetch_steam(http: &Http, name: &str, currency: &str) -> AppResult<Vec<PriceEntry>> {
    let code = steam_currency_code(currency).ok_or_else(|| AppError::invalid(format!("Unsupported currency {currency}")))?;
    let url = Url::parse_with_params(
        "https://steamcommunity.com/market/priceoverview/",
        &[("appid", "730"), ("currency", &code.to_string()), ("market_hash_name", name)],
    )
    .map_err(|e| AppError::invalid(e.to_string()))?;
    let (status, body) = http.get_raw(Provider::Steam, url.as_str(), None).await?;
    parse_overview(status, &body, name, currency)
}

// ---------- CSFloat ----------

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CsfSticker {
    pub name: String,
    pub image: Option<String>,
    pub wear: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CsfListing {
    pub id: String,
    pub listing_type: String,
    pub price_cents: i64,
    pub market_hash_name: String,
    pub wear_name: Option<String>,
    pub float: Option<f64>,
    pub paint_seed: Option<u32>,
    pub paint_index: Option<u32>,
    pub def_index: Option<u32>,
    pub stattrak: bool,
    pub souvenir: bool,
    pub image: Option<String>,
    pub inspect_link: Option<String>,
    pub stickers: Vec<CsfSticker>,
    pub created_at: Option<String>,
    pub sold_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CsfPage {
    pub listings: Vec<CsfListing>,
    pub cursor: Option<String>,
    pub retrieved_at: String,
}

fn s(v: &Value, k: &str) -> Option<String> {
    v.get(k).and_then(|x| match x {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    })
}
fn f(v: &Value, k: &str) -> Option<f64> {
    v.get(k).and_then(Value::as_f64)
}
fn u(v: &Value, k: &str) -> Option<u32> {
    v.get(k).and_then(Value::as_u64).and_then(|x| u32::try_from(x).ok())
}

fn image(icon: Option<String>) -> Option<String> {
    icon.filter(|i| !i.is_empty()).map(|i| if i.starts_with("https://") { i } else { format!("{IMAGE_BASE}{i}") })
}

fn listing_from(v: &Value) -> Option<CsfListing> {
    let item = v.get("item")?;
    let price = v.get("price").and_then(Value::as_i64)?;
    let name = s(item, "market_hash_name")?;
    if price < 0 || name.is_empty() {
        return None;
    }
    let stickers = item
        .get("stickers")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|st| {
                    Some(CsfSticker {
                        name: s(st, "name")?.trim_start_matches("Sticker | ").to_string(),
                        image: image(s(st, "icon_url")),
                        wear: f(st, "wear"),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Some(CsfListing {
        id: s(v, "id")?,
        listing_type: s(v, "type").unwrap_or_else(|| "buy_now".into()),
        price_cents: price,
        market_hash_name: name,
        wear_name: s(item, "wear_name"),
        float: f(item, "float_value").filter(|x| (0.0..=1.0).contains(x)),
        paint_seed: u(item, "paint_seed"),
        paint_index: u(item, "paint_index"),
        def_index: u(item, "def_index"),
        stattrak: item.get("is_stattrak").and_then(Value::as_bool).unwrap_or(false),
        souvenir: item.get("is_souvenir").and_then(Value::as_bool).unwrap_or(false),
        image: image(s(item, "icon_url")),
        inspect_link: s(item, "inspect_link"),
        stickers,
        created_at: s(v, "created_at"),
        sold_at: s(v, "sold_at"),
    })
}

/// Maps a CSFloat listings or sales response (a bare array, or `{ data, cursor }`).
pub fn parse_csfloat(status: u16, body: &str) -> AppResult<CsfPage> {
    match status {
        200 => {}
        401 | 403 => {
            return Err(AppError::new("csfloat_key_invalid", "CSFloat did not accept the API key. Check it in Settings → CSFloat API key."))
        }
        429 => return Err(AppError::new("rate_limited", "CSFloat is limiting requests. The app will wait 10 minutes.")),
        404 => return Err(AppError::not_found("CSFloat has no data for this item")),
        500..=599 => return Err(AppError::new("csfloat_unavailable", format!("CSFloat answered HTTP {status}. Try again later."))),
        _ => return Err(AppError::new("http_status", format!("CSFloat answered HTTP {status}"))),
    }
    let v: Value = serde_json::from_str(body).map_err(|_| AppError::validation("Unexpected answer from CSFloat"))?;
    let (arr, cursor) = match &v {
        Value::Array(a) => (a.clone(), None),
        Value::Object(o) => (o.get("data").and_then(Value::as_array).cloned().unwrap_or_default(), o.get("cursor").and_then(Value::as_str).map(str::to_string)),
        _ => return Err(AppError::validation("Unexpected answer from CSFloat")),
    };
    Ok(CsfPage { listings: arr.iter().filter_map(listing_from).collect(), cursor, retrieved_at: now() })
}

/// Search parameters accepted by the app; mapped to CSFloat's query string.
#[derive(Debug, Default, Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CsfQuery {
    pub market_hash_name: Option<String>,
    pub def_index: Option<u32>,
    pub paint_index: Option<u32>,
    pub min_float: Option<f64>,
    pub max_float: Option<f64>,
    pub paint_seed: Option<u32>,
    /// 0 any, 1 normal, 2 StatTrak, 3 Souvenir.
    pub category: Option<u8>,
    pub min_price_cents: Option<i64>,
    pub max_price_cents: Option<i64>,
    pub sort_by: Option<String>,
    pub limit: Option<u32>,
    pub cursor: Option<String>,
}

const SORTS: [&str; 6] = ["lowest_price", "highest_price", "most_recent", "lowest_float", "highest_float", "best_deal"];

pub fn listings_url(q: &CsfQuery) -> AppResult<String> {
    let mut p: Vec<(&str, String)> = vec![("type", "buy_now".into()), ("limit", q.limit.unwrap_or(40).clamp(1, 50).to_string())];
    let sort = q.sort_by.clone().unwrap_or_else(|| "lowest_price".into());
    if !SORTS.contains(&sort.as_str()) {
        return Err(AppError::invalid("Unknown sort order"));
    }
    p.push(("sort_by", sort));
    if let Some(n) = q.market_hash_name.as_ref().filter(|n| !n.is_empty()) {
        p.push(("market_hash_name", n.clone()));
    }
    if let Some(d) = q.def_index {
        p.push(("def_index", d.to_string()));
    }
    if let Some(i) = q.paint_index {
        p.push(("paint_index", i.to_string()));
    }
    for (k, v) in [("min_float", q.min_float), ("max_float", q.max_float)] {
        if let Some(x) = v {
            if !(0.0..=1.0).contains(&x) {
                return Err(AppError::invalid("Float must be between 0 and 1"));
            }
            p.push((k, x.to_string()));
        }
    }
    if let Some(seed) = q.paint_seed {
        p.push(("paint_seed", seed.to_string()));
    }
    if let Some(c) = q.category.filter(|c| *c <= 3) {
        p.push(("category", c.to_string()));
    }
    if let Some(x) = q.min_price_cents.filter(|x| *x >= 0) {
        p.push(("min_price", x.to_string()));
    }
    if let Some(x) = q.max_price_cents.filter(|x| *x >= 0) {
        p.push(("max_price", x.to_string()));
    }
    if let Some(c) = q.cursor.as_ref().filter(|c| !c.is_empty()) {
        p.push(("cursor", c.clone()));
    }
    Url::parse_with_params("https://csfloat.com/api/v1/listings", &p).map(|u| u.to_string()).map_err(|e| AppError::invalid(e.to_string()))
}

pub fn sales_url(name: &str) -> String {
    let mut u = Url::parse("https://csfloat.com/api/v1/history/").expect("static URL");
    u.path_segments_mut().expect("base URL").pop_if_empty().push(name).push("sales");
    // The URL library leaves "|" as is in paths; encode it so every server reads the name the same way.
    u.to_string().replace('|', "%7C")
}

pub async fn csfloat_get(http: &Http, url: &str, key: &str) -> AppResult<CsfPage> {
    let (status, body) = http.get_raw(Provider::Csfloat, url, Some(key)).await?;
    parse_csfloat(status, &body)
}

/// Lowest buy-now listing for one exact market hash name, as a price entry (USD cents).
pub fn lowest_entry(name: &str, page: &CsfPage) -> Option<PriceEntry> {
    page.listings.iter().filter(|l| l.market_hash_name == name).min_by_key(|l| l.price_cents).map(|l| PriceEntry {
        market_hash_name: name.into(),
        source: "csfloat".into(),
        price_type: "lowest listing".into(),
        currency: "USD".into(),
        amount_cents: l.price_cents,
        retrieved_at: page.retrieved_at.clone(),
        volume: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn parses_steam_money_formats() {
        assert_eq!(parse_steam_money("$0.24"), Some(24));
        assert_eq!(parse_steam_money("$1,234.56"), Some(123456));
        assert_eq!(parse_steam_money("1.234,56€"), Some(123456));
        assert_eq!(parse_steam_money("12,--€"), Some(1200));
        assert_eq!(parse_steam_money("£0.24"), Some(24));
        assert_eq!(parse_steam_money("CDN$ 3.10"), Some(310));
        assert_eq!(parse_steam_money("A$ 2.50"), Some(250));
        assert_eq!(parse_steam_money("$9,700"), Some(970000));
        assert_eq!(parse_steam_money(""), None);
    }

    // Live answer recorded 2026-12-18 for "AK-47 | Safari Mesh (Minimal Wear)".
    const OVERVIEW: &str = r#"{"success":true,"lowest_price":"$0.24","volume":"216","median_price":"$0.24"}"#;

    #[test]
    fn maps_price_overview() {
        let e = parse_overview(200, OVERVIEW, "AK-47 | Safari Mesh (Minimal Wear)", "USD").unwrap();
        assert_eq!(e.len(), 2);
        assert_eq!((e[0].price_type.as_str(), e[0].amount_cents, e[0].volume), ("lowest listing", 24, Some(216)));
        assert_eq!((e[1].price_type.as_str(), e[1].amount_cents), ("median sale", 24));
        // Thin markets: no median, only a listing.
        let thin = parse_overview(200, r#"{"success":true,"lowest_price":"$5.00"}"#, "x", "USD").unwrap();
        assert_eq!(thin.len(), 1);
    }

    #[test]
    fn overview_errors() {
        assert_eq!(parse_overview(500, r#"{"success":false}"#, "x", "USD").unwrap_err().code, "not_found");
        assert_eq!(parse_overview(429, "null", "x", "USD").unwrap_err().code, "rate_limited");
        assert_eq!(parse_overview(200, "<html>", "x", "USD").unwrap_err().code, "bad_response");
        assert_eq!(parse_overview(200, r#"{"success":true}"#, "x", "USD").unwrap_err().code, "not_found");
    }

    const LISTINGS: &str = r#"{"data":[
      {"id":"901","created_at":"2026-12-18T10:00:00Z","type":"buy_now","price":2450,"state":"listed",
       "item":{"market_hash_name":"AK-47 | Redline (Field-Tested)","def_index":7,"paint_index":282,"paint_seed":661,
               "float_value":0.2134,"icon_url":"abc","is_stattrak":true,"is_souvenir":false,"wear_name":"Field-Tested",
               "inspect_link":"steam://run/730//+csgo_econ_action_preview%20AB",
               "stickers":[{"stickerId":1,"slot":0,"wear":0.12,"icon_url":"https://cdn.steamstatic.com/s.png","name":"Sticker | Crown (Foil)"}]}},
      {"id":"902","type":"buy_now","price":2300,"item":{"market_hash_name":"AK-47 | Redline (Field-Tested)","float_value":0.31}},
      {"id":"903","type":"buy_now","price":"bad","item":{"market_hash_name":"x"}}
    ],"cursor":"next123"}"#;

    #[test]
    fn maps_csfloat_listings() {
        let p = parse_csfloat(200, LISTINGS).unwrap();
        assert_eq!(p.listings.len(), 2, "malformed rows are skipped");
        assert_eq!(p.cursor.as_deref(), Some("next123"));
        let a = &p.listings[0];
        assert_eq!((a.price_cents, a.paint_seed, a.def_index, a.paint_index), (2450, Some(661), Some(7), Some(282)));
        assert!(a.stattrak && !a.souvenir);
        assert_eq!(a.image.as_deref(), Some("https://community.akamai.steamstatic.com/economy/image/abc"));
        assert_eq!(a.stickers[0].name, "Crown (Foil)");
        let low = lowest_entry("AK-47 | Redline (Field-Tested)", &p).unwrap();
        assert_eq!((low.amount_cents, low.source.as_str(), low.currency.as_str()), (2300, "csfloat", "USD"));
        // Older API shape: a bare array.
        assert_eq!(parse_csfloat(200, "[]").unwrap().listings.len(), 0);
    }

    #[test]
    fn csfloat_errors() {
        assert_eq!(parse_csfloat(401, "").unwrap_err().code, "csfloat_key_invalid");
        assert_eq!(parse_csfloat(403, "").unwrap_err().code, "csfloat_key_invalid");
        assert_eq!(parse_csfloat(429, "").unwrap_err().code, "rate_limited");
        assert_eq!(parse_csfloat(502, "").unwrap_err().code, "csfloat_unavailable");
        assert_eq!(parse_csfloat(200, "\"text\"").unwrap_err().code, "bad_response");
    }

    #[test]
    fn builds_csfloat_urls() {
        let u = listings_url(&CsfQuery { def_index: Some(7), paint_index: Some(282), min_float: Some(0.15), max_float: Some(0.2), category: Some(2), max_price_cents: Some(5000), ..Default::default() }).unwrap();
        assert!(u.starts_with("https://csfloat.com/api/v1/listings?"));
        for part in ["type=buy_now", "sort_by=lowest_price", "def_index=7", "paint_index=282", "min_float=0.15", "max_float=0.2", "category=2", "max_price=5000", "limit=40"] {
            assert!(u.contains(part), "{part} missing in {u}");
        }
        assert!(listings_url(&CsfQuery { min_float: Some(2.0), ..Default::default() }).is_err());
        assert!(listings_url(&CsfQuery { sort_by: Some("drop table".into()), ..Default::default() }).is_err());
        assert_eq!(sales_url("AK-47 | Redline (Field-Tested)"), "https://csfloat.com/api/v1/history/AK-47%20%7C%20Redline%20(Field-Tested)/sales");
    }

    #[test]
    fn cache_latest_and_freshness() {
        let conn = open_in_memory().unwrap();
        let name = "AK-47 | Safari Mesh (Minimal Wear)".to_string();
        for e in parse_overview(200, OVERVIEW, &name, "USD").unwrap() {
            store(&conn, &e).unwrap();
        }
        let mut old = parse_overview(200, r#"{"success":true,"lowest_price":"0,22€"}"#, &name, "EUR").unwrap();
        old[0].retrieved_at = "2026-01-01T00:00:00Z".into();
        store(&conn, &old[0]).unwrap();
        let usd = latest(&conn, std::slice::from_ref(&name), "USD").unwrap();
        assert_eq!(usd.len(), 2);
        assert!(is_fresh(&usd, &name, "steam"));
        let eur = latest(&conn, std::slice::from_ref(&name), "EUR").unwrap();
        assert_eq!(eur.len(), 1);
        assert!(!is_fresh(&eur, &name, "steam"), "old prices are not fresh");
        for _ in 0..230 {
            store(&conn, &usd[0]).unwrap();
        }
        let n: i64 = conn.query_row("SELECT COUNT(*) FROM prices WHERE price_type = 'lowest listing' AND currency = 'USD'", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 200, "history is capped");
        let h = history(&conn, &name).unwrap();
        assert!(h.len() > 200 && h.windows(2).all(|w| w[0].retrieved_at <= w[1].retrieved_at), "oldest first");
    }

    #[test]
    fn backoff_windows() {
        let conn = open_in_memory().unwrap();
        check_steam_backoff(&conn).unwrap();
        note_rate_limit(&conn, "steam").unwrap();
        assert_eq!(check_steam_backoff(&conn).unwrap_err().code, "rate_limited");
        check_csfloat_backoff(&conn).unwrap();
        note_rate_limit(&conn, "csfloat").unwrap();
        assert_eq!(check_csfloat_backoff(&conn).unwrap_err().code, "rate_limited");
    }

    #[test]
    fn parses_the_skinport_item_list() {
        let json = r#"[
          {"market_hash_name":"AK-47 | Safari Mesh (Minimal Wear)","currency":"USD","min_price":0.15,"quantity":252},
          {"market_hash_name":"★ Karambit | Doppler (Factory New)","currency":"USD","min_price":null,"quantity":0},
          {"market_hash_name":"Kilowatt Case","currency":"USD","min_price":0.155,"quantity":9776}
        ]"#;
        let m = parse_skinport(json, "2026-12-19T05:00:00Z").unwrap();
        assert_eq!(m.len(), 2, "items without listings are skipped");
        let ak = &m["AK-47 | Safari Mesh (Minimal Wear)"];
        assert_eq!((ak.source.as_str(), ak.price_type.as_str(), ak.amount_cents, ak.volume), ("skinport", "lowest listing", 15, Some(252)));
        assert_eq!(m["Kilowatt Case"].amount_cents, 16);
        assert!(parse_skinport("{\"errors\":[]}", "x").is_err());
        assert!(skinport_url("EUR").contains("currency=EUR"));
    }

    #[test]
    fn skinport_prices_are_stored_and_read_back() {
        let conn = crate::db::open_in_memory().unwrap();
        let m = parse_skinport(r#"[{"market_hash_name":"Kilowatt Case","currency":"USD","min_price":0.15,"quantity":5}]"#, &crate::db::now()).unwrap();
        store(&conn, &m["Kilowatt Case"]).unwrap();
        let got = latest(&conn, &["Kilowatt Case".to_string()], "USD").unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!((got[0].source.as_str(), got[0].amount_cents), ("skinport", 15));
    }
}
