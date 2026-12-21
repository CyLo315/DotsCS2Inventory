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
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

/// Shows and focuses the main window (from the tray).
fn show_main(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// Closing the window keeps the app running in the tray (so wishlist checks continue),
/// unless the user turned this off in Settings.
fn close_to_tray(app: &tauri::AppHandle) -> bool {
    let state = app.state::<AppState>();
    let on = state.db.lock().ok().and_then(|c| settings::get(&c, "close_to_tray").ok().flatten());
    on.as_deref() != Some("0")
}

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
    /// Skinport's full price list (currency, fetched at, entries by name); reused for 10 minutes.
    pub skinport: tokio::sync::Mutex<Option<(String, std::time::Instant, std::collections::HashMap<String, prices::PriceEntry>)>>,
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
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" && close_to_tray(window.app_handle()) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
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
                skinport: tokio::sync::Mutex::new(None),
            });
            // Tray icon: left click opens the window; the menu also has Quit.
            let open = MenuItem::with_id(app, "open", "Open DotsSkinSync", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("DotsSkinSync")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "open" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            // Weekly catalogue refresh in the background; failures keep the previous copy.
            let handle = app.handle().clone();
            // A failed download is retried after 1 and 5 minutes (e.g. no network right at start-up).
            tauri::async_runtime::spawn(async move {
                let state = handle.state::<AppState>();
                for wait in [0u64, 60, 300] {
                    tokio::time::sleep(std::time::Duration::from_secs(wait)).await;
                    match sync_catalog(&state, false).await {
                        Ok(_) => break,
                        Err(e) => eprintln!("catalog sync failed: {e}"),
                    }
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
            commands::combo_list,
            commands::combo_save,
            commands::combo_delete,
            commands::prices_skinport,
            commands::prices_cached,
            commands::price_steam,
            commands::price_csfloat,
            commands::csfloat_listings,
            commands::csfloat_sales,
            commands::palettes_get,
            commands::palettes_analyse,
            commands::wishlist_set_requirements,
            commands::wishlist_mark_alerted,
            commands::price_history,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
