//! One error type for every command: a stable `code` the UI can branch on and a readable `message`.
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, thiserror::Error)]
#[error("{code}: {message}")]
pub struct AppError {
    pub code: &'static str,
    pub message: String,
}

pub type AppResult<T> = Result<T, AppError>;

impl AppError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self { code, message: message.into() }
    }
    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new("invalid_input", message)
    }
    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new("not_found", message)
    }
    pub fn validation(message: impl Into<String>) -> Self {
        Self::new("bad_response", message)
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        Self::new("database", e.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        Self::new("bad_response", e.to_string())
    }
}

impl From<reqwest::Error> for AppError {
    fn from(e: reqwest::Error) -> Self {
        if e.is_timeout() {
            Self::new("timeout", "The request timed out")
        } else if e.is_connect() || e.is_request() {
            let host = e.url().and_then(|u| u.host_str().map(str::to_owned)).unwrap_or_else(|| "the server".into());
            Self::new("network", format!("Could not reach {host}. Check your internet connection; saved data is still shown."))
        } else {
            Self::new("network", e.to_string())
        }
    }
}

impl From<keyring::Error> for AppError {
    fn from(e: keyring::Error) -> Self {
        Self::new("credential_store", e.to_string())
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        Self::new("io", e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn connection_errors_read_plainly() {
        let e = reqwest::Client::new().get("http://127.0.0.1:9/x").send().await.unwrap_err();
        let app: AppError = e.into();
        assert_eq!(app.code, "network");
        assert!(app.message.starts_with("Could not reach 127.0.0.1."), "{}", app.message);
    }
}
