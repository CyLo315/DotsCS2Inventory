//! Steam profile and CS2 inventory: fetch, validate, map to app items, cache in SQLite.
use crate::catalog::{self, CatalogSkin};
use crate::db::now;
use crate::error::{AppError, AppResult};
use crate::http::{Http, Provider};
use crate::inspect;
use crate::settings;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

pub const MIN_REFRESH_SECS: i64 = 5 * 60;
const BACKOFF_SECS: i64 = 30 * 60;
const BACKOFF_KEY: &str = "inventory_backoff_until";
const ATTEMPT_KEY: &str = "inventory_last_attempt";
const MIN_ATTEMPT_SECS: i64 = 60;
const MAX_PAGES: usize = 10;
const IMAGE_BASE: &str = "https://community.akamai.steamstatic.com/economy/image/";

// ---------- Profile ----------

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub persona: String,
    pub avatar_url: Option<String>,
    pub public: Option<bool>,
    pub source: &'static str,
}

fn cdata(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let start = xml.find(&open)? + open.len();
    let end = start + xml[start..].find(&format!("</{tag}>"))?;
    let inner = xml[start..end].trim();
    let inner = inner.strip_prefix("<![CDATA[").and_then(|s| s.strip_suffix("]]>")).unwrap_or(inner);
    Some(inner.trim().to_string()).filter(|s| !s.is_empty())
}

/// Parses https://steamcommunity.com/profiles/<id>/?xml=1
pub fn parse_profile_xml(xml: &str) -> Option<Profile> {
    let persona = cdata(xml, "steamID")?;
    Some(Profile {
        persona,
        avatar_url: cdata(xml, "avatarFull").filter(|u| u.starts_with("https://")),
        public: cdata(xml, "privacyState").map(|s| s == "public"),
        source: "profile_xml",
    })
}

#[derive(Deserialize)]
struct Summaries {
    response: SummariesInner,
}
#[derive(Deserialize)]
struct SummariesInner {
    #[serde(default)]
    players: Vec<Player>,
}
#[derive(Deserialize)]
struct Player {
    personaname: String,
    #[serde(default)]
    avatarfull: Option<String>,
    #[serde(default)]
    communityvisibilitystate: Option<u8>,
}

pub async fn fetch_profile(http: &Http, steamid64: &str, web_api_key: Option<&str>) -> AppResult<Profile> {
    if let Some(key) = web_api_key {
        let url = format!("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key={key}&steamids={steamid64}");
        if let Ok(s) = http.get_json::<Summaries>(Provider::Steam, &url, None).await {
            if let Some(p) = s.response.players.into_iter().next() {
                return Ok(Profile {
                    persona: p.personaname,
                    avatar_url: p.avatarfull.filter(|u| u.starts_with("https://")),
                    public: p.communityvisibilitystate.map(|v| v == 3),
                    source: "web_api",
                });
            }
        }
    }
    let (status, body) = http.get_raw(Provider::Steam, &format!("https://steamcommunity.com/profiles/{steamid64}/?xml=1"), None).await?;
    if status != 200 {
        return Err(AppError::new("http_status", format!("Steam profile answered HTTP {status}")));
    }
    parse_profile_xml(&body).ok_or_else(|| AppError::validation("Could not read the Steam profile"))
}

// ---------- Inventory JSON ----------

#[derive(Debug, Deserialize)]
pub struct InvPage {
    #[serde(default)]
    assets: Vec<Asset>,
    #[serde(default)]
    descriptions: Vec<Desc>,
    #[serde(default)]
    asset_properties: Vec<AssetProps>,
    #[serde(default)]
    more_items: Option<Value>,
    #[serde(default)]
    last_assetid: Option<String>,
    #[serde(default)]
    total_inventory_count: Option<u64>,
}

#[derive(Debug, Deserialize)]
struct Asset {
    assetid: String,
    classid: String,
    instanceid: String,
}

