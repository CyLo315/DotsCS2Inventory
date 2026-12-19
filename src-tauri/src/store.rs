//! Repositories for accounts, onboarding, loadouts, wishlists, sticker crafts, combos, prices and inventory cache.
use crate::db::now;
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

// ---------- Accounts ----------

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub steamid64: String,
    pub persona: String,
    pub avatar_url: Option<String>,
    pub is_sample: bool,
    pub signed_in_at: String,
}

pub fn sign_in(conn: &Connection, steamid64: &str, persona: &str, avatar_url: Option<&str>, is_sample: bool) -> AppResult<Account> {
    if steamid64.is_empty() || persona.is_empty() {
        return Err(AppError::invalid("Steam ID and name are required"));
    }
    let ts = now();
    conn.execute(
        "INSERT INTO accounts (steamid64, persona, avatar_url, is_sample, signed_in_at, signed_out_at)
         VALUES (?1, ?2, ?3, ?4, ?5, NULL)
         ON CONFLICT (steamid64) DO UPDATE SET persona = excluded.persona, avatar_url = excluded.avatar_url,
           is_sample = excluded.is_sample, signed_in_at = excluded.signed_in_at, signed_out_at = NULL",
        params![steamid64, persona, avatar_url, is_sample, ts],
    )?;
    current_account(conn)?.ok_or_else(|| AppError::new("database", "Account was not saved"))
}

pub fn current_account(conn: &Connection) -> AppResult<Option<Account>> {
    Ok(conn
        .query_row(
            "SELECT steamid64, persona, avatar_url, is_sample, signed_in_at FROM accounts
             WHERE signed_out_at IS NULL ORDER BY signed_in_at DESC LIMIT 1",
            [],
            |r| Ok(Account { steamid64: r.get(0)?, persona: r.get(1)?, avatar_url: r.get(2)?, is_sample: r.get(3)?, signed_in_at: r.get(4)? }),
        )
        .optional()?)
}

pub fn sign_out(conn: &Connection) -> AppResult<()> {
    conn.execute("UPDATE accounts SET signed_out_at = ?1 WHERE signed_out_at IS NULL", [now()])?;
    Ok(())
}

// ---------- Discord prompt ----------

pub fn discord_status(conn: &Connection) -> AppResult<String> {
    Ok(conn.query_row("SELECT status FROM discord_prompt_state WHERE id = 1", [], |r| r.get(0))?)
}

pub fn set_discord_status(conn: &Connection, status: &str) -> AppResult<()> {
    if !["pending", "later", "joined", "dismissed"].contains(&status) {
        return Err(AppError::invalid(format!("Unknown Discord prompt state '{status}'")));
    }
    conn.execute("UPDATE discord_prompt_state SET status = ?1, updated_at = ?2 WHERE id = 1", params![status, now()])?;
    Ok(())
}

