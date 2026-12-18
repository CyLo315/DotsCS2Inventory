mod catalog;
mod commands;
mod db;
mod error;
mod http;
mod inspect;
mod palette;
mod prices;
mod secrets;
mod settings;
mod steam;
mod steam_auth;
mod store;

use error::{AppError, AppResult};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::Manager;

pub struct AppState {
    pub db: Mutex<rusqlite::Connection>,
    pub secrets: Arc<dyn secrets::SecretStore>,
    pub http: http::Http,
    pub data_dir: PathBuf,
    /// Serialises catalogue syncs so two never run at once.
    sync_lock: tokio::sync::Mutex<()>,
    /// One Steam sign-in at a time; `auth_cancel` aborts a waiting one.
    pub auth_lock: tokio::sync::Mutex<()>,
    pub auth_cancel: tokio::sync::Notify,
}

/// Downloads the catalogue when stale (or when forced) and stores it. Network work happens without the DB lock.
pub async fn sync_catalog(state: &AppState, force: bool) -> AppResult<catalog::CatalogStatus> {
    let _guard = state.sync_lock.lock().await;
    let status = {
        let conn = state.db.lock().map_err(|_| AppError::new("database", "Database lock poisoned"))?;
        catalog::status(&conn)?
    };
    if !force && !status.stale {
        return Ok(status);
    }
    let downloaded = catalog::download(&state.http).await?;
    let mut conn = state.db.lock().map_err(|_| AppError::new("database", "Database lock poisoned"))?;
    catalog::store_all(&mut conn, &downloaded)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let conn = db::open(&data_dir.join("dots.db"))?;
            app.manage(AppState {
                db: Mutex::new(conn),
                secrets: Arc::new(secrets::KeyringStore),
                http: http::Http::new()?,
                data_dir,
                sync_lock: tokio::sync::Mutex::new(()),
                auth_lock: tokio::sync::Mutex::new(()),
                auth_cancel: tokio::sync::Notify::new(),
            });
            // Weekly catalogue refresh in the background; failures keep the previous copy.
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let state = handle.state::<AppState>();
                if let Err(e) = sync_catalog(&state, false).await {
                    eprintln!("catalog sync failed: {e}");
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::session_get,
            commands::auth_steam_start,
            commands::auth_steam_cancel,
            commands::inventory_get,
            commands::inventory_refresh,
            commands::account_sign_out,
            commands::discord_set,
            commands::settings_get,
            commands::settings_set,
            commands::secret_status,
            commands::secret_set,
            commands::secret_clear,
            commands::catalog_status,
            commands::catalog_sync,
            commands::catalog_skins,
            commands::catalog_stickers,
            commands::loadout_get,
            commands::loadout_set_slot,
            commands::loadout_replace,
            commands::loadout_set_budget,
            commands::loadout_list,
            commands::loadout_create,
            commands::loadout_rename,
            commands::loadout_duplicate,
            commands::loadout_delete,
            commands::loadout_set_slot_budget,
            commands::wishlist_list,
            commands::wishlist_add,
            commands::wishlist_update,
            commands::wishlist_remove,
            commands::craft_list,
            commands::craft_save,
            commands::craft_delete,
            commands::prices_cached,
            commands::price_steam,
            commands::price_csfloat,
            commands::csfloat_listings,
            commands::csfloat_sales,
            commands::palettes_get,
            commands::palettes_analyse,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
