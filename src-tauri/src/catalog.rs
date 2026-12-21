//! Item catalogue from ByMykel/CSGO-API: parse, validate, store in SQLite, query.
use crate::db::now;
use crate::error::{AppError, AppResult};
use crate::http::{Http, Provider};
use crate::settings;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;

const BASE: &str = "https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en";
pub const SYNC_KEY: &str = "catalog_synced_at";
// Checked on every launch; a copy older than a day is downloaded again.
const STALE_AFTER_DAYS: i64 = 1;

// ---------- Raw JSON shapes (only the fields we use) ----------

#[derive(Debug, Deserialize, Default)]
struct Named {
    #[serde(default)]
    id: Option<Value>,
    /// Numeric weapon id (def_index) on `weapon` objects.
    #[serde(default)]
    weapon_id: Option<Value>,
    #[serde(default)]
    name: Option<String>,
}

impl Named {
    fn id_str(&self) -> Option<String> {
        match &self.id {
            Some(Value::String(s)) => Some(s.clone()),
            Some(Value::Number(n)) => Some(n.to_string()),
            _ => None,
        }
    }
}

#[derive(Debug, Deserialize, Default)]
struct RawRarity {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    color: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawSkin {
    id: String,
    name: String,
    #[serde(default)]
    paint_index: Option<Value>,
    #[serde(default)]
    weapon: Option<Named>,
    #[serde(default)]
    category: Option<Named>,
    #[serde(default)]
    pattern: Option<Named>,
    #[serde(default)]
    rarity: Option<RawRarity>,
    #[serde(default)]
    min_float: Option<f64>,
    #[serde(default)]
    max_float: Option<f64>,
    #[serde(default)]
    stattrak: Option<bool>,
    #[serde(default)]
    souvenir: Option<bool>,
    #[serde(default)]
    team: Option<Named>,
    #[serde(default)]
    image: Option<String>,
    /// Doppler / Gamma Doppler variant ("Phase 2", "Ruby", ...); each has its own paint index and image.
    #[serde(default)]
    phase: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawSticker {
    id: String,
    name: String,
    #[serde(default)]
    rarity: Option<RawRarity>,
    #[serde(default, rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    market_hash_name: Option<String>,
    #[serde(default)]
    effect: Option<String>,
    #[serde(default)]
    tournament: Option<Value>,
    #[serde(default)]
    image: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawCollection {
    id: String,
    name: String,
    #[serde(default)]
    image: Option<String>,
}

// ---------- Validated rows ----------

#[derive(Debug, Clone, Default, PartialEq)]
pub struct CatalogRow {
    pub id: String,
    pub kind: &'static str,
    pub name: String,
    pub market_hash_name: Option<String>,
    pub weapon_id: Option<String>,
    pub weapon_name: Option<String>,
    pub def_index: Option<u32>,
    pub paint_index: Option<u32>,
    pub category: Option<String>,
    pub pattern: Option<String>,
    pub rarity_name: Option<String>,
    pub rarity_color: Option<String>,
    pub min_float: Option<f64>,
    pub max_float: Option<f64>,
    pub stattrak: bool,
    pub souvenir: bool,
    pub team: Option<String>,
    pub sticker_type: Option<String>,
    pub effect: Option<String>,
    pub tournament: Option<String>,
    pub image: Option<String>,
    pub phase: Option<String>,
}

#[derive(Debug, Default, PartialEq)]
pub struct Parsed {
    pub rows: Vec<CatalogRow>,
    pub rejected: usize,
}

fn as_u32(v: &Option<Value>) -> Option<u32> {
    match v {
        Some(Value::Number(n)) => n.as_u64().and_then(|x| u32::try_from(x).ok()),
        Some(Value::String(s)) => s.parse().ok(),
        _ => None,
    }
}

fn valid_image(url: &Option<String>) -> bool {
    url.as_deref().is_some_and(|u| u.starts_with("https://") && u.len() < 2048)
}

fn valid_color(c: &Option<String>) -> Option<String> {
    c.as_ref().filter(|c| c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|h| h.is_ascii_hexdigit())).cloned()
}

fn valid_float(f: Option<f64>) -> bool {
    f.is_none_or(|v| (0.0..=1.0).contains(&v))
}

/// Parses an element at a time so one malformed entry does not reject the whole file.
fn parse_list<T: for<'de> Deserialize<'de>>(json: &str) -> AppResult<(Vec<T>, usize)> {
    let values: Vec<Value> = serde_json::from_str(json)?;
    let mut ok = Vec::with_capacity(values.len());
    let mut bad = 0;
    for v in values {
        match serde_json::from_value::<T>(v) {
            Ok(t) => ok.push(t),
            Err(_) => bad += 1,
        }
    }
    Ok((ok, bad))
}

pub fn parse_skins(json: &str) -> AppResult<Parsed> {
    let (raw, mut rejected) = parse_list::<RawSkin>(json)?;
    let mut rows = Vec::with_capacity(raw.len());
    for s in raw {
        if s.id.is_empty() || s.name.is_empty() || !valid_image(&s.image) || !valid_float(s.min_float) || !valid_float(s.max_float) {
            rejected += 1;
            continue;
        }
        let rarity = s.rarity.unwrap_or_default();
        rows.push(CatalogRow {
            id: s.id,
            kind: "skin",
            market_hash_name: None,
            weapon_id: s.weapon.as_ref().and_then(Named::id_str),
            def_index: s.weapon.as_ref().and_then(|w| as_u32(&w.weapon_id)),
            paint_index: as_u32(&s.paint_index),
            weapon_name: s.weapon.and_then(|w| w.name),
            category: s.category.and_then(|c| c.name),
            pattern: s.pattern.and_then(|p| p.name),
            rarity_color: valid_color(&rarity.color),
            rarity_name: rarity.name,
            min_float: s.min_float,
            max_float: s.max_float,
            stattrak: s.stattrak.unwrap_or(false),
            souvenir: s.souvenir.unwrap_or(false),
            team: s.team.as_ref().and_then(Named::id_str),
            image: s.image,
            phase: s.phase.filter(|p| !p.is_empty()),
            name: s.name,
            ..Default::default()
        });
    }
    Ok(Parsed { rows, rejected })
}

pub fn parse_stickers(json: &str) -> AppResult<Parsed> {
    let (raw, mut rejected) = parse_list::<RawSticker>(json)?;
    let mut rows = Vec::with_capacity(raw.len());
    for s in raw {
        if s.id.is_empty() || s.name.is_empty() || !valid_image(&s.image) {
            rejected += 1;
            continue;
        }
        let rarity = s.rarity.unwrap_or_default();
        let tournament = match s.tournament {
            Some(Value::Object(o)) => o.get("name").and_then(Value::as_str).map(str::to_string),
            Some(Value::String(t)) => Some(t),
            _ => None,
        };
        rows.push(CatalogRow {
            id: s.id,
            kind: "sticker",
            name: s.name,
            market_hash_name: s.market_hash_name,
            rarity_color: valid_color(&rarity.color),
            rarity_name: rarity.name,
            sticker_type: s.kind,
            effect: s.effect,
            tournament,
            image: s.image,
            ..Default::default()
        });
    }
    Ok(Parsed { rows, rejected })
}

pub fn parse_collections(json: &str) -> AppResult<Parsed> {
    let (raw, mut rejected) = parse_list::<RawCollection>(json)?;
    let mut rows = Vec::with_capacity(raw.len());
    for c in raw {
        if c.id.is_empty() || c.name.is_empty() {
            rejected += 1;
            continue;
        }
        rows.push(CatalogRow { id: c.id, kind: "collection", name: c.name, image: c.image.filter(|u| u.starts_with("https://")), ..Default::default() });
    }
    Ok(Parsed { rows, rejected })
}

/// Replaces all rows of one kind in a single transaction.
pub fn store(conn: &mut Connection, kind: &str, rows: &[CatalogRow]) -> AppResult<usize> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM item_catalog WHERE kind = ?1", [kind])?;
    let ts = now();
    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO item_catalog (id, kind, name, market_hash_name, weapon_id, weapon_name, category, pattern,
               rarity_name, rarity_color, min_float, max_float, stattrak, souvenir, team, sticker_type, effect, tournament, image, updated_at,
               def_index, paint_index, phase)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23)",
        )?;
        for r in rows {
            stmt.execute(params![
                r.id, r.kind, r.name, r.market_hash_name, r.weapon_id, r.weapon_name, r.category, r.pattern, r.rarity_name,
                r.rarity_color, r.min_float, r.max_float, r.stattrak, r.souvenir, r.team, r.sticker_type, r.effect, r.tournament,
                r.image, ts, r.def_index, r.paint_index, r.phase
            ])?;
        }
    }
    tx.commit()?;
    Ok(rows.len())
}

