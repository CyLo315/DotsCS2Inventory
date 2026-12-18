# API reference

External data sources for DotsCS2Inventory. All network calls run in Rust (`src-tauri/src/http.rs`: shared client, timeouts, per-provider rate limits), never in the web view. As of Phase 3 only the item catalogue is fetched; Steam and CSFloat calls arrive in Phases 4 and 6.

Status values:
- **Verified (docs)**: confirmed in documentation or a primary source.
- **Verified (live)**: called from the development PC with the result recorded below.
- **To test**: must be confirmed with a live call in the phase listed.

## Steam

| Endpoint | Purpose | Auth | Status |
|---|---|---|---|
| `https://steamcommunity.com/openid/login` (OpenID 2.0) | Sign in with Steam; returns SteamID64 to a local loopback address | None (user signs in on Steam's own page) | Verified (docs); to test in Phase 4 |
| `https://steamcommunity.com/inventory/{steamid64}/730/2?l=english&count=…` | Public CS2 inventory: items, tags, stickers, inspect links | None; inventory must be public | To test in Phase 4. Strict rate limits; blocks reported to last up to a week |
| `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/` | Profile name and avatar | Steam Web API key (personal, never shipped) | To test in Phase 4 |
| `https://steamcommunity.com/market/priceoverview/?appid=730&currency=1&market_hash_name=…` | Lowest price, median price, 24 h volume | None | **Verified (live)** 2026-12-18: HTTP 200 for "AK-47 \| Redline (Field-Tested)", body `{"success":true,"lowest_price":"$28.31","volume":"84","median_price":"$28.27"}` |
| `https://steamcommunity.com/market/pricehistory/` | Price history | Requires a logged-in Steam session cookie | Verified (docs): **not used**; the app will not collect session cookies |

Notes:
- Valve rebuilt the Community Market on 23 Nov 2026. Each Steam endpoint gets a live test before a feature relies on it.
- Steam fee 5% + CS2 game fee 10% (15% total) as of 2026; the rebuild allows game fees to change, so the value lives in settings.
- Steam Web API terms: keys are personal and confidential, 100,000 calls/day, no implied Valve endorsement, no stored passwords.

## CSFloat

| Endpoint | Purpose | Auth | Status |
|---|---|---|---|
| `https://csfloat.com/api/v1/listings` | Listings with float range, paint seed, paint index, StatTrak/Souvenir, price (cents), rarity, collection, stickers, sort; 50 per page | API key in `Authorization` header | Verified (docs). Live 2026-12-18 **without** a key: HTTP 403, empty body. Retest with key in Phase 6 |
| Sales history by item name (used by community libraries) | Price history | API key | Not in official docs; assumption, to test in Phase 6 |

Notes:
- No published rate limit (only HTTP 429) and no published API terms; the app will throttle conservatively.
- The key is created under the developer tab of the user's CSFloat profile and is stored in Windows Credential Manager (implemented in Phase 3; Settings → CSFloat API key).

## Item data

| Source | Purpose | Auth | Status |
|---|---|---|---|
| `https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/skins.json` | Skin catalogue: names, weapon, rarity + colour, min/max float, StatTrak, team, image URL | None | **Verified (live)** 2026-12-18: downloaded (4.97 MB); 2,246 skins stored by the app (synced weekly by `catalog.rs`) |
| `https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/stickers.json` | Sticker catalogue | None | **Verified (live)** 2026-12-18: downloaded (18.8 MB); 11,927 stickers stored by the app |
| `https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/collections.json` | Collections | None | **Verified (live)** 2026-12-18: 110 collections stored by the app |
| `https://community.akamai.steamstatic.com/economy/image/…` | Item images referenced by CSGO-API | None | **Verified (live)** 2026-12-18: images load in the prototype |

## Inspect links

Since March 2026 Valve uses one masked inspect-link format. Float and pattern seed can be decoded locally, but some links carry no wear value and Valve's inspect service has had outages. Missing values will show as "not available", never estimated. To implement and test in Phase 4.

## Internal: Tauri commands (Phase 3)

The web view talks to Rust only through these commands (`src-tauri/src/commands.rs`). Errors are `{ code, message }`.

| Command | Purpose |
|---|---|
| `app_info` | Version, schema version, data folder, catalogue status |
| `session_get`, `account_sign_in_sample`, `account_sign_out` | Account state (sign-in simulated until Phase 4) |
| `discord_set` | Discord prompt state: pending, later, joined, dismissed |
| `settings_set` | Whitelisted settings (currently `currency`) |
| `secret_status`, `secret_set`, `secret_clear` | CSFloat / Steam Web API keys in Credential Manager; status returns booleans only |
| `catalog_status`, `catalog_sync`, `catalog_skins`, `catalog_stickers` | Item catalogue |
| `loadout_get`, `loadout_set_slot`, `loadout_replace`, `loadout_set_budget` | Loadouts |
| `wishlist_list`, `wishlist_add`, `wishlist_update`, `wishlist_remove` | Wishlist |
| `craft_list`, `craft_save`, `craft_delete` | Sticker crafts |
