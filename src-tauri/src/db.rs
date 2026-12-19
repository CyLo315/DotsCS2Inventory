//! SQLite connection and versioned migrations.
use crate::error::AppResult;
use rusqlite::{params, Connection};
use std::path::Path;

/// Ordered migrations. Never edit an applied one; add a new file instead.
const MIGRATIONS: &[(i64, &str)] = &[
    (1, include_str!("../migrations/0001_init.sql")),
    (2, include_str!("../migrations/0002_steam.sql")),
    (3, include_str!("../migrations/0003_loadouts.sql")),
    (4, include_str!("../migrations/0004_prices.sql")),
    (5, include_str!("../migrations/0005_palettes.sql")),
    (6, include_str!("../migrations/0006_alerts.sql")),
    (7, include_str!("../migrations/0007_combos.sql")),
    (8, include_str!("../migrations/0008_skinport.sql")),
];

pub fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

pub fn open(path: &Path) -> AppResult<Connection> {
    let conn = Connection::open(path)?;
    configure(&conn)?;
    migrate(&conn)?;
    Ok(conn)
}

#[cfg(test)]
pub fn open_in_memory() -> AppResult<Connection> {
    let conn = Connection::open_in_memory()?;
    configure(&conn)?;
    migrate(&conn)?;
    Ok(conn)
}

fn configure(conn: &Connection) -> AppResult<()> {
    conn.pragma_update(None, "foreign_keys", "ON")?;
    // journal_mode returns a row, so read it instead of executing it.
    conn.query_row("PRAGMA journal_mode = WAL", [], |_| Ok(()))?;
    conn.busy_timeout(std::time::Duration::from_secs(5))?;
    Ok(())
}

pub fn migrate(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);",
    )?;
    let current: i64 = conn.query_row("SELECT COALESCE(MAX(version), 0) FROM schema_migrations", [], |r| r.get(0))?;
    for (version, sql) in MIGRATIONS.iter().filter(|(v, _)| *v > current) {
        conn.execute_batch("BEGIN")?;
        let applied = conn
            .execute_batch(sql)
            .and_then(|_| conn.execute("INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)", params![version, now()]));
        match applied {
            Ok(_) => conn.execute_batch("COMMIT")?,
            Err(e) => {
                conn.execute_batch("ROLLBACK")?;
                return Err(e.into());
            }
        }
    }
    Ok(())
}

pub fn schema_version(conn: &Connection) -> AppResult<i64> {
    Ok(conn.query_row("SELECT COALESCE(MAX(version), 0) FROM schema_migrations", [], |r| r.get(0))?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_apply_and_are_idempotent() {
        let conn = open_in_memory().unwrap();
        assert_eq!(schema_version(&conn).unwrap(), MIGRATIONS.last().unwrap().0);
        migrate(&conn).unwrap();
        let rows: i64 = conn.query_row("SELECT COUNT(*) FROM schema_migrations", [], |r| r.get(0)).unwrap();
        assert_eq!(rows as usize, MIGRATIONS.len());
    }

    #[test]
    fn expected_tables_exist() {
        let conn = open_in_memory().unwrap();
        for t in [
            "accounts", "settings", "item_catalog", "inventory_items", "inventory_snapshots", "prices", "loadouts",
            "loadout_slots", "loadout_slot_budgets", "wishlists", "wishlist_items", "sticker_crafts", "discord_prompt_state",
        ] {
            let n: i64 = conn
                .query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1", [t], |r| r.get(0))
                .unwrap();
            assert_eq!(n, 1, "missing table {t}");
        }
    }

    #[test]
    fn seed_rows_exist() {
        let conn = open_in_memory().unwrap();
        let loadouts: i64 = conn.query_row("SELECT COUNT(*) FROM loadouts", [], |r| r.get(0)).unwrap();
        let discord: String = conn.query_row("SELECT status FROM discord_prompt_state", [], |r| r.get(0)).unwrap();
        assert_eq!(loadouts, 1);
        assert_eq!(discord, "pending");
    }

    #[test]
    fn foreign_keys_are_enforced() {
        let conn = open_in_memory().unwrap();
        let r = conn.execute("INSERT INTO loadout_slots (loadout_id, slot_id, owned, asset_id) VALUES (999, 's', 1, 'a')", []);
        assert!(r.is_err());
    }
}
