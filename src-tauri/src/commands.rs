//! Tauri commands: the only surface the web view can call. Every one returns Result<T, AppError>.
use crate::catalog::{self, CatalogSkin, CatalogStatus, CatalogSticker};
use crate::error::{AppError, AppResult};
use crate::secrets::{self, SecretName};
use crate::settings;
use crate::store::{self, Account, Combo, Loadout, LoadoutSummary, Pick, SlotPick, StickerCraft, WishlistItem};
use crate::http::Provider;
use crate::{palette, prices, steam, steam_auth};
use crate::AppState;
use serde::Serialize;
use tauri::State;

type Cmd<T> = Result<T, AppError>;

fn with_db<T>(state: &AppState, f: impl FnOnce(&mut rusqlite::Connection) -> AppResult<T>) -> AppResult<T> {
    let mut conn = state.db.lock().map_err(|_| AppError::new("database", "Database lock poisoned"))?;
    f(&mut conn)
}

// ---------- App and session ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: &'static str,
    schema_version: i64,
    data_dir: String,
    catalog: CatalogStatus,
}

#[tauri::command]
pub fn app_info(state: State<'_, AppState>) -> Cmd<AppInfo> {
    with_db(&state, |c| {
        Ok(AppInfo {
            version: env!("CARGO_PKG_VERSION"),
            schema_version: crate::db::schema_version(c)?,
            data_dir: state.data_dir.display().to_string(),
            catalog: catalog::status(c)?,
        })
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    account: Option<Account>,
    discord: String,
    currency: String,
}

#[tauri::command]
pub fn session_get(state: State<'_, AppState>) -> Cmd<Session> {
    with_db(&state, |c| Ok(Session { account: store::current_account(c)?, discord: store::discord_status(c)?, currency: settings::currency(c)? }))
}

/// Steam OpenID sign-in in the default browser. Resolves when Steam redirects back and the
/// assertion is verified, or fails on timeout (5 minutes) or `auth_steam_cancel`.
#[tauri::command]
pub async fn auth_steam_start(app: tauri::AppHandle, state: State<'_, AppState>) -> Cmd<Account> {
    use tauri_plugin_opener::OpenerExt;
    let Ok(_busy) = state.auth_lock.try_lock() else {
        return Err(AppError::new("auth_busy", "A Steam sign-in is already waiting in your browser"));
    };
    let prepared = steam_auth::prepare().await?;
    app.opener().open_url(&prepared.url, None::<&str>).map_err(|e| AppError::new("browser", format!("Could not open your browser: {e}")))?;
    let steamid64 = tokio::select! {
        r = tokio::time::timeout(steam_auth::TIMEOUT, steam_auth::complete(&state.http, prepared)) => match r {
            Ok(res) => res?,
            Err(_) => return Err(AppError::new("auth_timeout", "Sign-in timed out. Please try again.")),
        },
        _ = state.auth_cancel.notified() => return Err(AppError::new("auth_cancelled", "Sign-in was cancelled")),
    };
    let key = state.secrets.get(SecretName::SteamWebApiKey).ok().flatten();
    let profile = steam::fetch_profile(&state.http, &steamid64, key.as_deref()).await.ok();
    with_db(&state, |c| {
        let persona = profile.as_ref().map(|p| p.persona.as_str()).unwrap_or(&steamid64);
        store::sign_in(c, &steamid64, persona, profile.as_ref().and_then(|p| p.avatar_url.as_deref()), false)
    })
}

#[tauri::command]
pub fn auth_steam_cancel(state: State<'_, AppState>) -> Cmd<()> {
    state.auth_cancel.notify_waiters();
    Ok(())
}

// ---------- Inventory ----------

fn signed_in(c: &rusqlite::Connection) -> AppResult<String> {
    store::current_account(c)?.map(|a| a.steamid64).ok_or_else(|| AppError::new("not_signed_in", "Sign in with Steam first"))
}

/// The cached inventory for the signed-in account, or null if it was never loaded.
#[tauri::command]
pub fn inventory_get(state: State<'_, AppState>) -> Cmd<Option<steam::CachedInventory>> {
    with_db(&state, |c| {
        let id = signed_in(c)?;
        let Some(mut inv) = steam::latest(c, &id)? else { return Ok(None) };
        steam::attach_catalog(c, &mut inv.items)?;
        Ok(Some(inv))
    })
}

/// Loads the inventory from Steam (at most once every 5 minutes; 30 minutes after a 429).
#[tauri::command]
pub async fn inventory_refresh(state: State<'_, AppState>) -> Cmd<steam::CachedInventory> {
    let id = with_db(&state, |c| {
        let id = signed_in(c)?;
        if let Some((secs, why)) = steam::wait_seconds(c, &id)? {
            return Err(why.to_error(secs));
        }
        steam::record_attempt(c)?;
        Ok(id)
    })?;
    let fetched = steam::fetch_inventory(&state.http, &id).await;
    with_db(&state, |c| {
        let (mut items, total) = match fetched {
            Ok(v) => v,
            Err(e) => {
                if e.code == "rate_limited" {
                    steam::start_backoff(c)?;
                }
                return Err(e);
            }
        };
        steam::attach_catalog(c, &mut items)?;
        steam::store(c, &id, &items, total)
    })
}

#[tauri::command]
pub fn account_sign_out(state: State<'_, AppState>) -> Cmd<()> {
    with_db(&state, |c| {
        store::sign_out(c)?;
        store::set_discord_status(c, "pending")
    })
}

#[tauri::command]
pub fn discord_set(state: State<'_, AppState>, status: String) -> Cmd<()> {
    with_db(&state, |c| store::set_discord_status(c, &status))
}

/// Reads a whitelisted setting (null if unset).
#[tauri::command]
pub fn settings_get(state: State<'_, AppState>, key: String) -> Cmd<Option<String>> {
    if !settings::READABLE.contains(&key.as_str()) {
        return Err(AppError::invalid(format!("Setting '{key}' cannot be read from the app")));
    }
    with_db(&state, |c| settings::get(c, &key))
}

#[tauri::command]
pub fn settings_set(state: State<'_, AppState>, key: String, value: String) -> Cmd<()> {
    with_db(&state, |c| settings::set(c, &key, &value))
}

// ---------- Secrets (never returned to the web view) ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecretStatus {
    csfloat_api_key: bool,
    steam_web_api_key: bool,
}

#[tauri::command]
pub fn secret_status(state: State<'_, AppState>) -> Cmd<SecretStatus> {
    let s = state.secrets.as_ref();
    Ok(SecretStatus { csfloat_api_key: s.is_set(SecretName::CsfloatApiKey)?, steam_web_api_key: s.is_set(SecretName::SteamWebApiKey)? })
}

#[tauri::command]
pub fn secret_set(state: State<'_, AppState>, name: String, value: String) -> Cmd<bool> {
    secrets::save(state.secrets.as_ref(), &name, &value)
}

#[tauri::command]
pub fn secret_clear(state: State<'_, AppState>, name: String) -> Cmd<()> {
    secrets::clear(state.secrets.as_ref(), &name)
}

// ---------- Catalogue ----------

#[tauri::command]
pub fn catalog_status(state: State<'_, AppState>) -> Cmd<CatalogStatus> {
    with_db(&state, |c| catalog::status(c))
}

#[tauri::command]
pub async fn catalog_sync(state: State<'_, AppState>, force: bool) -> Cmd<CatalogStatus> {
    crate::sync_catalog(&state, force).await
}

#[tauri::command]
pub fn catalog_skins(
    state: State<'_, AppState>,
    query: Option<String>,
    weapon_ids: Option<Vec<String>>,
    category: Option<String>,
    limit: Option<u32>,
) -> Cmd<Vec<CatalogSkin>> {
    with_db(&state, |c| catalog::list_skins(c, &query, &weapon_ids, &category, limit.unwrap_or(5000)))
}

#[tauri::command]
pub fn catalog_stickers(state: State<'_, AppState>, query: Option<String>, limit: Option<u32>) -> Cmd<Vec<CatalogSticker>> {
    with_db(&state, |c| catalog::list_stickers(c, &query, limit.unwrap_or(500)))
}

// ---------- Loadouts ----------

fn loadout_id(c: &rusqlite::Connection, id: Option<i64>) -> AppResult<i64> {
    match id {
        Some(id) => Ok(id),
        None => store::first_loadout_id(c),
    }
}

#[tauri::command]
pub fn loadout_get(state: State<'_, AppState>, loadout_id: Option<i64>) -> Cmd<Loadout> {
    with_db(&state, |c| {
        let id = self::loadout_id(c, loadout_id)?;
        store::get_loadout(c, id)
    })
}

#[tauri::command]
pub fn loadout_set_slot(state: State<'_, AppState>, loadout_id: Option<i64>, slot_id: String, pick: Option<Pick>) -> Cmd<Loadout> {
    with_db(&state, |c| {
        let id = self::loadout_id(c, loadout_id)?;
        store::set_slot(c, id, &slot_id, pick.as_ref())
    })
}

#[tauri::command]
pub fn loadout_replace(state: State<'_, AppState>, loadout_id: Option<i64>, slots: Vec<SlotPick>) -> Cmd<Loadout> {
    with_db(&state, |c| {
        let id = self::loadout_id(c, loadout_id)?;
        store::replace_slots(c, id, &slots)
    })
}

#[tauri::command]
pub fn loadout_set_budget(state: State<'_, AppState>, loadout_id: Option<i64>, budget_cents: i64) -> Cmd<()> {
    with_db(&state, |c| {
        let id = self::loadout_id(c, loadout_id)?;
        store::set_budget(c, id, budget_cents)
    })
}

#[tauri::command]
pub fn loadout_list(state: State<'_, AppState>) -> Cmd<Vec<LoadoutSummary>> {
    with_db(&state, |c| store::list_loadouts(c))
}

#[tauri::command]
pub fn loadout_create(state: State<'_, AppState>, name: String) -> Cmd<Loadout> {
    with_db(&state, |c| {
        let id = store::create_loadout(c, &name)?;
        store::get_loadout(c, id)
    })
}

#[tauri::command]
pub fn loadout_rename(state: State<'_, AppState>, loadout_id: i64, name: String) -> Cmd<()> {
    with_db(&state, |c| store::rename_loadout(c, loadout_id, &name))
}

#[tauri::command]
pub fn loadout_duplicate(state: State<'_, AppState>, loadout_id: i64, name: String) -> Cmd<Loadout> {
    with_db(&state, |c| {
        let id = store::duplicate_loadout(c, loadout_id, &name)?;
        store::get_loadout(c, id)
    })
}

#[tauri::command]
pub fn loadout_delete(state: State<'_, AppState>, loadout_id: i64) -> Cmd<()> {
    with_db(&state, |c| store::delete_loadout(c, loadout_id))
}

#[tauri::command]
pub fn loadout_set_slot_budget(state: State<'_, AppState>, loadout_id: i64, slot_id: String, budget_cents: Option<i64>) -> Cmd<Loadout> {
    with_db(&state, |c| {
        store::set_slot_budget(c, loadout_id, &slot_id, budget_cents)?;
        store::get_loadout(c, loadout_id)
    })
}

// ---------- Wishlist ----------

#[tauri::command]
pub fn wishlist_list(state: State<'_, AppState>) -> Cmd<Vec<WishlistItem>> {
    with_db(&state, |c| store::wishlist_list(c))
}

#[tauri::command]
pub fn wishlist_add(state: State<'_, AppState>, item: WishlistItem) -> Cmd<bool> {
    with_db(&state, |c| store::wishlist_add(c, &item))
}

#[tauri::command]
pub fn wishlist_update(state: State<'_, AppState>, id: i64, target_cents: i64, alert: bool) -> Cmd<()> {
    with_db(&state, |c| store::wishlist_update(c, id, target_cents, alert))
}

#[tauri::command]
pub fn wishlist_remove(state: State<'_, AppState>, id: i64) -> Cmd<()> {
    with_db(&state, |c| store::wishlist_remove(c, id))
}

// ---------- Sticker crafts ----------

#[tauri::command]
pub fn craft_list(state: State<'_, AppState>) -> Cmd<Vec<StickerCraft>> {
    with_db(&state, |c| store::craft_list(c))
}

#[tauri::command]
pub fn craft_save(state: State<'_, AppState>, craft: StickerCraft) -> Cmd<i64> {
    with_db(&state, |c| store::craft_save(c, &craft))
}

#[tauri::command]
pub fn craft_delete(state: State<'_, AppState>, id: i64) -> Cmd<()> {
    with_db(&state, |c| store::craft_delete(c, id))
}

#[tauri::command]
pub fn combo_list(state: State<'_, AppState>) -> Cmd<Vec<Combo>> {
    with_db(&state, |c| store::combo_list(c))
}

#[tauri::command]
pub fn combo_save(state: State<'_, AppState>, combo: Combo) -> Cmd<i64> {
    with_db(&state, |c| store::combo_save(c, &combo))
}

#[tauri::command]
pub fn combo_delete(state: State<'_, AppState>, id: i64) -> Cmd<()> {
    with_db(&state, |c| store::combo_delete(c, id))
}

// ---------- Prices ----------

fn steam_currency(c: &rusqlite::Connection) -> AppResult<String> {
    settings::currency(c)
}

fn csfloat_key(state: &AppState) -> AppResult<String> {
    state
        .secrets
        .get(SecretName::CsfloatApiKey)?
        .ok_or_else(|| AppError::new("csfloat_key_missing", "Add your CSFloat API key in Settings to see CSFloat prices and listings."))
}

/// Latest stored prices for the names (Steam in the chosen currency, CSFloat in USD), any age.
#[tauri::command]
pub fn prices_cached(state: State<'_, AppState>, names: Vec<String>) -> Cmd<Vec<prices::PriceEntry>> {
    if names.len() > 5000 {
        return Err(AppError::invalid("Too many items"));
    }
    with_db(&state, |c| prices::latest(c, &names, &steam_currency(c)?))
}

/// Steam lowest listing, median sale and 24 h volume. Reuses prices younger than 6 hours unless `force`.
#[tauri::command]
pub async fn price_steam(state: State<'_, AppState>, name: String, force: bool) -> Cmd<Vec<prices::PriceEntry>> {
    let (currency, cached) = with_db(&state, |c| {
        let cur = steam_currency(c)?;
        let cached = prices::latest(c, std::slice::from_ref(&name), &cur)?;
        Ok((cur, cached))
    })?;
    if !force && prices::is_fresh(&cached, &name, "steam") {
        return Ok(cached.into_iter().filter(|e| e.source == "steam").collect());
    }
    with_db(&state, |c| prices::check_steam_backoff(c))?;
    let fetched = prices::fetch_steam(&state.http, &name, &currency).await;
    with_db(&state, |c| match fetched {
        Ok(entries) => {
            for e in &entries {
                prices::store(c, e)?;
            }
            Ok(entries)
        }
        Err(e) => {
            if e.code == "rate_limited" {
                prices::note_rate_limit(c, "steam")?;
            }
            Err(e)
        }
    })
}

/// Skinport lowest listings for many names from one request covering every CS2 item. The list is kept for
/// 10 minutes, so a whole inventory gets prices in about two seconds instead of one Steam request every 3 s.
#[tauri::command]
pub async fn prices_skinport(state: State<'_, AppState>, names: Vec<String>) -> Cmd<Vec<prices::PriceEntry>> {
    let currency = with_db(&state, |c| steam_currency(c))?;
    let mut cache = state.skinport.lock().await;
    let fresh = cache.as_ref().is_some_and(|(cur, at, _)| *cur == currency && at.elapsed() < std::time::Duration::from_secs(600));
    let mut fetched_now = false;
    if !fresh {
        with_db(&state, |c| prices::check_skinport_backoff(c))?;
        let (status, body) = state.http.get_raw(Provider::Skinport, &prices::skinport_url(&currency), None).await?;
        match status {
            200 => {}
            429 => {
                with_db(&state, |c| prices::note_rate_limit(c, "skinport"))?;
                return Err(AppError::new("rate_limited", "Skinport is limiting requests. Try again in 10 min."));
            }
            s => return Err(AppError::new("http_status", format!("Skinport answered HTTP {s}"))),
        }
        let map = prices::parse_skinport(&body, &crate::db::now())?;
        *cache = Some((currency, std::time::Instant::now(), map));
        fetched_now = true;
    }
    let map = &cache.as_ref().expect("filled above").2;
    let found: Vec<prices::PriceEntry> = names.iter().filter_map(|n| map.get(n).cloned()).collect();
    // Store a snapshot only when the list was just fetched, so repeated calls do not duplicate history.
    if fetched_now {
        with_db(&state, |c| found.iter().try_for_each(|e| prices::store(c, e)))?;
    }
    Ok(found)
}

/// CSFloat lowest buy-now listing for one exact name (USD). Reuses prices younger than 6 hours unless `force`.
#[tauri::command]
pub async fn price_csfloat(state: State<'_, AppState>, name: String, force: bool) -> Cmd<prices::PriceEntry> {
    let key = csfloat_key(&state)?;
    let cached = with_db(&state, |c| prices::latest(c, std::slice::from_ref(&name), "USD"))?;
    if !force && prices::is_fresh(&cached, &name, "csfloat") {
        if let Some(e) = cached.into_iter().find(|e| e.source == "csfloat") {
            return Ok(e);
        }
    }
    with_db(&state, |c| prices::check_csfloat_backoff(c))?;
    let url = prices::listings_url(&prices::CsfQuery { market_hash_name: Some(name.clone()), limit: Some(5), ..Default::default() })?;
    let page = prices::csfloat_get(&state.http, &url, &key).await;
    with_db(&state, |c| {
        let page = page.inspect_err(|e| {
            if e.code == "rate_limited" {
                let _ = prices::note_rate_limit(c, "csfloat");
            }
        })?;
        let entry = prices::lowest_entry(&name, &page).ok_or_else(|| AppError::not_found(format!("No CSFloat listings for \"{name}\" right now")))?;
        prices::store(c, &entry)?;
        Ok(entry)
    })
}

/// CSFloat buy-now listings with filters and paging (newest data, not cached).
#[tauri::command]
pub async fn csfloat_listings(state: State<'_, AppState>, query: prices::CsfQuery) -> Cmd<prices::CsfPage> {
    let key = csfloat_key(&state)?;
    with_db(&state, |c| prices::check_csfloat_backoff(c))?;
    let url = prices::listings_url(&query)?;
    let page = prices::csfloat_get(&state.http, &url, &key).await;
    if let Err(e) = &page {
        if e.code == "rate_limited" {
            with_db(&state, |c| prices::note_rate_limit(c, "csfloat"))?;
        }
    }
    page
}

/// Recent CSFloat sales for one exact name.
#[tauri::command]
pub async fn csfloat_sales(state: State<'_, AppState>, name: String) -> Cmd<prices::CsfPage> {
    let key = csfloat_key(&state)?;
    with_db(&state, |c| prices::check_csfloat_backoff(c))?;
    let page = prices::csfloat_get(&state.http, &prices::sales_url(&name), &key).await;
    if let Err(e) = &page {
        if e.code == "rate_limited" {
            with_db(&state, |c| prices::note_rate_limit(c, "csfloat"))?;
        }
    }
    page
}

// ---------- Colour palettes (matching engine) ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaletteBatch {
    palettes: std::collections::HashMap<String, Vec<palette::PaletteColor>>,
    failed: Vec<(String, String)>,
    analysed_total: i64,
}