// ---------- Loadouts ----------

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Pick {
    #[serde(rename = "owned", rename_all = "camelCase")]
    Owned { asset_id: String },
    #[serde(rename = "market", rename_all = "camelCase")]
    Market { skin_id: String },
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SlotPick {
    pub slot_id: String,
    pub pick: Pick,
}

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Loadout {
    pub id: i64,
    pub name: String,
    pub budget_cents: i64,
    pub initialized: bool,
    pub slots: Vec<SlotPick>,
    /// Optional spending limit per slot.
    pub slot_budgets: Vec<SlotBudget>,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SlotBudget {
    pub slot_id: String,
    pub budget_cents: i64,
}

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LoadoutSummary {
    pub id: i64,
    pub name: String,
    pub budget_cents: i64,
    pub slot_count: i64,
    pub updated_at: String,
}

fn valid_slot_id(slot_id: &str) -> AppResult<()> {
    let ok = !slot_id.is_empty() && slot_id.len() <= 32 && slot_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if ok { Ok(()) } else { Err(AppError::invalid(format!("Invalid slot id '{slot_id}'"))) }
}

pub fn first_loadout_id(conn: &Connection) -> AppResult<i64> {
    Ok(conn.query_row("SELECT id FROM loadouts ORDER BY id LIMIT 1", [], |r| r.get(0))?)
}

fn valid_name(name: &str) -> AppResult<&str> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 60 {
        return Err(AppError::invalid("Loadout name must be 1 to 60 characters"));
    }
    Ok(name)
}

pub fn list_loadouts(conn: &Connection) -> AppResult<Vec<LoadoutSummary>> {
    let mut stmt = conn.prepare(
        "SELECT l.id, l.name, l.budget_cents, (SELECT COUNT(*) FROM loadout_slots s WHERE s.loadout_id = l.id), l.updated_at
         FROM loadouts l ORDER BY l.id",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(LoadoutSummary { id: r.get(0)?, name: r.get(1)?, budget_cents: r.get(2)?, slot_count: r.get(3)?, updated_at: r.get(4)? })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn create_loadout(conn: &Connection, name: &str) -> AppResult<i64> {
    let name = valid_name(name)?;
    let ts = now();
    conn.execute("INSERT INTO loadouts (name, created_at, updated_at) VALUES (?1, ?2, ?2)", params![name, ts])?;
    Ok(conn.last_insert_rowid())
}

pub fn rename_loadout(conn: &Connection, id: i64, name: &str) -> AppResult<()> {
    let name = valid_name(name)?;
    if conn.execute("UPDATE loadouts SET name = ?1, updated_at = ?2 WHERE id = ?3", params![name, now(), id])? == 0 {
        return Err(AppError::not_found("Loadout not found"));
    }
    Ok(())
}

/// Copies a loadout with its slots and slot budgets; returns the new id.
pub fn duplicate_loadout(conn: &mut Connection, id: i64, name: &str) -> AppResult<i64> {
    let name = valid_name(name)?.to_string();
    let tx = conn.transaction()?;
    let ts = now();
    let n = tx.execute(
        "INSERT INTO loadouts (name, budget_cents, initialized, created_at, updated_at)
         SELECT ?1, budget_cents, initialized, ?2, ?2 FROM loadouts WHERE id = ?3",
        params![name, ts, id],
    )?;
    if n == 0 {
        return Err(AppError::not_found("Loadout not found"));
    }
    let new_id = tx.last_insert_rowid();
    tx.execute(
        "INSERT INTO loadout_slots (loadout_id, slot_id, owned, asset_id, catalog_id)
         SELECT ?1, slot_id, owned, asset_id, catalog_id FROM loadout_slots WHERE loadout_id = ?2",
        params![new_id, id],
    )?;
    tx.execute(
        "INSERT INTO loadout_slot_budgets (loadout_id, slot_id, budget_cents)
         SELECT ?1, slot_id, budget_cents FROM loadout_slot_budgets WHERE loadout_id = ?2",
        params![new_id, id],
    )?;
    tx.commit()?;
    Ok(new_id)
}

/// Deletes a loadout; the last remaining one cannot be deleted.
pub fn delete_loadout(conn: &Connection, id: i64) -> AppResult<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM loadouts", [], |r| r.get(0))?;
    if count <= 1 {
        return Err(AppError::invalid("Keep at least one loadout"));
    }
    if conn.execute("DELETE FROM loadouts WHERE id = ?1", [id])? == 0 {
        return Err(AppError::not_found("Loadout not found"));
    }
    Ok(())
}

pub fn get_loadout(conn: &Connection, id: i64) -> AppResult<Loadout> {
    let (name, budget_cents, initialized) = conn
        .query_row("SELECT name, budget_cents, initialized FROM loadouts WHERE id = ?1", [id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, bool>(2)?))
        })
        .optional()?
        .ok_or_else(|| AppError::not_found("Loadout not found"))?;
    let mut stmt = conn.prepare("SELECT slot_id, owned, asset_id, catalog_id FROM loadout_slots WHERE loadout_id = ?1 ORDER BY slot_id")?;
    let slots = stmt
        .query_map([id], |r| {
            let owned: bool = r.get(1)?;
            let pick = if owned { Pick::Owned { asset_id: r.get(2)? } } else { Pick::Market { skin_id: r.get(3)? } };
            Ok(SlotPick { slot_id: r.get(0)?, pick })
        })?
        .collect::<Result<_, _>>()?;
    let mut stmt = conn.prepare("SELECT slot_id, budget_cents FROM loadout_slot_budgets WHERE loadout_id = ?1 ORDER BY slot_id")?;
    let slot_budgets = stmt
        .query_map([id], |r| Ok(SlotBudget { slot_id: r.get(0)?, budget_cents: r.get(1)? }))?
        .collect::<Result<_, _>>()?;
    Ok(Loadout { id, name, budget_cents, initialized, slots, slot_budgets })
}