#[derive(Debug, Deserialize)]
struct DescLine {
    #[serde(default)]
    value: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Action {
    #[serde(default)]
    link: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Tag {
    #[serde(default)]
    category: Option<String>,
    #[serde(default)]
    internal_name: Option<String>,
    #[serde(default)]
    localized_tag_name: Option<String>,
    #[serde(default)]
    color: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Desc {
    classid: String,
    instanceid: String,
    #[serde(default)]
    icon_url: Option<String>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    market_hash_name: Option<String>,
    #[serde(default, rename = "type")]
    item_type: Option<String>,
    #[serde(default)]
    name_color: Option<String>,
    #[serde(default)]
    tradable: Option<Value>,
    #[serde(default)]
    marketable: Option<Value>,
    #[serde(default)]
    descriptions: Vec<DescLine>,
    #[serde(default)]
    actions: Vec<Action>,
    #[serde(default)]
    tags: Vec<Tag>,
    #[serde(default)]
    fraudwarnings: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct AssetProps {
    assetid: String,
    #[serde(default)]
    asset_properties: Vec<Prop>,
}

#[derive(Debug, Deserialize)]
struct Prop {
    #[serde(default)]
    propertyid: Option<Value>,
    #[serde(default)]
    int_value: Option<Value>,
    #[serde(default)]
    float_value: Option<Value>,
    #[serde(default)]
    string_value: Option<String>,
    #[serde(default)]
    name: Option<String>,
}

fn truthy(v: &Option<Value>) -> bool {
    match v {
        Some(Value::Number(n)) => n.as_i64().unwrap_or(0) != 0,
        Some(Value::Bool(b)) => *b,
        Some(Value::String(s)) => s == "1" || s == "true",
        _ => false,
    }
}

fn num(v: &Option<Value>) -> Option<f64> {
    match v {
        Some(Value::Number(n)) => n.as_f64(),
        Some(Value::String(s)) => s.parse().ok(),
        _ => None,
    }
}

// ---------- Mapped items ----------

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Rarity {
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemSticker {
    pub name: String,
    pub image: Option<String>,
    pub kind: String,
    /// Scrape level 0–1 from the inspect certificate, when it carries one.
    #[serde(default)]
    pub wear: Option<f32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamItem {
    pub asset_id: String,
    pub class_id: String,
    pub name: String,
    pub market_hash_name: String,
    pub item_type: String,
    pub type_tag: Option<String>,
    pub weapon: Option<String>,
    #[serde(default)]
    pub collection: Option<String>,
    /// Agent side from the "Team" tag, e.g. "Terrorist" or "Counter-Terrorist".
    #[serde(default)]
    pub team: Option<String>,
    pub exterior: Option<String>,
    pub rarity: Rarity,
    pub quality: Option<String>,
    pub stattrak: bool,
    pub souvenir: bool,
    pub image: Option<String>,
    pub tradable: bool,
    pub marketable: bool,
    pub stickers: Vec<ItemSticker>,
    pub inspect_link: Option<String>,
    pub float: Option<f64>,
    pub paint_seed: Option<u32>,
    pub paint_index: Option<u32>,
    /// "steam" = asset properties from the inventory API, "inspect" = decoded inspect link, None = not available.
    pub float_source: Option<String>,
    pub kills: Option<u32>,
    pub name_tag: Option<String>,
    #[serde(default)]
    pub catalog: Option<CatalogSkin>,
}

/// Pulls names and images out of Steam's sticker/charm HTML block.
/// Reads `name="value"` from inside one HTML tag.
fn attr(tag: &str, name: &str) -> Option<String> {
    let key = format!("{name}=\"");
    let start = tag.find(&key)? + key.len();
    let end = tag[start..].find('"')?;
    Some(tag[start..start + end].replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'"))
}

fn kind_of(label: &str, default: &str) -> String {
    match label {
        "Patch" => "patch",
        "Charm" => "charm",
        "Sticker" => "sticker",
        _ => default,
    }
    .to_string()
}

/// Steam's sticker/charm block: one `<img src=".." title="Sticker: NAME">` per slot, then
/// `<br>Sticker: A, B` as plain text. Names can contain commas, so the per-image titles are used
/// when present and the plain-text list only as a fallback.
fn parse_attachments(html: &str) -> Vec<ItemSticker> {
    let default = if html.contains("keychain_info") { "charm" } else { "sticker" };
    let from_images: Vec<ItemSticker> = html
        .split("<img")
        .skip(1)
        .filter_map(|chunk| {
            let tag = &chunk[..chunk.find('>').unwrap_or(chunk.len())];
            let title = attr(tag, "title")?;
            let (label, name) = title.split_once(": ")?;
            Some(ItemSticker {
                name: name.trim().to_string(),
                image: attr(tag, "src").filter(|u| u.starts_with("https://")),
                kind: kind_of(label, default),
                wear: None,
            })
        })
        .collect();
    if !from_images.is_empty() {
        return from_images;
    }
    // Older format without titles: names after the last "<br>".
    let images: Vec<String> = html
        .split("<img")
        .skip(1)
        .filter_map(|chunk| attr(&chunk[..chunk.find('>').unwrap_or(chunk.len())], "src"))
        .collect();
    let text = html.rsplit("<br>").next().unwrap_or("");
    let text = &text[..text.find('<').unwrap_or(text.len())];
    let Some((label, names)) = text.split_once(": ") else { return vec![] };
    names
        .split(", ")
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .enumerate()
        .map(|(i, name)| ItemSticker {
            name: name.to_string(),
            image: images.get(i).cloned().filter(|u| u.starts_with("https://")),
            kind: kind_of(label.trim(), default),
            wear: None,
        })
        .collect()
}

fn tag<'a>(d: &'a Desc, category: &str) -> Option<&'a Tag> {
    d.tags.iter().find(|t| t.category.as_deref() == Some(category))
}

fn color(c: Option<&str>) -> Option<String> {
    let c = c?.trim_start_matches('#');
    (c.len() == 6 && c.bytes().all(|b| b.is_ascii_hexdigit())).then(|| format!("#{}", c.to_ascii_lowercase()))
}

/// Strips quality prefixes and the exterior suffix to get the catalogue name.
pub fn base_name(market_hash_name: &str) -> String {
    let mut n = market_hash_name.replace("StatTrak™ ", "").replace("Souvenir ", "");
    if let Some(i) = n.rfind(" (") {
        if n.ends_with(')') && ["Factory New", "Minimal Wear", "Field-Tested", "Well-Worn", "Battle-Scarred"].iter().any(|w| n[i + 2..].starts_with(w)) {
            n.truncate(i);
        }
    }
    n
}

/// Maps one page of the inventory API into items. Items without a matching description are skipped.
pub fn map_page(page: &InvPage, steamid64: &str) -> Vec<SteamItem> {
    let descs: HashMap<(&str, &str), &Desc> = page.descriptions.iter().map(|d| ((d.classid.as_str(), d.instanceid.as_str()), d)).collect();
    let props: HashMap<&str, &Vec<Prop>> = page.asset_properties.iter().map(|p| (p.assetid.as_str(), &p.asset_properties)).collect();
    let mut out = Vec::with_capacity(page.assets.len());
    for a in &page.assets {
        let Some(d) = descs.get(&(a.classid.as_str(), a.instanceid.as_str())) else { continue };
        let market_hash_name = d.market_hash_name.clone().unwrap_or_default();
        let name = d.name.clone().unwrap_or_else(|| market_hash_name.clone());
        if name.is_empty() {
            continue;
        }
        let rarity_tag = tag(d, "Rarity");
        let quality_tag = tag(d, "Quality");
        let quality_internal = quality_tag.and_then(|t| t.internal_name.as_deref()).unwrap_or("");
        let my_props = props.get(a.assetid.as_str());

        // Asset properties (newer inventory API): pattern template, wear rating, certificate.
        let mut float = None;
        let mut seed = None;
        let mut by_id: HashMap<String, String> = HashMap::new();
        for p in my_props.map(|v| v.as_slice()).unwrap_or_default() {
            let id = match &p.propertyid {
                Some(Value::Number(n)) => n.to_string(),
                Some(Value::String(s)) => s.clone(),
                _ => continue,
            };
            let label = p.name.as_deref().unwrap_or("").to_ascii_lowercase();
            if let Some(s) = &p.string_value {
                by_id.insert(id.clone(), s.clone());
            }
            if label.contains("wear") || (label.is_empty() && id == "2") {
                float = num(&p.float_value).filter(|f| (0.0..=1.0).contains(f));
            } else if label.contains("pattern") || label.contains("seed") || (label.is_empty() && id == "1") {
                seed = num(&p.int_value).map(|v| v as u32);
            }
        }
        let mut float_source = float.map(|_| "steam".to_string());

        // Inspect link with placeholders filled in.
        let inspect_link = d.actions.iter().filter_map(|x| x.link.as_deref()).find(|l| l.contains("csgo_econ_action_preview")).map(|l| {
            let mut s = l.replace("%owner_steamid%", steamid64).replace("%assetid%", &a.assetid);
            for (id, v) in &by_id {
                s = s.replace(&format!("%propid:{id}%"), v);
            }
            s
        });
        let mut paint_index = None;
        let mut kills = None;
        let mut decoded_stickers: Vec<inspect::InspectSticker> = Vec::new();
        if let Some(decoded) = inspect_link.as_deref().and_then(inspect::decode) {
            decoded_stickers = decoded.stickers.clone();
            if float.is_none() {
                if let Some(w) = decoded.paint_wear {
                    float = Some(w as f64);
                    float_source = Some("inspect".into());
                }
            }
            seed = seed.or(decoded.paint_seed);
            paint_index = decoded.paint_index;
            kills = decoded.kill_eater_value;
        }

        let mut stickers: Vec<ItemSticker> = d
            .descriptions
            .iter()
            .filter_map(|l| l.value.as_deref())
            .filter(|v| v.contains("sticker_info") || v.contains("keychain_info"))
            .flat_map(parse_attachments)
            .collect();
        // Steam lists stickers in slot order; the certificate carries their scrape level.
        decoded_stickers.sort_by_key(|s| s.slot.unwrap_or(0));
        for (st, dec) in stickers.iter_mut().filter(|s| s.kind != "charm").zip(decoded_stickers.iter()) {
            st.wear = dec.wear.filter(|w| (0.0..=1.0).contains(w));
        }
        let name_tag = d
            .fraudwarnings
            .iter()
            .find_map(|w| w.strip_prefix("Name Tag: ''").and_then(|s| s.strip_suffix("''")).map(str::to_string));

        out.push(SteamItem {
            asset_id: a.assetid.clone(),
            class_id: a.classid.clone(),
            name: name.clone(),
            market_hash_name: market_hash_name.clone(),
            item_type: d.item_type.clone().unwrap_or_default(),
            type_tag: tag(d, "Type").and_then(|t| t.localized_tag_name.clone()),
            weapon: tag(d, "Weapon").and_then(|t| t.localized_tag_name.clone()),
            collection: tag(d, "ItemSet").and_then(|t| t.localized_tag_name.clone()),
            team: tag(d, "Team").and_then(|t| t.localized_tag_name.clone()),
            exterior: tag(d, "Exterior").and_then(|t| t.localized_tag_name.clone()),
            rarity: Rarity {
                name: rarity_tag.and_then(|t| t.localized_tag_name.clone()).unwrap_or_default(),
                color: color(rarity_tag.and_then(|t| t.color.as_deref()))
                    .or_else(|| color(d.name_color.as_deref()))
                    .unwrap_or_else(|| "#b0c3d9".into()),
            },
            quality: quality_tag.and_then(|t| t.localized_tag_name.clone()),
            stattrak: quality_internal == "strange" || market_hash_name.contains("StatTrak™"),
            souvenir: quality_internal == "tournament" || market_hash_name.starts_with("Souvenir "),
            image: d.icon_url.as_deref().filter(|u| !u.is_empty()).map(|u| format!("{IMAGE_BASE}{u}")),
            tradable: truthy(&d.tradable),
            marketable: truthy(&d.marketable),
            stickers,
            inspect_link,
            float,
            paint_seed: seed,
            paint_index,
            float_source,
            kills,
            name_tag,
            catalog: None,
        });
    }
    out
}

/// Attaches catalogue data (weapon id, float range, category) by name where it matches.
pub fn attach_catalog(conn: &Connection, items: &mut [SteamItem]) -> AppResult<()> {
    for it in items.iter_mut() {
        if it.market_hash_name.is_empty() {
            continue;
        }
        it.catalog = catalog::find_skin_by_name(conn, &base_name(&it.market_hash_name))?;
    }
    Ok(())
}

// ---------- Fetch with pagination and rate-limit handling ----------

pub enum PageResult {
    Page(Box<InvPage>),
    Private,
}

pub fn interpret_page(status: u16, body: &str) -> AppResult<PageResult> {
    match status {
        200 => {
            let t = body.trim();
            if t == "null" || t.is_empty() {
                return Ok(PageResult::Private);
            }
            let v: Value = serde_json::from_str(t)?;
            if v.get("success").map(|s| !truthy(&Some(s.clone()))).unwrap_or(false) {
                return Err(AppError::validation("Steam reported the inventory request as unsuccessful"));
            }
            Ok(PageResult::Page(Box::new(serde_json::from_value(v)?)))
        }
        401 | 403 => Ok(PageResult::Private),
        429 => Err(AppError::new("rate_limited", "Steam is limiting inventory requests. The app will wait 30 minutes before trying again.")),
        404 => Err(AppError::new("not_found", "Steam could not find this inventory")),
        500..=599 => Err(AppError::new("steam_unavailable", format!("Steam returned HTTP {status}. Try again later."))),
        _ => Err(AppError::new("http_status", format!("Steam answered HTTP {status}"))),
    }
}

pub async fn fetch_inventory(http: &Http, steamid64: &str) -> AppResult<(Vec<SteamItem>, u64)> {
    let mut items = Vec::new();
    let mut start: Option<String> = None;
    let mut total = 0;
    for _ in 0..MAX_PAGES {
        let mut url = format!("https://steamcommunity.com/inventory/{steamid64}/730/2?l=english&count=2000");
        if let Some(s) = &start {
            url.push_str(&format!("&start_assetid={s}"));
        }
        let (status, body) = http.get_raw(Provider::Steam, &url, None).await?;
        let page = match interpret_page(status, &body)? {
            PageResult::Private => {
                return Err(AppError::new("inventory_private", "This Steam inventory is private. Set Inventory to Public in your Steam privacy settings, then refresh."))
            }
            PageResult::Page(p) => p,
        };
        total = page.total_inventory_count.unwrap_or(total);
        items.extend(map_page(&page, steamid64));
        let more = truthy(&page.more_items);
        match (more, page.last_assetid.clone()) {
            (true, Some(last)) => start = Some(last),
            _ => break,
        }
    }
    Ok((items, total))
}

// ---------- Cache ----------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedInventory {
    pub steamid64: String,
    pub fetched_at: String,
    pub total_count: i64,
    pub items: Vec<SteamItem>,
}

pub fn store(conn: &mut Connection, steamid64: &str, items: &[SteamItem], total: u64) -> AppResult<CachedInventory> {
    let tx = conn.transaction()?;
    let ts = now();
    tx.execute(
        "INSERT INTO inventory_snapshots (steamid64, fetched_at, item_count, source) VALUES (?1, ?2, ?3, 'steam')",
        params![steamid64, ts, items.len() as i64],
    )?;
    let snap = tx.last_insert_rowid();
    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO inventory_items (snapshot_id, asset_id, steamid64, catalog_id, market_hash_name, wear, float_value,
               paint_seed, stattrak, tradable_after, inspect_link, stickers_json, item_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, NULL, ?10, ?11, ?12)",
        )?;
        for it in items {
            stmt.execute(params![
                snap,
                it.asset_id,
                steamid64,
                it.catalog.as_ref().map(|c| c.id.clone()),
                it.market_hash_name,
                it.exterior,
                it.float,
                it.paint_seed,
                it.stattrak,
                it.inspect_link,
                serde_json::to_string(&it.stickers)?,
                serde_json::to_string(it)?,
            ])?;
        }
    }
    // Keep the three most recent snapshots per account.
    tx.execute(
        "DELETE FROM inventory_snapshots WHERE steamid64 = ?1 AND id NOT IN
           (SELECT id FROM inventory_snapshots WHERE steamid64 = ?1 ORDER BY id DESC LIMIT 3)",
        [steamid64],
    )?;
    tx.commit()?;
    Ok(CachedInventory { steamid64: steamid64.into(), fetched_at: ts, total_count: total as i64, items: items.to_vec() })
}

pub fn latest(conn: &Connection, steamid64: &str) -> AppResult<Option<CachedInventory>> {
    let Some((id, fetched_at, count)) = conn
        .query_row(
            "SELECT id, fetched_at, item_count FROM inventory_snapshots WHERE steamid64 = ?1 ORDER BY id DESC LIMIT 1",
            [steamid64],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)),
        )
        .optional()?
    else {
        return Ok(None);
    };
    let mut stmt = conn.prepare("SELECT item_json FROM inventory_items WHERE snapshot_id = ?1 AND item_json IS NOT NULL ORDER BY rowid")?;
    let items = stmt
        .query_map([id], |r| r.get::<_, String>(0))?
        .filter_map(|r| r.ok())
        .filter_map(|j| serde_json::from_str::<SteamItem>(&j).ok())
        .collect();
    Ok(Some(CachedInventory { steamid64: steamid64.into(), fetched_at, total_count: count, items }))
}

