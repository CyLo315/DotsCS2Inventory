//! Shared HTTP client with per-provider rate limiting, timeouts and size limits.
use crate::error::{AppError, AppResult};
use serde::de::DeserializeOwned;
use std::time::Duration;
use tokio::time::Instant;
use tokio::sync::Mutex;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Provider {
    Steam,
    Csfloat,
    Catalog,
    /// Steam's image CDN (skin artwork for colour analysis).
    Images,
    /// Skinport's public item list (all CS2 prices in one response; 8 requests per 5 minutes).
    Skinport,
}

impl Provider {
    /// Minimum gap between two requests to the same provider.
    pub fn min_interval(self) -> Duration {
        match self {
            Provider::Steam => Duration::from_secs(3),
            Provider::Csfloat => Duration::from_millis(1500),
            Provider::Catalog => Duration::from_millis(250),
            Provider::Images => Duration::from_millis(150),
            Provider::Skinport => Duration::from_secs(40),
        }
    }
    fn index(self) -> usize {
        self as usize
    }
}

const MAX_BODY_BYTES: usize = 64 * 1024 * 1024;

pub struct RateLimiter {
    last: [Mutex<Option<Instant>>; 5],
}

impl Default for RateLimiter {
    fn default() -> Self {
        Self { last: [Mutex::new(None), Mutex::new(None), Mutex::new(None), Mutex::new(None), Mutex::new(None)] }
    }
}

impl RateLimiter {
    /// Waits until the provider may be called again, then records the call.
    pub async fn acquire(&self, p: Provider) {
        let mut last = self.last[p.index()].lock().await;
        if let Some(prev) = *last {
            let ready = prev + p.min_interval();
            let now = Instant::now();
            if ready > now {
                tokio::time::sleep(ready - now).await;
            }
        }
        *last = Some(Instant::now());
    }
}

pub struct Http {
    client: reqwest::Client,
    limiter: RateLimiter,
}

impl Http {
    pub fn new() -> AppResult<Self> {
        let client = reqwest::Client::builder()
            .user_agent(concat!("DotsCS2Inventory/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(60))
            .build()?;
        Ok(Self { client, limiter: RateLimiter::default() })
    }

    /// GET a URL and parse it into `T`. Non-2xx, oversized or malformed responses become errors.
    pub async fn get_json<T: DeserializeOwned>(&self, provider: Provider, url: &str, auth: Option<&str>) -> AppResult<T> {
        self.limiter.acquire(provider).await;
        let mut req = self.client.get(url);
        if let Some(key) = auth {
            req = req.header(reqwest::header::AUTHORIZATION, key);
        }
        let resp = req.send().await?;
        let status = resp.status();
        if status.as_u16() == 429 {
            return Err(AppError::new("rate_limited", "The service is rate limiting requests. Try again later."));
        }
        if !status.is_success() {
            return Err(AppError::new("http_status", format!("{url} answered HTTP {}", status.as_u16())));
        }
        if resp.content_length().is_some_and(|n| n as usize > MAX_BODY_BYTES) {
            return Err(AppError::validation("Response is too large"));
        }
        let bytes = resp.bytes().await?;
        if bytes.len() > MAX_BODY_BYTES {
            return Err(AppError::validation("Response is too large"));
        }
        Ok(serde_json::from_slice(&bytes)?)
    }

    /// GET returning status and body text without failing on non-2xx (callers map statuses themselves).
    pub async fn get_raw(&self, provider: Provider, url: &str, auth: Option<&str>) -> AppResult<(u16, String)> {
        self.limiter.acquire(provider).await;
        let mut req = self.client.get(url);
        if let Some(key) = auth {
            req = req.header(reqwest::header::AUTHORIZATION, key);
        }
        let resp = req.send().await?;
        let status = resp.status().as_u16();
        if resp.content_length().is_some_and(|n| n as usize > MAX_BODY_BYTES) {
            return Err(AppError::validation("Response is too large"));
        }
        let bytes = resp.bytes().await?;
        if bytes.len() > MAX_BODY_BYTES {
            return Err(AppError::validation("Response is too large"));
        }
        Ok((status, String::from_utf8_lossy(&bytes).into_owned()))
    }

    /// GET raw bytes (images), failing on non-2xx.
    pub async fn get_bytes(&self, provider: Provider, url: &str) -> AppResult<Vec<u8>> {
        self.limiter.acquire(provider).await;
        let resp = self.client.get(url).send().await?;
        let status = resp.status();
        if !status.is_success() {
            return Err(AppError::new("http_status", format!("Image request answered HTTP {}", status.as_u16())));
        }
        let bytes = resp.bytes().await?;
        if bytes.len() > 8 * 1024 * 1024 {
            return Err(AppError::validation("Image is too large"));
        }
        Ok(bytes.to_vec())
    }

    /// POST a form and return status and body text.
    pub async fn post_form(&self, provider: Provider, url: &str, form: &[(String, String)]) -> AppResult<(u16, String)> {
        self.limiter.acquire(provider).await;
        let resp = self.client.post(url).form(form).send().await?;
        let status = resp.status().as_u16();
        let text = resp.text().await?;
        Ok((status, text))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(start_paused = true)]
    async fn limiter_spaces_calls_per_provider() {
        let l = RateLimiter::default();
        let start = tokio::time::Instant::now();
        l.acquire(Provider::Steam).await;
        l.acquire(Provider::Steam).await;
        assert!(start.elapsed() >= Provider::Steam.min_interval());
        let before = tokio::time::Instant::now();
        l.acquire(Provider::Csfloat).await;
        assert!(before.elapsed() < Duration::from_millis(10), "other providers are not delayed");
    }
}