/// Cached palettes for the given catalogue ids (no network).
#[tauri::command]
pub fn palettes_get(state: State<'_, AppState>, ids: Vec<String>) -> Cmd<PaletteBatch> {
    if ids.len() > 5000 {
        return Err(AppError::invalid("Too many skins"));
    }
    with_db(&state, |c| Ok(PaletteBatch { palettes: palette::get_many(c, &ids)?, failed: vec![], analysed_total: palette::count(c)? }))
}

/// Analyses up to 40 skins that have no palette yet (downloads small images from Steam's CDN, one at a time).
#[tauri::command]
pub async fn palettes_analyse(state: State<'_, AppState>, ids: Vec<String>) -> Cmd<PaletteBatch> {
    if ids.len() > 40 {
        return Err(AppError::invalid("At most 40 skins per batch"));
    }
    let todo: Vec<(String, Option<String>)> = with_db(&state, |c| {
        let have = palette::get_many(c, &ids)?;
        ids.iter().filter(|id| !have.contains_key(*id)).map(|id| Ok((id.clone(), catalog::image_for(c, id)?))).collect()
    })?;
    let mut palettes = std::collections::HashMap::new();
    let mut failed = Vec::new();
    for (id, image) in todo {
        let result = match image {
            Some(url) => palette::analyse(&state.http, &url).await,
            None => Err(AppError::not_found("Skin not in the catalogue")),
        };
        match result {
            Ok(colors) => {
                with_db(&state, |c| palette::store(c, &id, &colors))?;
                palettes.insert(id, colors);
            }
            Err(e) => failed.push((id, e.message)),
        }
    }
    let analysed_total = with_db(&state, |c| palette::count(c))?;
    Ok(PaletteBatch { palettes, failed, analysed_total })
}

// ---------- Wishlist alerts and price history ----------

#[tauri::command]
pub fn wishlist_set_requirements(state: State<'_, AppState>, id: i64, float_min: Option<f64>, float_max: Option<f64>, paint_seed: Option<i64>) -> Cmd<()> {
    with_db(&state, |c| store::wishlist_set_requirements(c, id, float_min, float_max, paint_seed))
}

#[tauri::command]
pub fn wishlist_mark_alerted(state: State<'_, AppState>, id: i64, price_cents: i64) -> Cmd<()> {
    with_db(&state, |c| store::wishlist_mark_alerted(c, id, price_cents))
}

/// All stored price snapshots for one item, oldest first (the app's own history).
#[tauri::command]
pub fn price_history(state: State<'_, AppState>, name: String) -> Cmd<Vec<prices::PriceEntry>> {
    with_db(&state, |c| prices::history(c, &name))
}
