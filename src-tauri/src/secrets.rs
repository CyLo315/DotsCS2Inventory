//! API keys live in Windows Credential Manager. Raw values never leave Rust.
use crate::error::{AppError, AppResult};
#[cfg(test)]
use std::collections::HashMap;
#[cfg(test)]
use std::sync::Mutex;

pub const SERVICE: &str = "com.dots.cs2inventory";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SecretName {
    CsfloatApiKey,
    SteamWebApiKey,
}

impl SecretName {
    pub fn parse(s: &str) -> AppResult<Self> {
        match s {
            "csfloat_api_key" => Ok(Self::CsfloatApiKey),
            "steam_web_api_key" => Ok(Self::SteamWebApiKey),
            _ => Err(AppError::invalid(format!("Unknown secret '{s}'"))),
        }
    }
    pub fn key(self) -> &'static str {
        match self {
            Self::CsfloatApiKey => "csfloat_api_key",
            Self::SteamWebApiKey => "steam_web_api_key",
        }
    }
}

/// Basic shape check so obvious paste mistakes are rejected before storing.
pub fn validate_value(value: &str) -> AppResult<String> {
    let v = value.trim();
    if v.len() < 8 || v.len() > 256 {
        return Err(AppError::invalid("The key must be 8 to 256 characters long"));
    }
    if v.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(AppError::invalid("The key must not contain spaces or line breaks"));
    }
    Ok(v.to_string())
}

pub trait SecretStore: Send + Sync {
    fn get(&self, name: SecretName) -> AppResult<Option<String>>;
    fn set(&self, name: SecretName, value: &str) -> AppResult<()>;
    fn delete(&self, name: SecretName) -> AppResult<()>;
    fn is_set(&self, name: SecretName) -> AppResult<bool> {
        Ok(self.get(name)?.is_some())
    }
}

/// Windows Credential Manager (generic credentials) via the keyring crate.
pub struct KeyringStore;

impl KeyringStore {
    fn entry(name: SecretName) -> AppResult<keyring::Entry> {
        Ok(keyring::Entry::new(SERVICE, name.key())?)
    }
}

impl SecretStore for KeyringStore {
    fn get(&self, name: SecretName) -> AppResult<Option<String>> {
        match Self::entry(name)?.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }
    fn set(&self, name: SecretName, value: &str) -> AppResult<()> {
        Ok(Self::entry(name)?.set_password(value)?)
    }
    fn delete(&self, name: SecretName) -> AppResult<()> {
        match Self::entry(name)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.into()),
        }
    }
}

/// In-memory store for tests.
#[cfg(test)]
#[derive(Default)]
pub struct MemoryStore(Mutex<HashMap<&'static str, String>>);

#[cfg(test)]
impl SecretStore for MemoryStore {
    fn get(&self, name: SecretName) -> AppResult<Option<String>> {
        Ok(self.0.lock().unwrap().get(name.key()).cloned())
    }
    fn set(&self, name: SecretName, value: &str) -> AppResult<()> {
        self.0.lock().unwrap().insert(name.key(), value.to_string());
        Ok(())
    }
    fn delete(&self, name: SecretName) -> AppResult<()> {
        self.0.lock().unwrap().remove(name.key());
        Ok(())
    }
}

/// Validates and stores a key; returns only whether it is set.
pub fn save(store: &dyn SecretStore, name: &str, value: &str) -> AppResult<bool> {
    let name = SecretName::parse(name)?;
    let v = validate_value(value)?;
    store.set(name, &v)?;
    store.is_set(name)
}

pub fn clear(store: &dyn SecretStore, name: &str) -> AppResult<()> {
    store.delete(SecretName::parse(name)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn save_status_clear_roundtrip() {
        let s = MemoryStore::default();
        assert!(!s.is_set(SecretName::CsfloatApiKey).unwrap());
        assert!(save(&s, "csfloat_api_key", "  abcdef123456  ").unwrap());
        assert_eq!(s.get(SecretName::CsfloatApiKey).unwrap().as_deref(), Some("abcdef123456"));
        clear(&s, "csfloat_api_key").unwrap();
        assert!(!s.is_set(SecretName::CsfloatApiKey).unwrap());
    }

    #[test]
    fn rejects_bad_values_and_names() {
        let s = MemoryStore::default();
        assert_eq!(save(&s, "csfloat_api_key", "short").unwrap_err().code, "invalid_input");
        assert_eq!(save(&s, "csfloat_api_key", "has space inside").unwrap_err().code, "invalid_input");
        assert_eq!(save(&s, "password", "abcdef123456").unwrap_err().code, "invalid_input");
    }

    #[test]
    fn clearing_missing_key_is_ok() {
        let s = MemoryStore::default();
        clear(&s, "steam_web_api_key").unwrap();
    }
}