/// Seconds until another refresh is allowed (min interval and 429 back-off). 0 = allowed now.
/// Why a refresh has to wait.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WaitReason {
    /// The last successful load was less than 5 minutes ago.
    RecentLoad,
    /// A failed attempt (for example a private inventory) was less than a minute ago.
    RecentAttempt,
    /// Steam answered 429; back off for 30 minutes.
    RateLimited,
}

impl WaitReason {
    pub fn to_error(self, secs: i64) -> AppError {
        let mins = (secs + 59) / 60;
        match self {
            WaitReason::RecentLoad => AppError::new("too_soon", format!("Your inventory was loaded recently. You can refresh again in {mins} min.")),
            WaitReason::RecentAttempt => AppError::new("too_soon", format!("Please wait {secs} s before trying again.")),
            WaitReason::RateLimited => AppError::new("rate_limited", format!("Steam is limiting inventory requests. Try again in {mins} min.")),
        }
    }
}

/// Seconds until another load is allowed, with the longest-running reason. None = allowed now.
pub fn wait_seconds(conn: &Connection, steamid64: &str) -> AppResult<Option<(i64, WaitReason)>> {
    let now_t = chrono::Utc::now();
    let secs_since = |iso: &str| chrono::DateTime::parse_from_rfc3339(iso).map(|t| now_t.signed_duration_since(t).num_seconds()).ok();
    let mut wait: Option<(i64, WaitReason)> = None;
    let mut consider = |secs: i64, reason| {
        if secs > 0 && wait.is_none_or(|(w, _)| secs > w) {
            wait = Some((secs, reason));
        }
    };
    if let Some(c) = latest(conn, steamid64)? {
        if let Some(s) = secs_since(&c.fetched_at) {
            consider(MIN_REFRESH_SECS - s, WaitReason::RecentLoad);
        }
    }
    if let Some(at) = settings::get(conn, ATTEMPT_KEY)? {
        if let Some(s) = secs_since(&at) {
            consider(MIN_ATTEMPT_SECS - s, WaitReason::RecentAttempt);
        }
    }
    if let Some(until) = settings::get(conn, BACKOFF_KEY)? {
        if let Some(s) = secs_since(&until) {
            consider(-s, WaitReason::RateLimited);
        }
    }
    Ok(wait)
}