fn write_slot(conn: &Connection, loadout_id: i64, slot_id: &str, pick: Option<&Pick>) -> AppResult<()> {
    valid_slot_id(slot_id)?;
    match pick {
        None => {
            conn.execute("DELETE FROM loadout_slots WHERE loadout_id = ?1 AND slot_id = ?2", params![loadout_id, slot_id])?;
        }
        Some(p) => {
            let (owned, asset, catalog) = match p {
                Pick::Owned { asset_id } => (true, Some(asset_id.as_str()), None),
                Pick::Market { skin_id } => (false, None, Some(skin_id.as_str())),
            };
            conn.execute(
                "INSERT INTO loadout_slots (loadout_id, slot_id, owned, asset_id, catalog_id) VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT (loadout_id, slot_id) DO UPDATE SET owned = excluded.owned, asset_id = excluded.asset_id, catalog_id = excluded.catalog_id",
                params![loadout_id, slot_id, owned, asset, catalog],
            )?;
        }
    }
    Ok(())
}

fn touch_loadout(conn: &Connection, id: i64) -> AppResult<()> {
    if conn.execute("UPDATE loadouts SET initialized = 1, updated_at = ?1 WHERE id = ?2", params![now(), id])? == 0 {
        return Err(AppError::not_found("Loadout not found"));
    }
    Ok(())
}

pub fn set_slot(conn: &mut Connection, loadout_id: i64, slot_id: &str, pick: Option<&Pick>) -> AppResult<Loadout> {
    let tx = conn.transaction()?;
    touch_loadout(&tx, loadout_id)?;
    write_slot(&tx, loadout_id, slot_id, pick)?;
    tx.commit()?;
    get_loadout(conn, loadout_id)
}

/// Replaces every slot at once (used for the first auto-fill).
pub fn replace_slots(conn: &mut Connection, loadout_id: i64, slots: &[SlotPick]) -> AppResult<Loadout> {
    let tx = conn.transaction()?;
    touch_loadout(&tx, loadout_id)?;
    tx.execute("DELETE FROM loadout_slots WHERE loadout_id = ?1", [loadout_id])?;
    for s in slots {
        write_slot(&tx, loadout_id, &s.slot_id, Some(&s.pick))?;
    }
    tx.commit()?;
    get_loadout(conn, loadout_id)
}

pub fn set_budget(conn: &Connection, loadout_id: i64, budget_cents: i64) -> AppResult<()> {
    if !(0..=100_000_000_00).contains(&budget_cents) {
        return Err(AppError::invalid("Budget is out of range"));
    }
    if conn.execute("UPDATE loadouts SET budget_cents = ?1, updated_at = ?2 WHERE id = ?3", params![budget_cents, now(), loadout_id])? == 0 {
        return Err(AppError::not_found("Loadout not found"));
    }
    Ok(())
}

/// Sets or clears (None) the spending limit for one slot.
pub fn set_slot_budget(conn: &Connection, loadout_id: i64, slot_id: &str, budget_cents: Option<i64>) -> AppResult<()> {
    valid_slot_id(slot_id)?;
    match budget_cents {
        Some(c) if !(0..=100_000_000_00).contains(&c) => Err(AppError::invalid("Budget is out of range")),
        Some(c) => {
            conn.execute(
                "INSERT INTO loadout_slot_budgets (loadout_id, slot_id, budget_cents) VALUES (?1, ?2, ?3)
                 ON CONFLICT (loadout_id, slot_id) DO UPDATE SET budget_cents = excluded.budget_cents",
                params![loadout_id, slot_id, c],
            )?;
            Ok(())
        }
        None => {
            conn.execute("DELETE FROM loadout_slot_budgets WHERE loadout_id = ?1 AND slot_id = ?2", params![loadout_id, slot_id])?;
            Ok(())
        }
    }
}

// ---------- Wishlist ----------

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WishlistItem {
    #[serde(default)]
    pub id: i64,
    pub catalog_id: String,
    pub wear: String,
    /// The CatalogSkin object as the UI shows it, stored verbatim.
    pub skin: serde_json::Value,
    pub target_cents: i64,
    pub float_min: Option<f64>,
    pub float_max: Option<f64>,
    pub paint_seed: Option<i64>,
    pub alert: bool,
    #[serde(default)]
    pub added_at: String,
    #[serde(default)]
    pub last_alert_at: Option<String>,
    #[serde(default)]
    pub last_alert_cents: Option<i64>,
}

const WEARS: [&str; 5] = ["Factory New", "Minimal Wear", "Field-Tested", "Well-Worn", "Battle-Scarred"];

