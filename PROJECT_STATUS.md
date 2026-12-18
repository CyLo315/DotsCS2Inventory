# Project status

**Current phase:** 3 – Desktop application foundation (complete)
**Last updated:** 2026-12-18
**Plan:** https://claude.ai/artifact/MdG7kQgTLXNAfpHtesW62t

## Done

### Phase 3 – Foundation
- **SQLite** (rusqlite, bundled) at `%APPDATA%\com.dots.cs2inventory\dots.db`, WAL mode, foreign keys on. Versioned migrations in `src-tauri/migrations` with a `schema_migrations` table; each migration runs in a transaction.
- **Tables:** accounts, settings, item_catalog, inventory_snapshots, inventory_items, prices, loadouts, loadout_slots, wishlists, wishlist_items, sticker_crafts, discord_prompt_state.
- **Secrets:** CSFloat API key (and optional Steam Web API key) stored in Windows Credential Manager via the `keyring` crate, service `com.dots.cs2inventory`. Commands return only set / not set; the raw key never reaches the web view. Settings screen saves, replaces and removes the CSFloat key.
- **Command layer:** 24 typed Tauri commands, all returning `Result<T, AppError>` where `AppError = { code, message }` (codes such as `invalid_input`, `not_found`, `database`, `network`, `timeout`, `rate_limited`, `http_status`, `bad_response`, `credential_store`).
- **HTTP client:** one shared `reqwest` client (rustls), 10 s connect / 60 s total timeout, 64 MB body cap, per-provider rate limiter (Steam 3 s, CSFloat 1.5 s, catalogue 0.25 s), 429 mapped to `rate_limited`, responses parsed into serde structs.
- **Security:** CSP set (self only; images from Steam CDN and raw.githubusercontent.com; IPC only). Capabilities reduced to core app/event/window/webview defaults plus `opener:allow-open-url` for discord.gg, csfloat.com and steamcommunity.com only.
- **Item catalogue sync:** Rust downloads CSGO-API skins, stickers and collections, validates each entry (ids, names, https image URLs, float range 0–1, hex colours), refuses obviously incomplete downloads (< 500 skins or stickers) and replaces the stored copy in one transaction. Runs in the background at startup when older than 7 days; "Update now" in Settings forces it. Live result on this PC: 2,246 skins, 11,927 stickers, 110 collections.
- **Persistence through the service layer:** sign-in state (still simulated), Discord prompt state, currency, loadouts (slots, budget), wishlist (target, alert), sticker crafts. The Loadout Studio picker and Skin Workshop now use the full synced catalogue.
- **Discord prompt:** onboarding Join / Maybe later; after "Maybe later" a Dashboard banner stays until Join or Dismiss.
- **Tests:** 21 Rust unit tests (migrations, settings, accounts, Discord state, loadout CRUD, wishlist, crafts, prices/snapshots, keyring wrapper with an in-memory store, catalogue parsing/validation/storage, rate limiter). 12 Vitest tests for the service layer (browser fallback and Tauri command mapping with a mocked `invoke`).
- **Installer:** `DotsCS2Inventory_0.1.0_x64-setup.exe` (NSIS, 3.16 MiB), installed per-user to `%LOCALAPPDATA%\DotsCS2Inventory`. Verified on this PC: installs silently, starts, completes onboarding, saves a loadout slot (AWP → Dragon Lore), keeps it and the sign-in after closing and restarting the app and after an in-place upgrade; Credential Manager save / status / remove round-trip works in the installed app.

### Phase 2 – Design and prototype
- Clickable UI for onboarding and all sections, design system, sample data with SAMPLE DATA badges. See `docs/screenshots/0*.png`.

## Not done yet

- Real Steam sign-in (OpenID), profile and inventory (Phase 4). Sign-in is still simulated and marked "Simulated sign-in".
- Real Steam Market and CSFloat prices (Phase 6). Inventory, listings, floats and prices are sample data; screens keep their SAMPLE DATA badge.
- The `prices`, `inventory_snapshots` and `inventory_items` tables and their repository functions exist and are tested but are not used by screens yet.
- Only one loadout and one wishlist in the UI; the schema supports several.
- App commands are not yet restricted per window with an app permission manifest (all registered commands are callable from the main window).

## Known issues

- On the very first launch the catalogue downloads in the background (about 25 MB); until it finishes, the Loadout picker and Workshop show the bundled sample subset. Settings shows "Downloading…" meanwhile.
- Windows SmartScreen will warn on install because the installer is unsigned.
- Very long project paths (~250 characters) make the MSVC linker fail with LNK1104; keep the repo in a short path.
- Sticker positions in the Skin Workshop are approximate.

## Decisions

- `rusqlite` with the bundled SQLite (no system dependency) over `sqlx`; synchronous DB access behind a mutex, network work done without holding the lock.
- `reqwest` 0.12 with `rustls-tls` (ring) instead of 0.13, whose default rustls backend (aws-lc-rs) can need extra native build tools on Windows.
- `keyring` 3 with `windows-native` (stable, well-known API) instead of the redesigned 4.x.
- Wishlist rows store the skin JSON the UI showed, so the list still renders if the catalogue is replaced.
- The service layer keeps a browser/localStorage fallback so `npm run dev` and tests work without Tauri.
- Sign-out also resets the Discord prompt so a new account sees onboarding again.

## Next actions

1. Owner checks the installed app (Start menu: DotsCS2Inventory).
2. Phase 4 – Steam sign-in (OpenID via loopback), profile, public inventory with caching, private-inventory message, inspect-link decoding.
