# API reference

External data sources for DotsSkinSync. All network calls run in Rust (`src-tauri/src/http.rs`: shared client, timeouts, per-provider rate limits), never in the web view. As of Phase 3 only the item catalogue is fetched; Steam and CSFloat calls arrive in Phases 4 and 6.

Status values:
- **Verified (docs)**: confirmed in documentation or a primary source.
- **Verified (live)**: called from the development PC with the result recorded below.
- **To test**: must be confirmed with a live call in the phase listed.

## Steam

| Endpoint | Purpose | Auth | Status |
|---|---|---|---|
| `https://steamcommunity.com/openid/login` (OpenID 2.0) | Sign in with Steam; `checkid_setup` in the default browser with `return_to`/`realm` on `http://127.0.0.1:<random port>`, then `check_authentication` POST | None (user signs in on Steam's own page) | **Verified (live)** 2026-12-18: owner signed in from the installed app; assertion verified with Steam (`is_valid:true`); SteamID64 stored |
| `https://steamcommunity.com/profiles/{steamid64}/?xml=1` | Persona name, full avatar, privacy state | None | **Verified (live)** 2026-12-18: HTTP 200, name and avatar shown in the app |
| `https://steamcommunity.com/inventory/{steamid64}/730/2?l=english&count=2000[&start_assetid=…]` | CS2 inventory: `assets`, `descriptions` (tags, sticker HTML, inspect action), `asset_properties` (wear, pattern, certificate), `more_items`/`last_assetid` | None; **Inventory** privacy must be Public (separate from profile privacy) | **Verified (live)** 2026-12-18: private inventory → HTTP 403 body `null`; repeated requests → HTTP 429 body `null`; public → HTTP 200, 12 items mapped |
| `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/` | Profile name and avatar | Steam Web API key (personal, never shipped) | Implemented, used only if a key is saved; not tested live (no key) |
| `https://steamcommunity.com/market/priceoverview/?appid=730&currency={1 USD, 2 GBP, 3 EUR, 20 CAD, 21 AUD}&market_hash_name=…` | Lowest listing, median sale, 24 h volume (used for every Steam price in the app) | None | **Verified (live)** 2026-12-18 after the Market rebuild: HTTP 200 `{"success":true,"lowest_price":"$0.24","volume":"216","median_price":"$0.24"}`; unknown names answer HTTP 500 `{"success":false}`; a 12-item inventory was priced in 33 s at the app's 3 s spacing without a 429 |
| `https://steamcommunity.com/market/search/render/?…&norender=1` | Market search | None | **Not usable** 2026-12-18: returns the Steam error page since the Market rebuild; the app does not use it |
| `https://steamcommunity.com/market/pricehistory/` | Price history | Requires a logged-in Steam session cookie | Verified (docs): **not used**; the app will not collect session cookies |

Inventory notes (observed live 2026-12-18):
- `asset_properties` carries per-asset values: property 1 "Pattern Template" (`int_value`, paint seed), property 2 "Wear Rating" (`float_value`), property 6 "Item Certificate" (`string_value`). The inspect action link uses `%propid:6%`, which the app fills with the certificate.
- Sticker HTML: one `<img src=".." title="Sticker: NAME">` per sticker (images on `cdn.steamstatic.com`), then `<br>Sticker: A, B`. Names can contain commas, so the per-image titles are used.
- App limits: one load per 5 minutes after a success, 60 s after a failed attempt, 30 minutes after HTTP 429.

Notes:
- Valve rebuilt the Community Market on 23 Nov 2026. Each Steam endpoint gets a live test before a feature relies on it.
- Steam fee 5% + CS2 game fee 10% (15% total), with no change reported as of 2026-12-18; the rebuild lets games change their fee, so both are settings. The estimate reproduces Steam's rounding (each fee rounded down, at least 1 cent).
- App limits for Steam prices: 3 s between requests, prices reused for 6 h, 30 min pause after a 429.
- Steam Web API terms: keys are personal and confidential, 100,000 calls/day, no implied Valve endorsement, no stored passwords.

## CSFloat

| Endpoint | Purpose | Auth | Status |
|---|---|---|---|
| `https://csfloat.com/api/v1/listings?type=buy_now&sort_by=…&limit≤50&def_index&paint_index&min_float&max_float&paint_seed&category&min_price&max_price&market_hash_name&cursor` | Listing search and the lowest-listing price per item | API key in `Authorization` header | Verified (docs). Without a key: HTTP 403 (live 2026-12-18). Handles both `{ data, cursor }` and bare-array answers; **to test live once the owner saves a key** |
| `https://csfloat.com/api/v1/history/{market_hash_name}/sales` | Recent sales (inventory inspector) | API key | Used by community libraries, not on the docs page; implemented, **to test live once a key is saved** |

Notes:
- No published rate limit (only HTTP 429) and no published API terms; the app spaces CSFloat requests 1.5 s apart and pauses 10 minutes after a 429. 401/403 are shown as an invalid key.
- Seller fee: 2% (third-party reviews, 2026; the terms allow up to 5%). Configurable in Settings.
- The key is created under the developer tab of the user's CSFloat profile and is stored in Windows Credential Manager (implemented in Phase 3; Settings → CSFloat API key).

## Skinport

| Endpoint | Used for | Auth | Notes |
|---|---|---|---|
| `https://api.skinport.com/v1/items?app_id=730&currency={USD,EUR,GBP,CAD,AUD}&tradable=0` | Lowest Skinport listing and quantity for every CS2 item in one response (about 38,000 items, 1.6 MB, about 2 s) | None | Public API. Requires `Accept-Encoding: br`. Limit 8 requests per 5 minutes: the app keeps the list for 10 minutes, waits at least 40 s between requests and pauses for 10 minutes after a 429. Snapshots are stored only for names the app asked about. |

## App updates

| Endpoint | Used for | Auth | Notes |
|---|---|---|---|
| `https://github.com/CyLo315/DotsSkinSync/releases/latest/download/latest.json` | Version check on every launch (Tauri updater) | None | Lists the version and the signed NSIS installer URL. The signature is checked against the public key built into the app; the private key is kept off the repo. A release without `latest.json` counts as "no update". |

## Item data

| Source | Purpose | Auth | Status |
|---|---|---|---|
| `https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/skins.json` | Skin catalogue: names, weapon, rarity + colour, min/max float, StatTrak, team, image URL | None | **Verified (live)** 2026-12-18: downloaded (4.97 MB); 2,246 skins stored by the app (synced weekly by `catalog.rs`) |
| `https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/stickers.json` | Sticker catalogue | None | **Verified (live)** 2026-12-18: downloaded (18.8 MB); 11,927 stickers stored by the app |
| `https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/collections.json` | Collections | None | **Verified (live)** 2026-12-18: 110 collections stored by the app |
| `https://community.akamai.steamstatic.com/economy/image/…` | Item images referenced by CSGO-API | None | **Verified (live)** 2026-12-18: images load in the app |
| `https://community.akamai.steamstatic.com/economy/image/…/256fx256f` | 256×256 PNG with transparent background, used for colour palettes | None | **Verified (live)** 2026-12-18: HTTP 200 image/png (~29 KB); 782 images fetched 150 ms apart without errors |

## Inspect links

Since March 2026 Valve uses one masked inspect-link format: `steam://run/730//+csgo_econ_action_preview%20<HEX>`. Decoded locally in `src-tauri/src/inspect.rs` (algorithm from node-globaloffensive v3.3.0): byte 0 is an XOR mask for all later bytes; the last 4 bytes are a big-endian checksum `(crc32 & 0xFFFF) ^ (proto_len * crc32)` (standard CRC-32) over the bytes before them; the rest is a `CEconItemPreviewDataBlock` protobuf (paintwear = float32 bit pattern in field 7, paintseed field 8, paintindex field 4, stickers field 12).

**Verified (live)** 2026-12-18: the published test certificate decodes to float 0.2048285 / seed 986, and all 9 weapon certificates in a real inventory decode to exactly the float and seed Steam reports in `asset_properties`. The app prefers Steam's `asset_properties` and falls back to the decoded certificate; items with neither show "not available", never an estimate. Old S/A/D links cannot be decoded locally.

## Internal: Tauri commands

The web view talks to Rust only through these commands (`src-tauri/src/commands.rs`). Errors are `{ code, message }`.

| Command | Purpose |
|---|---|
| `app_info` | Version, schema version, data folder, catalogue status |
| `session_get`, `account_sign_out` | Account state |
| `auth_steam_start`, `auth_steam_cancel` | Steam OpenID sign-in in the browser (5 min timeout) |
| `inventory_get`, `inventory_refresh` | Cached inventory; load from Steam within the refresh limits |
| `discord_set` | Discord prompt state: pending, later, joined, dismissed |
| `settings_get`, `settings_set` | Whitelisted settings: `currency`, `inventory_filters`, fee percentages, `appearance` (JSON up to 2 KB), `close_to_tray`, `alerts_enabled`, `alert_interval_min` (15–720), `inventory_sync`, `inventory_notify`, `auto_update` (`0`/`1`) |
| `secret_status`, `secret_set`, `secret_clear` | CSFloat / Steam Web API keys in Credential Manager; status returns booleans only |
| `catalog_status`, `catalog_sync`, `catalog_skins`, `catalog_stickers` | Item catalogue |
| `loadout_list`, `loadout_get`, `loadout_create`, `loadout_rename`, `loadout_duplicate`, `loadout_delete` | Manage loadouts |
| `loadout_set_slot`, `loadout_replace`, `loadout_set_budget`, `loadout_set_slot_budget` | Slots and budgets |
| `wishlist_list`, `wishlist_add`, `wishlist_update`, `wishlist_remove` | Wishlist |
| `prices_skinport` | Skinport lowest listings for many names from one request (full list kept 10 min) |
| `combo_list`, `combo_save`, `combo_delete` | Saved knife + glove combos |
| `wishlist_set_requirements` | Optional float range (0–1, min ≤ max) and paint seed (0–1000) for an item |
| `wishlist_mark_alerted` | Records the time and price of the last alert so it is not repeated |
| `prices_cached`, `price_steam`, `price_csfloat` | Stored prices; fetch one item from Steam / CSFloat (6 h reuse, back-off) |
| `price_history` | Our own stored snapshots for one item, oldest first (newest 200 kept per item and source) |
| `csfloat_listings`, `csfloat_sales` | CSFloat listing search and recent sales (needs the saved key) |
| `palettes_get`, `palettes_analyse` | Cached colour palettes; analyse up to 40 skins per call |
| `craft_list`, `craft_save`, `craft_delete` | Sticker crafts |