fn validate_wish(w: &WishlistItem) -> AppResult<()> {
    // Stickers have no exterior; every other item needs one.
    let is_sticker = w.catalog_id.starts_with("sticker-");
    if w.catalog_id.is_empty() || !(WEARS.contains(&w.wear.as_str()) || (is_sticker && w.wear.is_empty())) {
        return Err(AppError::invalid("Wishlist item needs a skin and a valid exterior"));
    }
    if w.target_cents < 0 {
        return Err(AppError::invalid("Target price cannot be negative"));
    }
    let in_range = |f: Option<f64>| f.is_none_or(|v| (0.0..=1.0).contains(&v));
    if !in_range(w.float_min) || !in_range(w.float_max) || matches!((w.float_min, w.float_max), (Some(a), Some(b)) if a > b) {
        return Err(AppError::invalid("Float range must be between 0 and 1, minimum first"));
    }
    if w.paint_seed.is_some_and(|s| !(0..=1000).contains(&s)) {
        return Err(AppError::invalid("Paint seed must be 0 to 1000"));
    }
    if !w.skin.is_object() {
        return Err(AppError::invalid("Skin details are missing"));
    }
    Ok(())
}

pub fn default_wishlist_id(conn: &Connection) -> AppResult<i64> {
    Ok(conn.query_row("SELECT id FROM wishlists ORDER BY id LIMIT 1", [], |r| r.get(0))?)
}

/// Adds an item; returns false if the same skin and exterior is already on the list.
pub fn wishlist_add(conn: &Connection, item: &WishlistItem) -> AppResult<bool> {
    validate_wish(item)?;
    let n = conn.execute(
        "INSERT OR IGNORE INTO wishlist_items (wishlist_id, catalog_id, wear, skin_json, target_cents, float_min, float_max, paint_seed, alert, added_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            default_wishlist_id(conn)?, item.catalog_id, item.wear, item.skin.to_string(), item.target_cents,
            item.float_min, item.float_max, item.paint_seed, item.alert, now()
        ],
    )?;
    Ok(n == 1)
}

