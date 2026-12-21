# Project status – DotsSkinSync

**Current phase:** 11 – Version 1.2.0, DotsSkinSync (complete, not yet published as a GitHub release). CSFloat live check still pending the owner's API key.
**Last updated:** 2026-12-20
**Plan:** https://claude.ai/artifact/MdG7kQgTLXNAfpHtesW62t

## Done

### Phase 11 – Version 1.2.0: DotsSkinSync
- **Rename:** product, window, exe (`DotsSkinSync.exe`), installers (`DotsSkinSync_1.2.0_x64-setup.exe`), Start menu, tray, notifications, docs. The Tauri identifier stays `com.dots.cs2inventory`, so `%APPDATA%\com.dots.cs2inventory` and the Credential Manager entries are reused as they are. An NSIS post-install hook silently uninstalls DotsCS2Inventory 1.x (data kept). Tested on the owner's PC: one app left, sign-in, loadout and settings carried over.
- **Logo:** the owner's SKIN SYNC image (256 px, upscaled to 1024 for the large sizes) for exe, taskbar, tray, installer and the sidebar/onboarding/About logo.
- **Combo Finder → Guns that go with this combo:** the Match Finder ranking moved into the Combo Finder for the selected knife + gloves: 16 guns × top 3, Match/Contrast, colour filter, budget per gun, score + reason, Owned / Not owned, Skinport/Steam price, T/CT loadout and wishlist buttons. Uses colours measured earlier (782 of 782 gun skins already measured on the owner's PC).
- **Inventory sync:** launch + every 15 minutes (Rust still allows one Steam load per 5 minutes and backs off after a 429). Diff by asset ID; New badges; "N new, M removed" note; loadout picks of removed items become Not owned picks of the same skin (slots are never silently emptied, except for items outside the catalogue); optional Windows notification; Settings switches.
- **Launch refresh:** inventory, prices (Skinport, then Steam most valuable first), catalogue when older than a day (was a week), update check; progress in a sidebar status line. Wishlist alerts keep their own schedule.
- **App updates:** Tauri updater plugin with `latest.json` on GitHub Releases, passive NSIS install, "Update now" banner, Settings → Updates (Check now, automatic install). Builds are signed with an updater key pair.
- **Updater key:** private key at `%USERPROFILE%\.tauri\dotsskinsync-updater.key` (no password), public key built into the app. **Back it up** (for example to a USB stick or password manager): without it, future versions cannot be offered as automatic updates, and a new key would need everyone to reinstall once.

### Phase 10 – Version 1.1.0 (owner's change list)
- **Tabs:** Dashboard, Inventory, Loadout Studio, Combo Finder, Skin Workshop, Wishlist (plus Settings and About). Match Finder, Market Explorer and Valuation were removed; their links open the Dashboard. The colour engine behind Match Finder stays and now scores knife + glove pairs.
- **Item Inspector merged into Inventory:** clicking an item opens the full inspector beside the grid (facts, stickers with scrape, Steam/Skinport/CSFloat prices, CSFloat sales, Inspect in CS2, Wishlist); ← → step through items, Esc closes. Old `/inspect/<id>` links open the item in the Inventory.
- **Combo Finder (new tab):** every knife (20 types) with every glove (8 types); finish lists include Doppler / Gamma Doppler phases (the catalogue now keeps `phase`, migration 0007 and a re-sync); wear chips limited to the exteriors a finish exists in, a float slider and input clamped to the skin's range, pattern seed 0–1000 with a per-finish note on what the seed changes; Steam and Skinport price for the chosen exterior; colour match score; save / open / delete combos (SQLite `combos` table); random combo; use the pair in a loadout (T or CT, Owned / Not owned); wishlist either piece. **Preview in CS2** builds a CS2 inspect link with the exact float and seed (the same certificate format the decoder reads; a test pins the TypeScript generator and the Rust decoder to the same bytes).
- **Settings → Appearance:** any colour for background, panels, accent and accent hover/pressed (colour picker or hex), six presets, live preview, reset; stored as the `appearance` setting. Text switches to dark on light colours; tests check every preset for contrast. **Background overlays** (off by default): Particles, Fog, Embers, Grid ripple, Aurora, each mouse-reactive with any colour and an intensity slider; paused while hidden, not drawn when Windows asks for reduced motion.
- **Faster refresh:** measured on the owner's PC: inventory refresh 0.47 s, Inventory page render 50 ms, Steam prices 3 s per item (about 30 s for 10 items). New **Skinport** source (public API, one request for every CS2 item): all 10 marketable items priced in **1.9 s**, repeat calls 4 ms. Update prices fills from Skinport first, then Steam most-valuable-first. Values use CSFloat, else Steam, else Skinport, and every price shows its source. Migration 0008 rebuilds the `prices` table so `skinport` is an allowed source.
- **Discord required:** onboarding has only "Join Discord and continue"; only "joined" unlocks the app, so earlier "Maybe later" choices see the step once more. The Dashboard banner with Dismiss and the in-app join prompts were removed.
- **New logo:** the owner's image (white AK-47 over amber and navy) is the exe, tray and installer icon, and appears on the installer pages.
- **Reliability:** the start-up catalogue download retries after 1 and 5 minutes.
- **Tests:** 64 Rust (+1 ignored) and 81 frontend tests.

### Phase 9 – Windows release 1.0.0
- **Version 1.0.0** in `package.json`, `Cargo.toml` and `tauri.conf.json`; the About page and the installed exe report 1.0.0.
- **Branding:** app icon (graphite tile, two amber dots, from `src-tauri/icons/source/app-icon.svg`), NSIS header/sidebar and WiX banner/dialog artwork (`make-installer-art.ps1`), publisher "Dots", description and copyright in the exe and the uninstall entry.
- **Installers (unsigned):** NSIS `DotsCS2Inventory_1.0.0_x64-setup.exe` (3.76 MiB, per-user, no admin) and MSI `DotsCS2Inventory_1.0.0_x64_en-US.msi` (5.41 MiB, per-machine, needs admin). SmartScreen "More info → Run anyway" documented in the README and user guide. Copies and `SHA256SUMS.txt` in `release\` (git-ignored).
- **Release hardening:** the release web bundle contains no `?demo` code, dev-server URL, source maps or `console.log`; no debug port in the exe; production CSP unchanged (IPC and image CDNs only); DevTools are off in release builds. The unused Vite template files are removed. The opener allow-list adds the CSGO-API GitHub page for the About page.
- **About page:** version, data schema, catalogue date, data sources, "not affiliated with Valve", privacy note (what is stored where, what leaves the PC, how to remove data), Discord link.
- **Docs:** `docs/USER_GUIDE.md`, final `README.md` (install, architecture, dependencies, build), `CHANGELOG.md`.
- **Clean install test:** uninstalled 0.1.0 (data kept), installed the 1.0.0 setup.exe, sign-in, loadout and inventory came back; all 11 pages opened without errors. Details in [docs/TEST_REPORT.md](docs/TEST_REPORT.md).


### Phase 8 – Alerts, valuation, Inspector polish, test pass
- **Wishlist alerts:** each wishlist item can have an alert, a target price and optional float range / paint seed. A scheduler checks alert items 30 s after start and then every 15 min – 12 h (Settings, default 60 min) while the app is open or hidden in the tray. Prices older than 55 min are fetched again; float/seed requirements are checked against CSFloat listings (only with a saved key). A hit sends a Windows notification and is not repeated for the same price within 12 h unless the price drops further (`last_alert_at`, `last_alert_cents`, migration 0006).
- **Tray:** closing the window hides it to the tray (Settings toggle); the tray menu has Open and Quit. Settings has a "Send a test notification" button.
- **Price tracking:** every Steam/CSFloat price fetch is kept as a snapshot (newest 200 per item and source). The Wishlist shows a sparkline of our own Steam lowest-listing snapshots with low/high and date range.
- **Wishlist summary:** projected cost at current prices, cost at your targets, alert status and last check.
- **Valuation page:** inventory value per source (best, Steam lowest, Steam 24 h median, CSFloat lowest), "you'd receive" estimates after fees (labelled Estimate), value by category and for knives/gloves, every loadout's owned value / to-buy cost / budget left, planned purchases, and a per-item Steam vs CSFloat table. Missing prices are counted, never guessed.
- **Item Inspector:** paint index, collection, "Inspect in CS2" link, sticker wear (scrape %) from the decoded inspect certificate, all price sources, CSFloat recent sales, exterior labels on the float bar, a note that the preview is 2D.
- **Readable network errors:** connection failures now say "Could not reach steamcommunity.com. Check your internet connection; saved data is still shown." instead of the raw request error.
- **Tests:** 59 Rust (+1 ignored) and 65 frontend tests, including the alert rule, a 1,000-item synthetic inventory (Rust parse/store and frontend mapping/filtering) and the network error text. Full results in [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

### Phase 7 – Skin Workshop and matching engine
- **Colour palettes (Rust):** official skin images from Steam's image CDN at 256×256, transparent background removed, k-means (k = 5) in CIELAB, shades closer than CIEDE2000 8 merged, 3–5 dominant colours with surface share, cached in SQLite (`palettes`, versioned). Live: 782 skins analysed in 159 s on the owner's PC, then instant from the cache.
- **Matching engine (TypeScript):** finish families and themes from rules plus a hand-checked tag table; score 0–100 = colour harmony 40% (Match or Contrast mode) + shared colours by CIEDE2000 25% + finish/pattern fit 20% + theme 15%; deterministic; each result explains its four parts in plain words. Method in `docs/MATCHING.md`, including the first tuning round after the live run (neutral grey/black skins were ranked too high).
- **Match Finder screen:** knife and gloves as the base (owned or any catalogue skin, defaulting to the loadout's knife and gloves), Match/Contrast, colour and theme filters, per-weapon and total budgets using real prices, top 3 recommendations for AK-47, M4A1-S, M4A4, AWP, Galil AR, FAMAS, Glock-18, USP-S, Desert Eagle, P250, MAC-10, MP9, UMP-45, SSG 08, AUG and SG 553, with palette swatches and score bars. "Add to T / CT" puts a pick in the current loadout (as Owned if it is in the inventory, else Not owned).
- **Skin Workshop:** five sticker slots on every weapon, approximate 2D positions per weapon shape (rifle, sniper, pistol, SMG, heavy) and labelled as approximate; add, replace, remove, move left/right; scrape preview; real sticker prices; save crafts; compare two saved crafts side by side with costs; add the craft's stickers to the Wishlist (stickers have no exterior; the wishlist now accepts them).
- **Tests:** 57 Rust tests (+1 ignored real-data check) incl. CIEDE2000 reference pairs, Lab conversion and palette extraction on fixtures; 62 frontend tests incl. scoring determinism, explanation text, colour families of the sRGB primaries, filters, slot positions and moves.

**Verified live (2026-12-18):** colour analysis of 782 skins; recommendations for a Doppler Karambit + Vice gloves (Match: AK-47 Case Hardened / Neon Rider share the deep blue; Contrast: AK-47 Gold Arabesque 75); Workshop with 5 slots and real sticker costs. "Add to loadout" and "Stickers to wishlist" were not clicked on the owner's data.

### Phase 6 – Real market prices
- **Steam Community Market:** price overview per item in the Settings currency (lowest listing, median sale, 24 h volume), no login and no cookies. Requests are queued 3 s apart, prices are reused for 6 hours, and a 429 pauses Steam requests for 30 minutes. Steam price history needs a logged-in session and is not used; the UI says so. The old market search endpoint no longer works after the 23 Nov 2026 rebuild and is not used.
- **CSFloat:** buy-now listing search (def/paint index, float range, paint seed, category, price range, sort, paging), lowest listing per item, recent sales per item. The key is read from Windows Credential Manager inside Rust; without a key the app shows a prompt to add it in Settings and never falls back to invented data. 401/403/429 are handled (10-minute pause after 429).
- **Real prices everywhere** in the desktop app: Inventory (automatic update of missing or older-than-6-hours prices once per session, plus "Update prices"), item detail and Item Inspector (Steam lowest, Steam median + volume, CSFloat lowest, update button), Dashboard value and price-source counts, Loadout Studio (owned items and market ideas, ideas priced in Field-Tested where possible), Wishlist ("Update prices"), Skin Workshop sticker costs, Market Explorer. Each price shows source, type, currency, retrieval time and live/cached. Items Steam does not allow on the market (opened graffiti) show "Not marketable".
- **Market Explorer:** pick any catalogue skin; Steam vs CSFloat table per exterior (normal or StatTrak™) with difference and fee-adjusted estimates and add-to-wishlist; CSFloat listings with filters and "Load more"; "View" opens the listing on csfloat.com.
- **Fee estimates:** "you'd receive" for Steam (5% + 10%, Steam's per-fee rounding) and CSFloat (2%); all three configurable in Settings and labelled as estimates.
- **Catalogue:** now stores def_index and paint_index (migration 0004, which also triggers a fresh catalogue download).
- **Tests:** 51 Rust tests (+1 ignored real-data check) including a recorded live Steam answer, Steam money formats, CSFloat listing/sales mapping and errors, URL building, cache and back-off; 44 frontend tests including the fee maths.

**Verified live on the owner's PC (2026-12-18):** 10 of 12 inventory items priced from Steam in 33 s (the other 2 are opened graffiti, not marketable); item detail with median and 24 h volume; Market Explorer for AK-47 | Redline across 4 exteriors (FT $28.30, 84 sold in 24 h); CSFloat key prompt without a key. **Not yet verified live:** CSFloat listings, lowest prices and sales (no key saved yet).

### Phase 5 – Inventory management and Loadout Studio
- **Inventory:** grid and list, search (names, stickers, collections), filters for weapon category, exterior, rarity, StatTrak™, Souvenir, has stickers and tradable / trade hold, sort by price, float (both directions; items without float last), category, rarity and name. Filter state is saved in SQLite (`inventory_filters` setting) and restored on start. Every item is marked Owned. Compare mode: pick 2–4 items and see rarity, type, exterior, float (with source), seed, collection, stickers, StatTrak/Souvenir, tradability and price side by side.
- **Loadout Studio:** CS2 slot table per side (starting pistol, 4 pistols, 5 mid-tier, 5 rifles, knife, gloves, optional agent) with side-exclusive weapons (AK-47, Galil AR, SG 553, G3SG1, MAC-10, Tec-9, Glock-18, Sawed-Off on T; M4A4, M4A1-S, FAMAS, AUG, SCAR-20, MP9, Five-SeveN, USP-S, P2000, MAG-7 on CT) and shared weapons on both. Owned items or market ideas per slot, always tagged Owned / Not owned; knife and gloves per side; agents from the inventory for the matching side.
- **Loadouts:** several per account in SQLite; new, rename, duplicate (slots and budgets), delete (the last one stays). First visit fills slots with your own best items only.
- **Budgets:** total budget, optional per-slot budget with over-budget warning, total value, owned value, to-buy cost, and a missing-purchases list with a running total against the budget. Prices are SAMPLE until Phase 6 and labelled so.
- **Compare loadouts:** two loadouts slot by slot per side, differences highlighted, side totals.
- **Prices:** shown as "$2.30 USD" with the source spelled out (CSFloat / Steam) and a SAMPLE tag; plain-language tooltip.
- **Tests:** 43 Rust tests (+1 ignored real-data check), 41 frontend tests (slot rules, budgets, ownership, compare, filters, price formatting, services).

**Verified on the owner's installed app (2026-12-18):** 12 real items; Rifles filter = 4 items; float sort ascending; filters saved and restored; 3-item compare; owned skins land in the right side's slots (AK-47 only T, P2000 only CT, shared weapons on both: 8 T and 6 CT slots); duplicate → compare (1 difference highlighted) → delete.

### Phase 4 – Steam sign-in and inventory
- **Sign in with Steam (OpenID 2.0):** Rust binds a one-shot listener on `127.0.0.1:<random port>`, opens Steam's login page in the default browser (never an embedded view, no password handling), checks the returned assertion (mode, endpoint, `return_to` with a random state, claimed_id = identity, SteamID64 format, signed fields) and confirms it with Steam's `check_authentication` before storing only the SteamID64. 5-minute timeout, Cancel button, "You can close this tab" page.
- **Profile:** name and avatar from the public profile XML, or from GetPlayerSummaries when a Steam Web API key is saved.
- **Inventory:** paginated fetch (`count=2000`, `start_assetid`), serde validation, mapping of name, market hash name, type, weapon, exterior, rarity and colour, StatTrak, Souvenir, stickers/charms, name tag, inspect link, image, tradable/marketable, float and seed. Cached in SQLite (last 3 snapshots) with "loaded … ago" in the UI. Limits: 5 min after a successful load, 60 s after a failed attempt, 30 min after HTTP 429. Clear messages for private inventory, empty inventory, rate limiting and network errors. Failed loads are never cached as empty.
- **Inspect links:** local decoder for the March 2026 masked format (CRC-checked protobuf). Float source shown per item ("From Steam inventory data" / "Decoded from the inspect link" / "Not available").
- **Screens on real data:** Inventory (refresh button, status, errors), Dashboard counts, Loadout owned-item picker (items matched to the catalogue by name), Item Inspector ("Inspect in game" opens CS2). Prices remain sample and every price, including the compact card prices, is tagged SAMPLE.
- **Phase 3 test data removed** by migration 0002 (sample account, loadout picks).
- **Tests:** 41 Rust tests (+1 ignored cross-check that runs against local real data) and 21 frontend tests.

**Verified live on the owner's PC (2026-12-18):**
- Steam sign-in from the installed app; profile name and avatar.
- Private inventory → HTTP 403 `null` → "inventory is private" message; repeated requests → HTTP 429 → 30-minute pause.
- After the owner set Inventory to Public: 12 items loaded (9 weapon skins, 2 graffiti, 1 case). All 9 skins matched the catalogue, all have float and seed from Steam's asset properties, 11 have inspect links, 5 stickers on 2 weapons render with correct names.
- Decoder: all 9 real certificates decode to exactly the float and seed Steam reports.

**Verified by tests only:** forged/cancelled/mismatched OpenID responses, pagination over several pages, StatTrak/Souvenir/name-tag mapping (the owner's inventory has none), charms, GetPlayerSummaries (no key saved), certificates without a wear value.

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

## Known limitations (1.2.0)

- **Automatic updates start with the next release after 1.2.0.** 1.2.0 itself must be installed by hand (from 1.1 or earlier), and the update check only finds something once a release with `latest.json` is published.
- **Inventory changes appear within 15 minutes** (or at the next launch / Refresh). Steam allows one inventory load per 5 minutes in this app.

- **Preview in CS2 not yet tried in the game.** The generated inspect links use the certificate format CS2 inspect links use and decode correctly in tests, but nobody has opened one in CS2 yet. If CS2 refuses them, the rest of the Combo Finder still works.
- **Skinport prices differ from Steam's** (usually lower, because it is a different market with lower fees). Each price shows its source; values prefer CSFloat, then Steam, then Skinport.

- **CSFloat not tested live.** The code paths (listings, lowest price, sales, float/seed alert requirements) are covered by unit tests on recorded responses, but no real key has been used yet. Without a key the app shows Steam prices only and says so.
- **2D only.** Item and combo previews are the official 2D artwork with a standard pattern (float and seed don't change them); sticker positions in the Skin Workshop are approximate. "Inspect in CS2" / "Preview in CS2" open the real 3D view in the game.
- **Steam price history is unavailable.** Steam's history endpoint needs a logged-in Steam session, which Dots never has. Price charts use Dots's own saved snapshots instead, so they start empty and grow as prices are updated.
- **Steam market search** has not worked since Steam's 23 Nov 2026 rebuild; Steam prices are asked item by item (one every 3 s), which is why Skinport's bulk list is used first.
- **Unsigned installers.** Windows SmartScreen warns on first run ("More info → Run anyway").
- **MSI not install-tested.** It builds cleanly and was validated with an administrative extract (version 1.0.0, per-machine), but a real MSI install needs admin rights and was not run. Install only one of the two installers: the MSI (Program Files) and the setup.exe (per-user) would be two separate copies.
- **Alerts need the app running** (open or in the tray); there is no Windows service or scheduled task when it is quit.
- Agents: only owned agents can be equipped (the item catalogue has no agent list yet).
- Acquisition dates and trade-hold end dates are not in the public inventory API, so they are not shown.
- One wishlist in the UI; the schema supports several.
- All registered commands are callable from the main window (there is only one window); no per-window permission manifest.
- First launch downloads the item catalogue (about 25 MB) in the background; until then the Loadout picker and Workshop show a bundled sample subset.
- Very long project paths (~250 characters) make the MSVC linker fail with LNK1104 when building from source.

## Decisions

- `rusqlite` with the bundled SQLite (no system dependency) over `sqlx`; synchronous DB access behind a mutex, network work done without holding the lock.
- `reqwest` 0.12 with `rustls-tls` (ring) instead of 0.13, whose default rustls backend (aws-lc-rs) can need extra native build tools on Windows.
- `keyring` 3 with `windows-native` (stable, well-known API) instead of the redesigned 4.x.
- Wishlist rows store the skin JSON the UI showed, so the list still renders if the catalogue is replaced.
- The service layer keeps a browser/localStorage fallback so `npm run dev` and tests work without Tauri.
- Sign-out also resets the Discord prompt so a new account sees onboarding again.

## Next actions

1. Owner saves a CSFloat API key in Settings so CSFloat prices, listings and sales can be checked live.
2. Owner tries the Match Finder with their own taste so the weights can be tuned.
3. Optional: code-sign the installers to remove the SmartScreen warning.
4. Optional: test the MSI on a PC where admin rights are fine.