// ---------- Queries for the UI (shapes match src/services/types.ts) ----------

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct Rarity {
    pub name: String,
    pub color: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSkin {
    pub id: String,
    pub name: String,
    pub weapon_id: String,
    pub weapon_name: String,
    pub category: String,
    pub pattern: String,
    pub rarity: Rarity,
    pub min_float: f64,
    pub max_float: f64,
    pub stattrak: bool,
    pub team: String,
    pub image: String,
    /// Weapon def_index and paint_index (for CSFloat searches); missing on older cached copies.
    #[serde(default)]
    pub def_index: Option<u32>,
    #[serde(default)]
    pub paint_index: Option<u32>,
    /// Doppler / Gamma Doppler phase, when the finish has variants.
    #[serde(default)]
    pub phase: Option<String>,
}

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSticker {
    pub id: String,
    pub name: String,
    pub rarity: Rarity,
    #[serde(rename = "type")]
    pub sticker_type: String,
    pub effect: String,
    pub tournament: String,
    pub image: String,
}

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CatalogStatus {
    pub skins: i64,
    pub stickers: i64,
    pub collections: i64,
    pub synced_at: Option<String>,
    pub stale: bool,
}

const DEFAULT_COLOR: &str = "#b0c3d9";

fn like(q: &Option<String>) -> String {
    format!("%{}%", q.as_deref().unwrap_or("").trim().replace('%', "").replace('_', ""))
}

const SKIN_COLUMNS: &str = "id, name, weapon_id, weapon_name, category, pattern, rarity_name, rarity_color, min_float, max_float, stattrak, team, image, def_index, paint_index, phase";

fn skin_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<CatalogSkin> {
    Ok(CatalogSkin {
        id: r.get(0)?,
        name: r.get(1)?,
        weapon_id: r.get::<_, Option<String>>(2)?.unwrap_or_default(),
        weapon_name: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
        category: r.get::<_, Option<String>>(4)?.unwrap_or_default(),
        pattern: r.get::<_, Option<String>>(5)?.unwrap_or_default(),
        rarity: Rarity {
            name: r.get::<_, Option<String>>(6)?.unwrap_or_default(),
            color: r.get::<_, Option<String>>(7)?.unwrap_or_else(|| DEFAULT_COLOR.into()),
        },
        min_float: r.get::<_, Option<f64>>(8)?.unwrap_or(0.0),
        max_float: r.get::<_, Option<f64>>(9)?.unwrap_or(1.0),
        stattrak: r.get(10)?,
        team: r.get::<_, Option<String>>(11)?.unwrap_or_else(|| "both".into()),
        image: r.get::<_, Option<String>>(12)?.unwrap_or_default(),
        def_index: r.get(13)?,
        paint_index: r.get(14)?,
        phase: r.get(15)?,
    })
}

/// Image URL of a catalogue entry.
pub fn image_for(conn: &Connection, id: &str) -> AppResult<Option<String>> {
    Ok(conn.query_row("SELECT image FROM item_catalog WHERE id = ?1", [id], |r| r.get::<_, Option<String>>(0)).optional()?.flatten())
}

/// Exact-name lookup used to attach catalogue data to inventory items.
pub fn find_skin_by_name(conn: &Connection, name: &str) -> AppResult<Option<CatalogSkin>> {
    Ok(conn
        .query_row(&format!("SELECT {SKIN_COLUMNS} FROM item_catalog WHERE kind = 'skin' AND name = ?1 LIMIT 1"), [name], skin_from_row)
        .optional()?)
}

pub fn list_skins(conn: &Connection, query: &Option<String>, weapon_ids: &Option<Vec<String>>, category: &Option<String>, limit: u32) -> AppResult<Vec<CatalogSkin>> {
    let weapons = weapon_ids.as_ref().map(|w| serde_json::to_string(w)).transpose()?;
    let mut stmt = conn.prepare(&format!(
        "SELECT {SKIN_COLUMNS} FROM item_catalog
         WHERE kind = 'skin' AND name LIKE ?1
           AND (?2 IS NULL OR weapon_id IN (SELECT value FROM json_each(?2)))
           AND (?3 IS NULL OR category = ?3)
         ORDER BY name LIMIT ?4"
    ))?;
    let rows = stmt.query_map(params![like(query), weapons, category, limit.min(10_000)], skin_from_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn list_stickers(conn: &Connection, query: &Option<String>, limit: u32) -> AppResult<Vec<CatalogSticker>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, rarity_name, rarity_color, sticker_type, effect, tournament, image
         FROM item_catalog WHERE kind = 'sticker' AND name LIKE ?1 ORDER BY name LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![like(query), limit.min(10_000)], |r| {
        Ok(CatalogSticker {
            id: r.get(0)?,
            name: r.get(1)?,
            rarity: Rarity {
                name: r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                color: r.get::<_, Option<String>>(3)?.unwrap_or_else(|| DEFAULT_COLOR.into()),
            },
            sticker_type: r.get::<_, Option<String>>(4)?.unwrap_or_default(),
            effect: r.get::<_, Option<String>>(5)?.unwrap_or_default(),
            tournament: r.get::<_, Option<String>>(6)?.unwrap_or_default(),
            image: r.get::<_, Option<String>>(7)?.unwrap_or_default(),
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn status(conn: &Connection) -> AppResult<CatalogStatus> {
    let count = |kind: &str| -> AppResult<i64> {
        Ok(conn.query_row("SELECT COUNT(*) FROM item_catalog WHERE kind = ?1", [kind], |r| r.get(0))?)
    };
    let synced_at = settings::get(conn, SYNC_KEY)?;
    let stale = synced_at
        .as_deref()
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
        .is_none_or(|t| chrono::Utc::now().signed_duration_since(t).num_days() >= STALE_AFTER_DAYS);
    Ok(CatalogStatus { skins: count("skin")?, stickers: count("sticker")?, collections: count("collection")?, synced_at, stale })
}

/// Downloaded and validated data, ready to store.
pub struct Downloaded {
    pub skins: Parsed,
    pub stickers: Parsed,
    pub collections: Parsed,
}

pub async fn download(http: &Http) -> AppResult<Downloaded> {
    let fetch = |file: &'static str| async move {
        let v: Value = http.get_json(Provider::Catalog, &format!("{BASE}/{file}"), None).await?;
        Ok::<String, AppError>(v.to_string())
    };
    let skins = parse_skins(&fetch("skins.json").await?)?;
    let stickers = parse_stickers(&fetch("stickers.json").await?)?;
    let collections = parse_collections(&fetch("collections.json").await?)?;
    // Sanity floor: a real catalogue has thousands of skins; refuse obviously broken downloads.
    if skins.rows.len() < 500 || stickers.rows.len() < 500 {
        return Err(AppError::validation(format!(
            "Catalogue looks incomplete ({} skins, {} stickers); keeping the previous copy",
            skins.rows.len(),
            stickers.rows.len()
        )));
    }
    Ok(Downloaded { skins, stickers, collections })
}

pub fn store_all(conn: &mut Connection, d: &Downloaded) -> AppResult<CatalogStatus> {
    store(conn, "skin", &d.skins.rows)?;
    store(conn, "sticker", &d.stickers.rows)?;
    store(conn, "collection", &d.collections.rows)?;
    settings::set_raw(conn, SYNC_KEY, &now())?;
    status(conn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    const SKINS: &str = r##"[
      {"id":"skin-1","name":"AK-47 | Redline","weapon":{"id":"weapon_ak47","weapon_id":7,"name":"AK-47"},"paint_index":"282",
       "category":{"id":"c","name":"Rifles"},"pattern":{"id":"p","name":"Redline"},"min_float":0.1,"max_float":0.7,
       "rarity":{"id":"r","name":"Classified","color":"#d32ce6"},"stattrak":true,"team":{"id":"terrorists","name":"T"},
       "image":"https://example.com/ak.png","extra":"ignored"},
      {"id":"skin-2","name":"Bad float","min_float":3.0,"image":"https://example.com/x.png"},
      {"id":"skin-3","name":"No image"},
      {"id":"skin-4","name":"Weird colour","rarity":{"name":"Covert","color":"red"},"image":"https://example.com/y.png","phase":"Ruby"},
      {"name":"missing id"}
    ]"##;

    const STICKERS: &str = r##"[
      {"id":"st-1","name":"Sticker | Crown (Foil)","rarity":{"name":"Exotic","color":"#d32ce6"},"type":"Other",
       "tournament":null,"image":"https://example.com/crown.png","market_hash_name":"Sticker | Crown (Foil)"},
      {"id":"st-2","name":"Sticker | Titan (Holo) | Katowice 2014","type":"Team","tournament":{"id":1,"name":"Katowice 2014"},
       "image":"https://example.com/titan.png"}
    ]"##;

    #[test]
    fn parses_and_validates_skins() {
        let p = parse_skins(SKINS).unwrap();
        assert_eq!(p.rows.len(), 2);
        assert_eq!(p.rejected, 3);
        let ak = &p.rows[0];
        assert_eq!(ak.weapon_id.as_deref(), Some("weapon_ak47"));
        assert_eq!(ak.team.as_deref(), Some("terrorists"));
        assert_eq!((ak.def_index, ak.paint_index), (Some(7), Some(282)));
        assert!(ak.stattrak);
        assert_eq!(p.rows[1].rarity_color, None, "invalid colours are dropped");
        assert_eq!((ak.phase.as_deref(), p.rows[1].phase.as_deref()), (None, Some("Ruby")), "Doppler phases are kept");
    }

    #[test]
    fn phase_round_trips_through_the_database() {
        let mut conn = crate::db::open_in_memory().unwrap();
        store(&mut conn, "skin", &parse_skins(SKINS).unwrap().rows).unwrap();
        let skins = list_skins(&conn, &None, &None, &None, 10).unwrap();
        assert_eq!(skins.iter().find(|s| s.id == "skin-4").unwrap().phase.as_deref(), Some("Ruby"));
    }

    #[test]
    fn parses_stickers_with_tournament() {
        let p = parse_stickers(STICKERS).unwrap();
        assert_eq!(p.rows.len(), 2);
        assert_eq!(p.rows[1].tournament.as_deref(), Some("Katowice 2014"));
        assert_eq!(p.rows[0].tournament, None);
    }

    #[test]
    fn rejects_non_array_json() {
        assert!(parse_skins(r#"{"not":"a list"}"#).is_err());
    }

    #[test]
    fn store_query_and_status() {
        let mut conn = open_in_memory().unwrap();
        assert!(status(&conn).unwrap().stale);
        store(&mut conn, "skin", &parse_skins(SKINS).unwrap().rows).unwrap();
        store(&mut conn, "sticker", &parse_stickers(STICKERS).unwrap().rows).unwrap();
        settings::set_raw(&conn, SYNC_KEY, &now()).unwrap();

        let all = list_skins(&conn, &None, &None, &None, 100).unwrap();
        assert_eq!(all.len(), 2);
        let ak = list_skins(&conn, &Some("redline".into()), &Some(vec!["weapon_ak47".into()]), &Some("Rifles".into()), 10).unwrap();
        assert_eq!(ak.len(), 1);
        assert_eq!(ak[0].rarity.color, "#d32ce6");
        assert_eq!((ak[0].def_index, ak[0].paint_index), (Some(7), Some(282)));
        let none = list_skins(&conn, &None, &Some(vec!["weapon_awp".into()]), &None, 10).unwrap();
        assert!(none.is_empty());
        let st = list_stickers(&conn, &Some("titan".into()), 10).unwrap();
        assert_eq!(st[0].tournament, "Katowice 2014");

        let s = status(&conn).unwrap();
        assert_eq!((s.skins, s.stickers, s.stale), (2, 2, false));

        // Re-storing replaces rather than duplicates.
        store(&mut conn, "skin", &parse_skins(SKINS).unwrap().rows[..1]).unwrap();
        assert_eq!(status(&conn).unwrap().skins, 1);
    }
}