pub fn wishlist_list(conn: &Connection) -> AppResult<Vec<WishlistItem>> {
    let mut stmt = conn.prepare(
        "SELECT id, catalog_id, wear, skin_json, target_cents, float_min, float_max, paint_seed, alert, added_at, last_alert_at, last_alert_cents
         FROM wishlist_items WHERE wishlist_id = ?1 ORDER BY added_at DESC, id DESC",
    )?;
    let rows = stmt.query_map([default_wishlist_id(conn)?], |r| {
        let skin: String = r.get(3)?;
        Ok(WishlistItem {
            id: r.get(0)?,
            catalog_id: r.get(1)?,
            wear: r.get(2)?,
            skin: serde_json::from_str(&skin).unwrap_or(serde_json::Value::Null),
            target_cents: r.get(4)?,
            float_min: r.get(5)?,
            float_max: r.get(6)?,
            paint_seed: r.get(7)?,
            alert: r.get(8)?,
            added_at: r.get(9)?,
            last_alert_at: r.get(10)?,
            last_alert_cents: r.get(11)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn wishlist_update(conn: &Connection, id: i64, target_cents: i64, alert: bool) -> AppResult<()> {
    if target_cents < 0 {
        return Err(AppError::invalid("Target price cannot be negative"));
    }
    if conn.execute("UPDATE wishlist_items SET target_cents = ?1, alert = ?2 WHERE id = ?3", params![target_cents, alert, id])? == 0 {
        return Err(AppError::not_found("Wishlist item not found"));
    }
    Ok(())
}

/// Sets the float range and paint seed a wanted item must have (None clears them).
pub fn wishlist_set_requirements(conn: &Connection, id: i64, float_min: Option<f64>, float_max: Option<f64>, paint_seed: Option<i64>) -> AppResult<()> {
    let ok = |f: Option<f64>| f.is_none_or(|v| (0.0..=1.0).contains(&v));
    if !ok(float_min) || !ok(float_max) || matches!((float_min, float_max), (Some(a), Some(b)) if a > b) {
        return Err(AppError::invalid("Float range must be between 0 and 1, minimum first"));
    }
    if paint_seed.is_some_and(|s| !(0..=1000).contains(&s)) {
        return Err(AppError::invalid("Paint seed must be 0 to 1000"));
    }
    if conn.execute("UPDATE wishlist_items SET float_min = ?1, float_max = ?2, paint_seed = ?3 WHERE id = ?4", params![float_min, float_max, paint_seed, id])? == 0 {
        return Err(AppError::not_found("Wishlist item not found"));
    }
    Ok(())
}

/// Records that an alert was shown, so the same price does not notify again within 12 hours.
pub fn wishlist_mark_alerted(conn: &Connection, id: i64, price_cents: i64) -> AppResult<()> {
    conn.execute("UPDATE wishlist_items SET last_alert_at = ?1, last_alert_cents = ?2 WHERE id = ?3", params![now(), price_cents, id])?;
    Ok(())
}

pub fn wishlist_remove(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute("DELETE FROM wishlist_items WHERE id = ?1", [id])?;
    Ok(())
}

// ---------- Sticker crafts ----------

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StickerCraft {
    #[serde(default)]
    pub id: i64,
    pub name: String,
    pub catalog_id: String,
    /// Up to five entries of { slot, stickerId, scrape }.
    pub slots: serde_json::Value,
    #[serde(default)]
    pub updated_at: String,
}

pub fn craft_save(conn: &Connection, c: &StickerCraft) -> AppResult<i64> {
    let name = c.name.trim();
    if name.is_empty() || name.len() > 60 || c.catalog_id.is_empty() {
        return Err(AppError::invalid("A craft needs a name (1 to 60 characters) and a weapon skin"));
    }
    if !c.slots.as_array().is_some_and(|a| a.len() <= 5) {
        return Err(AppError::invalid("A craft has at most five sticker slots"));
    }
    let ts = now();
    if c.id > 0 {
        let n = conn.execute(
            "UPDATE sticker_crafts SET name = ?1, catalog_id = ?2, slots_json = ?3, updated_at = ?4 WHERE id = ?5",
            params![name, c.catalog_id, c.slots.to_string(), ts, c.id],
        )?;
        if n == 0 {
            return Err(AppError::not_found("Craft not found"));
        }
        return Ok(c.id);
    }
    conn.execute(
        "INSERT INTO sticker_crafts (name, catalog_id, slots_json, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
        params![name, c.catalog_id, c.slots.to_string(), ts],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn craft_list(conn: &Connection) -> AppResult<Vec<StickerCraft>> {
    let mut stmt = conn.prepare("SELECT id, name, catalog_id, slots_json, updated_at FROM sticker_crafts ORDER BY updated_at DESC, id DESC")?;
    let rows = stmt.query_map([], |r| {
        let slots: String = r.get(3)?;
        Ok(StickerCraft {
            id: r.get(0)?,
            name: r.get(1)?,
            catalog_id: r.get(2)?,
            slots: serde_json::from_str(&slots).unwrap_or(serde_json::Value::Array(vec![])),
            updated_at: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn craft_delete(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute("DELETE FROM sticker_crafts WHERE id = ?1", [id])?;
    Ok(())
}

// ---------- Knife + glove combos ----------

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Combo {
    #[serde(default)]
    pub id: i64,
    pub name: String,
    pub knife_id: String,
    pub knife_float: f64,
    pub knife_seed: i64,
    pub glove_id: String,
    pub glove_float: f64,
    pub glove_seed: i64,
    #[serde(default)]
    pub created_at: String,
}

pub fn combo_save(conn: &Connection, c: &Combo) -> AppResult<i64> {
    let name = c.name.trim();
    if name.is_empty() || name.chars().count() > 60 || c.knife_id.is_empty() || c.glove_id.is_empty() {
        return Err(AppError::invalid("A combo needs a name (1 to 60 characters), a knife and gloves"));
    }
    for f in [c.knife_float, c.glove_float] {
        if !(0.0..=1.0).contains(&f) {
            return Err(AppError::invalid("Float values must be between 0 and 1"));
        }
    }
    for p in [c.knife_seed, c.glove_seed] {
        if !(0..=1000).contains(&p) {
            return Err(AppError::invalid("Pattern seeds must be between 0 and 1000"));
        }
    }
    conn.execute(
        "INSERT INTO combos (name, knife_id, knife_float, knife_seed, glove_id, glove_float, glove_seed, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![name, c.knife_id, c.knife_float, c.knife_seed, c.glove_id, c.glove_float, c.glove_seed, now()],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn combo_list(conn: &Connection) -> AppResult<Vec<Combo>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, knife_id, knife_float, knife_seed, glove_id, glove_float, glove_seed, created_at FROM combos ORDER BY id DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Combo {
            id: r.get(0)?,
            name: r.get(1)?,
            knife_id: r.get(2)?,
            knife_float: r.get(3)?,
            knife_seed: r.get(4)?,
            glove_id: r.get(5)?,
            glove_float: r.get(6)?,
            glove_seed: r.get(7)?,
            created_at: r.get(8)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn combo_delete(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute("DELETE FROM combos WHERE id = ?1", [id])?;
    Ok(())
}

// ---------- Prices and inventory cache (used from Phase 4/6 on) ----------

#[allow(dead_code)]
#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StoredPrice {
    pub market_hash_name: String,
    pub source: String,
    pub price_type: String,
    pub currency: String,
    pub amount_cents: i64,
    pub retrieved_at: String,
    pub is_live: bool,
}

#[allow(dead_code)]
pub fn price_insert(conn: &Connection, p: &StoredPrice) -> AppResult<()> {
    conn.execute(
        "INSERT INTO prices (market_hash_name, source, price_type, currency, amount_cents, retrieved_at, is_live)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![p.market_hash_name, p.source, p.price_type, p.currency, p.amount_cents, p.retrieved_at, p.is_live],
    )?;
    Ok(())
}

#[allow(dead_code)]
pub fn price_latest(conn: &Connection, market_hash_name: &str, source: &str) -> AppResult<Option<StoredPrice>> {
    Ok(conn
        .query_row(
            "SELECT market_hash_name, source, price_type, currency, amount_cents, retrieved_at, is_live FROM prices
             WHERE market_hash_name = ?1 AND source = ?2 ORDER BY retrieved_at DESC, id DESC LIMIT 1",
            params![market_hash_name, source],
            |r| {
                Ok(StoredPrice {
                    market_hash_name: r.get(0)?,
                    source: r.get(1)?,
                    price_type: r.get(2)?,
                    currency: r.get(3)?,
                    amount_cents: r.get(4)?,
                    retrieved_at: r.get(5)?,
                    is_live: r.get(6)?,
                })
            },
        )
        .optional()?)
}

#[allow(dead_code)]
pub fn snapshot_insert(conn: &mut Connection, steamid64: &str, source: &str, items: &[(String, String)]) -> AppResult<i64> {
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO inventory_snapshots (steamid64, fetched_at, item_count, source) VALUES (?1, ?2, ?3, ?4)",
        params![steamid64, now(), items.len() as i64, source],
    )?;
    let id = tx.last_insert_rowid();
    for (asset_id, name) in items {
        tx.execute(
            "INSERT INTO inventory_items (snapshot_id, asset_id, steamid64, market_hash_name) VALUES (?1, ?2, ?3, ?4)",
            params![id, asset_id, steamid64, name],
        )?;
    }
    tx.commit()?;
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use serde_json::json;

    #[test]
    fn combos_save_validate_and_list() {
        let conn = open_in_memory().unwrap();
        let c = Combo {
            id: 0,
            name: "Blue set".into(),
            knife_id: "skin-k".into(),
            knife_float: 0.012,
            knife_seed: 661,
            glove_id: "skin-g".into(),
            glove_float: 0.3,
            glove_seed: 12,
            created_at: String::new(),
        };
        let id = combo_save(&conn, &c).unwrap();
        let list = combo_list(&conn).unwrap();
        assert_eq!((list.len(), list[0].id, list[0].knife_seed), (1, id, 661));
        assert!(combo_save(&conn, &Combo { knife_float: 1.5, ..c.clone() }).is_err());
        assert!(combo_save(&conn, &Combo { glove_seed: 1001, ..c.clone() }).is_err());
        assert!(combo_save(&conn, &Combo { name: " ".into(), ..c.clone() }).is_err());
        combo_delete(&conn, id).unwrap();
        assert!(combo_list(&conn).unwrap().is_empty());
    }

    #[test]
    fn account_sign_in_and_out() {
        let conn = open_in_memory().unwrap();
        assert!(current_account(&conn).unwrap().is_none());
        let a = sign_in(&conn, "7656119", "Dots", None, true).unwrap();
        assert_eq!(a.persona, "Dots");
        assert!(a.is_sample);
        sign_out(&conn).unwrap();
        assert!(current_account(&conn).unwrap().is_none());
        sign_in(&conn, "7656119", "Dots 2", None, false).unwrap();
        assert_eq!(current_account(&conn).unwrap().unwrap().persona, "Dots 2");
    }

    #[test]
    fn discord_states() {
        let conn = open_in_memory().unwrap();
        set_discord_status(&conn, "later").unwrap();
        assert_eq!(discord_status(&conn).unwrap(), "later");
        assert!(set_discord_status(&conn, "maybe").is_err());
    }

    #[test]
    fn loadout_crud() {
        let mut conn = open_in_memory().unwrap();
        let id = first_loadout_id(&conn).unwrap();
        let l = get_loadout(&conn, id).unwrap();
        assert!(!l.initialized && l.slots.is_empty());

        let l = set_slot(&mut conn, id, "t-r2", Some(&Pick::Owned { asset_id: "a1".into() })).unwrap();
        assert!(l.initialized);
        assert_eq!(l.slots, vec![SlotPick { slot_id: "t-r2".into(), pick: Pick::Owned { asset_id: "a1".into() } }]);

        // Overwrite with a market pick, then clear.
        let l = set_slot(&mut conn, id, "t-r2", Some(&Pick::Market { skin_id: "skin-9".into() })).unwrap();
        assert_eq!(l.slots[0].pick, Pick::Market { skin_id: "skin-9".into() });
        let l = set_slot(&mut conn, id, "t-r2", None).unwrap();
        assert!(l.slots.is_empty() && l.initialized);

        let l = replace_slots(
            &mut conn,
            id,
            &[
                SlotPick { slot_id: "ct-r1".into(), pick: Pick::Owned { asset_id: "x".into() } },
                SlotPick { slot_id: "ct-knife".into(), pick: Pick::Market { skin_id: "k".into() } },
            ],
        )
        .unwrap();
        assert_eq!(l.slots.len(), 2);

        set_budget(&conn, id, 2500_00).unwrap();
        assert_eq!(get_loadout(&conn, id).unwrap().budget_cents, 2500_00);
        assert!(set_budget(&conn, id, -1).is_err());
        assert!(set_slot(&mut conn, id, "bad slot!", None).is_err());
        assert_eq!(set_slot(&mut conn, 999, "t-r1", None).unwrap_err().code, "not_found");

        let other = create_loadout(&conn, "Budget build").unwrap();
        delete_loadout(&conn, other).unwrap();
        assert_eq!(get_loadout(&conn, other).unwrap_err().code, "not_found");
    }

    #[test]
    fn multiple_loadouts_rename_duplicate_delete() {
        let mut conn = open_in_memory().unwrap();
        let main = first_loadout_id(&conn).unwrap();
        set_slot(&mut conn, main, "t-r2", Some(&Pick::Owned { asset_id: "a1".into() })).unwrap();
        set_slot(&mut conn, main, "ct-knife", Some(&Pick::Market { skin_id: "k1".into() })).unwrap();
        set_slot_budget(&conn, main, "ct-knife", Some(300_00)).unwrap();
        set_budget(&conn, main, 900_00).unwrap();

        let copy = duplicate_loadout(&mut conn, main, "Main (copy)").unwrap();
        let c = get_loadout(&conn, copy).unwrap();
        let m = get_loadout(&conn, main).unwrap();
        assert_eq!((c.slots.clone(), c.slot_budgets.clone(), c.budget_cents), (m.slots.clone(), m.slot_budgets.clone(), m.budget_cents));
        assert_eq!(c.name, "Main (copy)");

        // Copies are independent.
        set_slot(&mut conn, copy, "t-r2", None).unwrap();
        assert_eq!(get_loadout(&conn, main).unwrap().slots.len(), 2);

        rename_loadout(&conn, copy, "  Budget build ").unwrap();
        assert_eq!(get_loadout(&conn, copy).unwrap().name, "Budget build");
        assert!(rename_loadout(&conn, copy, "   ").is_err());
        assert_eq!(rename_loadout(&conn, 999, "x").unwrap_err().code, "not_found");

        let list = list_loadouts(&conn).unwrap();
        assert_eq!(list.iter().map(|l| (l.name.as_str(), l.slot_count)).collect::<Vec<_>>(), vec![("Main", 2), ("Budget build", 1)]);

        set_slot_budget(&conn, main, "ct-knife", None).unwrap();
        assert!(get_loadout(&conn, main).unwrap().slot_budgets.is_empty());
        assert!(set_slot_budget(&conn, main, "ct-knife", Some(-5)).is_err());

        delete_loadout(&conn, copy).unwrap();
        assert_eq!(delete_loadout(&conn, main).unwrap_err().code, "invalid_input", "the last loadout stays");
        let budgets: i64 = conn.query_row("SELECT COUNT(*) FROM loadout_slot_budgets WHERE loadout_id = ?1", [copy], |r| r.get(0)).unwrap();
        assert_eq!(budgets, 0, "slot budgets are deleted with their loadout");
    }

    #[test]
    fn pick_json_shape_matches_frontend() {
        let p: Pick = serde_json::from_value(json!({"kind": "owned", "assetId": "a1"})).unwrap();
        assert_eq!(p, Pick::Owned { asset_id: "a1".into() });
        assert_eq!(serde_json::to_value(Pick::Market { skin_id: "s".into() }).unwrap(), json!({"kind": "market", "skinId": "s"}));
    }

    fn wish(catalog_id: &str) -> WishlistItem {
        WishlistItem {
            id: 0,
            catalog_id: catalog_id.into(),
            wear: "Factory New".into(),
            skin: json!({"id": catalog_id, "name": "AWP | Dragon Lore"}),
            target_cents: 900_000,
            float_min: Some(0.0),
            float_max: Some(0.03),
            paint_seed: None,
            alert: true,
            added_at: String::new(),
            last_alert_at: None,
            last_alert_cents: None,
        }
    }

    #[test]
    fn wishlist_crud_and_validation() {
        let conn = open_in_memory().unwrap();
        assert!(wishlist_add(&conn, &wish("skin-1")).unwrap());
        assert!(!wishlist_add(&conn, &wish("skin-1")).unwrap(), "duplicates are ignored");
        let list = wishlist_list(&conn).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].skin["name"], "AWP | Dragon Lore");
        wishlist_update(&conn, list[0].id, 800_000, false).unwrap();
        let w = &wishlist_list(&conn).unwrap()[0];
        assert_eq!((w.target_cents, w.alert), (800_000, false));
        wishlist_set_requirements(&conn, w.id, Some(0.0), Some(0.07), Some(661)).unwrap();
        assert!(wishlist_set_requirements(&conn, w.id, Some(0.5), Some(0.1), None).is_err());
        assert!(wishlist_set_requirements(&conn, w.id, None, None, Some(5000)).is_err());
        wishlist_mark_alerted(&conn, w.id, 700_000).unwrap();
        let w2 = &wishlist_list(&conn).unwrap()[0];
        assert_eq!((w2.float_max, w2.paint_seed, w2.last_alert_cents), (Some(0.07), Some(661), Some(700_000)));
        assert!(w2.last_alert_at.is_some());
        wishlist_remove(&conn, w.id).unwrap();
        assert!(wishlist_list(&conn).unwrap().is_empty());

        let mut bad = wish("skin-2");
        bad.float_min = Some(0.5);
        bad.float_max = Some(0.1);
        assert!(wishlist_add(&conn, &bad).is_err());
        let mut bad = wish("skin-2");
        bad.wear = "Mint".into();
        assert!(wishlist_add(&conn, &bad).is_err());
        let mut no_wear = wish("skin-3");
        no_wear.wear = String::new();
        assert!(wishlist_add(&conn, &no_wear).is_err(), "skins need an exterior");
        let mut sticker = wish("sticker-crown");
        sticker.wear = String::new();
        assert!(wishlist_add(&conn, &sticker).unwrap(), "stickers have none");
    }

    #[test]
    fn craft_crud() {
        let conn = open_in_memory().unwrap();
        let c = StickerCraft { id: 0, name: "Crown AK".into(), catalog_id: "skin-1".into(), slots: json!([{"slot": 0, "stickerId": "st-1", "scrape": 0}]), updated_at: String::new() };
        let id = craft_save(&conn, &c).unwrap();
        let updated = StickerCraft { id, name: "Crown AK v2".into(), ..c.clone() };
        assert_eq!(craft_save(&conn, &updated).unwrap(), id);
        let list = craft_list(&conn).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].name, "Crown AK v2");
        assert!(craft_save(&conn, &StickerCraft { slots: json!([1, 2, 3, 4, 5, 6]), ..c.clone() }).is_err());
        craft_delete(&conn, id).unwrap();
        assert!(craft_list(&conn).unwrap().is_empty());
    }

    #[test]
    fn prices_and_snapshots() {
        let mut conn = open_in_memory().unwrap();
        let p = |cents, at: &str| StoredPrice {
            market_hash_name: "AK-47 | Redline (Field-Tested)".into(),
            source: "steam".into(),
            price_type: "lowest listing".into(),
            currency: "USD".into(),
            amount_cents: cents,
            retrieved_at: at.into(),
            is_live: true,
        };
        price_insert(&conn, &p(2831, "2026-12-18T06:00:00Z")).unwrap();
        price_insert(&conn, &p(2900, "2026-12-18T07:00:00Z")).unwrap();
        assert_eq!(price_latest(&conn, "AK-47 | Redline (Field-Tested)", "steam").unwrap().unwrap().amount_cents, 2900);
        assert!(price_latest(&conn, "AK-47 | Redline (Field-Tested)", "csfloat").unwrap().is_none());
        let bad = StoredPrice { source: "ebay".into(), ..p(1, "x") };
        assert!(price_insert(&conn, &bad).is_err(), "source is constrained");

        let id = snapshot_insert(&mut conn, "7656119", "steam", &[("1".into(), "A".into()), ("2".into(), "B".into())]).unwrap();
        let n: i64 = conn.query_row("SELECT COUNT(*) FROM inventory_items WHERE snapshot_id = ?1", [id], |r| r.get(0)).unwrap();
        assert_eq!(n, 2);
    }
}