/// Records that a request is about to go to Steam, so failed attempts are spaced too.
pub fn record_attempt(conn: &Connection) -> AppResult<()> {
    settings::set_raw(conn, ATTEMPT_KEY, &now())
}

pub fn start_backoff(conn: &Connection) -> AppResult<()> {
    let until = chrono::Utc::now() + chrono::Duration::seconds(BACKOFF_SECS);
    settings::set_raw(conn, BACKOFF_KEY, &until.to_rfc3339_opts(chrono::SecondsFormat::Secs, true))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    pub const FIXTURE: &str = include_str!("../tests/fixtures/inventory_page.json");
    const OWNER: &str = "76561190000000001";

    fn page() -> InvPage {
        match interpret_page(200, FIXTURE).unwrap() {
            PageResult::Page(p) => *p,
            PageResult::Private => panic!("fixture is not private"),
        }
    }

    #[test]
    fn maps_fixture_items() {
        let items = map_page(&page(), OWNER);
        assert_eq!(items.len(), 4, "one asset without description is skipped");
        let ak = items.iter().find(|i| i.market_hash_name.starts_with("StatTrak™ AK-47")).unwrap();
        assert!(ak.stattrak && !ak.souvenir);
        assert_eq!(ak.exterior.as_deref(), Some("Field-Tested"));
        assert_eq!(ak.rarity.name, "Classified");
        assert_eq!(ak.rarity.color, "#d32ce6");
        assert_eq!(ak.weapon.as_deref(), Some("AK-47"));
        assert_eq!(ak.collection.as_deref(), Some("The Phoenix Collection"));
        assert_eq!(ak.stickers.len(), 2);
        assert_eq!(ak.stickers[0].name, "Crown (Foil)");
        assert!(ak.stickers[1].image.as_deref().unwrap().starts_with("https://"));
        assert_eq!(ak.name_tag.as_deref(), Some("Red Dot"));
        assert_eq!(ak.float_source.as_deref(), Some("steam"));
        assert!((ak.float.unwrap() - 0.2134).abs() < 1e-9);
        assert_eq!(ak.paint_seed, Some(661));
        assert!(ak.image.as_deref().unwrap().starts_with(IMAGE_BASE));
        assert!(ak.inspect_link.as_deref().unwrap().contains(&format!("S{OWNER}A30000000001D")));

        // Wear decoded from the masked inspect link when asset properties are absent.
        let awp = items.iter().find(|i| i.market_hash_name.contains("AWP | Dragon Lore")).unwrap();
        assert_eq!(awp.float_source.as_deref(), Some("inspect"));
        assert!((awp.float.unwrap() - 0.204_828_55).abs() < 1e-6);
        assert_eq!(awp.paint_seed, Some(986));
        assert!(awp.souvenir);
        assert!(!awp.tradable);

        let case = items.iter().find(|i| i.type_tag.as_deref() == Some("Container")).unwrap();
        assert_eq!(case.float, None);
        assert_eq!(case.float_source, None);
        assert!(case.stickers.is_empty());
    }

    // Shape of Steam's sticker block as seen in a real inventory on 2026-12-18 (names contain commas).
    const REAL_STICKERS: &str = r#"<br><div id="sticker_info" class="sticker_info" style="border: 2px solid rgb(102, 102, 102); border-radius: 6px; width=100; margin:4px; padding:8px;"><center><img width=64 height=48 src="https://cdn.steamstatic.com/apps/730/icons/econ/stickers/sha2024/sig_sh1ro_glitter_champion.png" title="Sticker: sh1ro (Glitter, Champion) | Shanghai 2024"><img width=64 height=48 src="https://cdn.steamstatic.com/apps/730/icons/econ/stickers/sha2024/mouz.png" title="Sticker: MOUZ | Shanghai 2024"><br>Sticker: sh1ro (Glitter, Champion) | Shanghai 2024, MOUZ | Shanghai 2024</center></div>"#;

    #[test]
    fn parses_real_sticker_block_with_titles() {
        let s = parse_attachments(REAL_STICKERS);
        assert_eq!(s.len(), 2);
        assert_eq!(s[0].name, "sh1ro (Glitter, Champion) | Shanghai 2024");
        assert_eq!(s[1].name, "MOUZ | Shanghai 2024");
        assert_eq!(s[1].image.as_deref(), Some("https://cdn.steamstatic.com/apps/730/icons/econ/stickers/sha2024/mouz.png"));
        assert!(s.iter().all(|x| x.kind == "sticker"));
    }

    #[test]
    fn parses_charm_block() {
        let html = r#"<div id="keychain_info"><center><img src="https://cdn.steamstatic.com/c.png" title="Charm: Lil' Squirt"><br>Charm: Lil' Squirt</center></div>"#;
        let s = parse_attachments(html);
        assert_eq!((s[0].name.as_str(), s[0].kind.as_str()), ("Lil' Squirt", "charm"));
    }

    /// Synthetic inventory of `n` items in Steam's response shape (for size/performance tests).
    fn synthetic_page(n: usize) -> String {
        let assets: Vec<String> = (0..n).map(|i| format!(r#"{{"assetid":"{}","classid":"c{}","instanceid":"0","amount":"1"}}"#, 40000000000u64 + i as u64, i)).collect();
        let descs: Vec<String> = (0..n)
            .map(|i| {
                format!(
                    r#"{{"classid":"c{i}","instanceid":"0","icon_url":"icon{i}","name":"AK-47 | Test {i}","market_hash_name":"AK-47 | Test {i} (Field-Tested)","type":"Classified Rifle","tradable":1,"marketable":1,
                    "descriptions":[{{"type":"html","value":"<div id=\"sticker_info\"><center><img src=\"https://cdn.steamstatic.com/s{i}.png\" title=\"Sticker: Test {i}\"><br>Sticker: Test {i}</center></div>"}}],
                    "tags":[{{"category":"Type","localized_tag_name":"Rifle"}},{{"category":"Exterior","localized_tag_name":"Field-Tested"}},{{"category":"Rarity","localized_tag_name":"Classified","color":"d32ce6"}}]}}"#
                )
            })
            .collect();
        format!(r#"{{"assets":[{}],"descriptions":[{}],"total_inventory_count":{n},"success":1}}"#, assets.join(","), descs.join(","))
    }

    #[test]
    fn handles_a_1000_item_inventory_quickly() {
        let json = synthetic_page(1000);
        let start = std::time::Instant::now();
        let page = match interpret_page(200, &json).unwrap() {
            PageResult::Page(p) => p,
            _ => panic!(),
        };
        let items = map_page(&page, OWNER);
        let mapped = start.elapsed();
        let mut conn = open_in_memory().unwrap();
        store(&mut conn, OWNER, &items, 1000).unwrap();
        let back = latest(&conn, OWNER).unwrap().unwrap();
        let total = start.elapsed();
        assert_eq!(items.len(), 1000);
        assert_eq!(back.items.len(), 1000);
        assert_eq!(back.items[999].stickers[0].name, "Test 999");
        // Generous limits for unoptimised test builds; release builds are much faster.
        assert!(mapped.as_millis() < 1500, "mapping took {mapped:?}");
        assert!(total.as_millis() < 4000, "map + store + read took {total:?}");
        println!("1000 items: map {mapped:?}, map+store+read {total:?}");
    }

    #[test]
    fn interprets_statuses() {
        assert!(matches!(interpret_page(403, "").unwrap(), PageResult::Private));
        assert!(matches!(interpret_page(200, "null").unwrap(), PageResult::Private));
        assert_eq!(interpret_page(429, "").err().unwrap().code, "rate_limited");
        assert_eq!(interpret_page(502, "").err().unwrap().code, "steam_unavailable");
        assert_eq!(interpret_page(200, r#"{"success":0}"#).err().unwrap().code, "bad_response");
        assert!(interpret_page(200, "<html>").is_err());
        match interpret_page(200, r#"{"success":1,"total_inventory_count":0}"#).unwrap() {
            PageResult::Page(p) => assert!(map_page(&p, OWNER).is_empty()),
            _ => panic!(),
        }
    }

    #[test]
    fn base_names() {
        assert_eq!(base_name("StatTrak™ AK-47 | Redline (Field-Tested)"), "AK-47 | Redline");
        assert_eq!(base_name("★ StatTrak™ Karambit | Doppler (Factory New)"), "★ Karambit | Doppler");
        assert_eq!(base_name("Souvenir AWP | Dragon Lore (Factory New)"), "AWP | Dragon Lore");
        assert_eq!(base_name("Revolution Case"), "Revolution Case");
        assert_eq!(base_name("Sticker | Crown (Foil)"), "Sticker | Crown (Foil)");
    }

    #[test]
    fn parses_profile_xml() {
        let xml = "<profile><steamID64>76561190000000001</steamID64><steamID><![CDATA[Dots]]></steamID>\
                   <privacyState>public</privacyState><avatarFull><![CDATA[https://avatars.steamstatic.com/a_full.jpg]]></avatarFull></profile>";
        let p = parse_profile_xml(xml).unwrap();
        assert_eq!(p.persona, "Dots");
        assert_eq!(p.public, Some(true));
        assert_eq!(p.avatar_url.as_deref(), Some("https://avatars.steamstatic.com/a_full.jpg"));
        assert!(parse_profile_xml("<response><error>The specified profile could not be found.</error></response>").is_none());
    }

    #[test]
    fn cache_roundtrip_and_refresh_window() {
        let mut conn = open_in_memory().unwrap();
        assert!(latest(&conn, OWNER).unwrap().is_none());
        assert_eq!(wait_seconds(&conn, OWNER).unwrap(), None);
        record_attempt(&conn).unwrap();
        let (w, why) = wait_seconds(&conn, OWNER).unwrap().unwrap();
        assert!(w > MIN_ATTEMPT_SECS - 5 && why == WaitReason::RecentAttempt, "failed attempts are spaced");
        let items = map_page(&page(), OWNER);
        store(&mut conn, OWNER, &items, 5).unwrap();
        let c = latest(&conn, OWNER).unwrap().unwrap();
        assert_eq!(c.items, items);
        let (w, why) = wait_seconds(&conn, OWNER).unwrap().unwrap();
        assert!(w > MIN_REFRESH_SECS - 5 && why == WaitReason::RecentLoad);
        for _ in 0..4 {
            store(&mut conn, OWNER, &items, 5).unwrap();
        }
        let snaps: i64 = conn.query_row("SELECT COUNT(*) FROM inventory_snapshots", [], |r| r.get(0)).unwrap();
        assert_eq!(snaps, 3, "old snapshots are pruned");
        start_backoff(&conn).unwrap();
        let (w, why) = wait_seconds(&conn, OWNER).unwrap().unwrap();
        assert!(w > BACKOFF_SECS - 5 && why == WaitReason::RateLimited);
        assert_eq!(why.to_error(w).code, "rate_limited");
        assert_eq!(WaitReason::RecentLoad.to_error(61).message, "Your inventory was loaded recently. You can refresh again in 2 min.");
    }
}
