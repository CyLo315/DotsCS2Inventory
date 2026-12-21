//! Key/value settings. The UI may only write keys listed in `validate`.
use crate::db::now;
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection, OptionalExtension};

pub fn get(conn: &Connection, key: &str) -> AppResult<Option<String>> {
    Ok(conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0)).optional()?)
}

/// Internal write without validation (used for bookkeeping such as sync timestamps).
pub fn set_raw(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        params![key, value, now()],
    )?;
    Ok(())
}

fn validate(key: &str, value: &str) -> AppResult<()> {
    match key {
        "currency" if ["USD", "EUR", "GBP", "CAD", "AUD"].contains(&value) => Ok(()),
        "currency" => Err(AppError::invalid(format!("Unsupported currency '{value}'"))),
        // UI preferences stored as a small JSON object.
        "inventory_filters" if value.len() <= 4096 && serde_json::from_str::<serde_json::Value>(value).is_ok_and(|v| v.is_object()) => Ok(()),
        "inventory_filters" => Err(AppError::invalid("Filters must be a JSON object up to 4 KB")),
        // Colours and background overlay chosen in Settings → Appearance.
        "appearance" if value.len() <= 2048 && serde_json::from_str::<serde_json::Value>(value).is_ok_and(|v| v.is_object()) => Ok(()),
        "appearance" => Err(AppError::invalid("Appearance must be a JSON object up to 2 KB")),
        // Fee percentages for "you'd receive" estimates.
        "steam_fee_pct" | "cs2_game_fee_pct" | "csfloat_fee_pct" if value.parse::<f64>().is_ok_and(|v| (0.0..=50.0).contains(&v)) => Ok(()),
        "steam_fee_pct" | "cs2_game_fee_pct" | "csfloat_fee_pct" => Err(AppError::invalid("Fees must be a number from 0 to 50 (percent)")),
        "close_to_tray" | "alerts_enabled" | "inventory_sync" | "inventory_notify" | "auto_update" if value == "0" || value == "1" => Ok(()),
        "close_to_tray" | "alerts_enabled" | "inventory_sync" | "inventory_notify" | "auto_update" => Err(AppError::invalid("Use 0 or 1")),
        "alert_interval_min" if value.parse::<u32>().is_ok_and(|v| (15..=720).contains(&v)) => Ok(()),
        "alert_interval_min" => Err(AppError::invalid("Check interval must be 15 to 720 minutes")),
        _ => Err(AppError::invalid(format!("Setting '{key}' cannot be changed from the app"))),
    }
}

/// Write from the UI: only whitelisted keys and values.
pub fn set(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    validate(key, value)?;
    set_raw(conn, key, value)
}

/// Keys the UI may read back with `settings_get`.
pub const READABLE: &[&str] = &[
    "currency",
    "inventory_filters",
    "appearance",
    "steam_fee_pct",
    "cs2_game_fee_pct",
    "csfloat_fee_pct",
    "close_to_tray",
    "alerts_enabled",
    "alert_interval_min",
    "inventory_sync",
    "inventory_notify",
    "auto_update",
];

pub fn currency(conn: &Connection) -> AppResult<String> {
    Ok(get(conn, "currency")?.unwrap_or_else(|| "USD".into()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn defaults_and_updates() {
        let conn = open_in_memory().unwrap();
        assert_eq!(currency(&conn).unwrap(), "USD");
        set(&conn, "currency", "EUR").unwrap();
        assert_eq!(currency(&conn).unwrap(), "EUR");
        set(&conn, "currency", "GBP").unwrap();
        assert_eq!(get(&conn, "currency").unwrap().as_deref(), Some("GBP"));
    }

    #[test]
    fn stores_inventory_filters_as_json() {
        let conn = open_in_memory().unwrap();
        set(&conn, "inventory_filters", r#"{"view":"list","sort":"float-asc"}"#).unwrap();
        assert!(get(&conn, "inventory_filters").unwrap().unwrap().contains("float-asc"));
        assert!(set(&conn, "inventory_filters", "[1,2]").is_err());
        set(&conn, "steam_fee_pct", "5").unwrap();
        set(&conn, "csfloat_fee_pct", "2.5").unwrap();
        assert!(set(&conn, "cs2_game_fee_pct", "80").is_err());
        assert!(set(&conn, "cs2_game_fee_pct", "ten").is_err());
        set(&conn, "close_to_tray", "0").unwrap();
        assert!(set(&conn, "close_to_tray", "yes").is_err());
        set(&conn, "alert_interval_min", "30").unwrap();
        assert!(set(&conn, "alert_interval_min", "1").is_err());
        assert!(set(&conn, "inventory_filters", &format!("{{\"x\":\"{}\"}}", "a".repeat(5000))).is_err());
        set(&conn, "appearance", r##"{"bg":"#0d0f12","overlay":{"mode":"embers"}}"##).unwrap();
        assert!(set(&conn, "appearance", "\"red\"").is_err());
    }

    #[test]
    fn rejects_unknown_keys_and_values() {
        let conn = open_in_memory().unwrap();
        assert_eq!(set(&conn, "currency", "BTC").unwrap_err().code, "invalid_input");
        assert_eq!(set(&conn, "catalog_synced_at", "x").unwrap_err().code, "invalid_input");
        assert_eq!(get(&conn, "catalog_synced_at").unwrap(), None);
    }
}
