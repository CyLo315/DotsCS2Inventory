//! Tauri commands: the only surface the web view can call. Every one returns Result<T, AppError>.
use crate::catalog::{self, CatalogSkin, CatalogStatus, CatalogSticker};
use crate::error::{AppError, AppResult};
use crate::secrets::{self, SecretName};
use crate::settings;
use crate::store::{self, Account, Loadout, Pick, SlotPick, StickerCraft, WishlistItem};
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

/// Phase 3 keeps sign-in simulated; Phase 4 replaces this with Steam OpenID.
#[tauri::command]
pub fn account_sign_in_sample(state: State<'_, AppState>) -> Cmd<Account> {
    with_db(&state, |c| store::sign_in(c, "7656119SAMPLE0000", "Dots (sample)", None, true))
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
