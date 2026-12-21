# Test report – Phase 8 release pass

**Date:** 2026-12-18 · **Build:** 0.1.0, schema 6, `DotsCS2Inventory_0.1.0_x64-setup.exe` (3.75 MiB, unsigned NSIS, per-user)
**Machine:** owner's PC, Windows 11 Home 10.0.26300, signed in as the owner's Steam account (12-item public inventory)
**Method:** installed release build driven over the WebView2 DevTools port by a script (`--remote-debugging-port` was only set for the test runs; the app was relaunched normally afterwards).

## Automated tests

| Suite | Result |
|---|---|
| Rust (`cargo test`) | 59 passed, 1 ignored (real-data check that needs network) |
| Frontend (`vitest run`) | 65 passed |

Includes: inspect-link decoder, Steam inventory parsing incl. asset properties, Steam/CSFloat price parsing and back-off, fee maths, CIEDE2000 reference pairs, palette extraction, matching determinism, loadout slot rules, the wishlist alert rule (target, 12 h repeat window, lower-price re-alert), network error wording, and a **synthetic 1,000-item inventory** (Rust: parse + store + read in 68 ms debug build; frontend: mapping and filtering well under the 1 s budget).

## Release checklist

| Check | Result | Notes |
|---|---|---|
| Steam sign-in | Pass | Session restored at startup as the owner's account (live OpenID sign-in verified in Phase 4). |
| Inventory retrieval | Pass | Cached 12 items shown instantly; live refresh returned 12 items. |
| Marketplace connectivity – Steam | Pass | `price_steam` live. |
| Marketplace connectivity – CSFloat | **Not run** | No API key saved (owner chose to skip for now). App correctly returns `csfloat_key_missing` and shows "CSFloat prices need your API key". |
| Data accuracy | Pass | AK-47 \| Safari Mesh (MW): app 24¢ lowest / 23¢ median / volume 212 USD; direct Steam `priceoverview` request at the same time: $0.24 / $0.23 / 212. |
| Loadout persistence | Pass | "Main (14 slots)" present after uninstall + reinstall + restart. |
| All pages open without errors | Pass | Dashboard, Inventory, Loadout Studio, Match Finder, Market Explorer, Skin Workshop, Item Inspector, Wishlist, Valuation, Settings. No console errors. |
| Wishlist alert end to end | Pass | Temporary item (target $1.00, price $0.24) → "Check alerts now" → 1 checked, 1 hit, Windows notification sent, `last_alert_at`/`last_alert_cents` stored; price-history sparkline shown. Test item removed afterwards. |
| Test notification | Pass | "Test notification sent." |
| Close to tray | Pass | Closing the window leaves the process and web view running (scheduler keeps going). |
| Offline | Pass after fix | Launched with traffic sent to a closed proxy port: cached inventory (12 items) and prices still shown, app stayed up. Errors were raw request text with the full URL; **fixed** to "Could not reach steamcommunity.com. Check your internet connection; saved data is still shown." and re-tested. |
| Steam down / rate limited | Pass (unit + earlier live) | 429 → 30 min Steam pause, 403 "null" → private inventory message (seen live in Phase 4), refresh limited to once per 5 min (`too_soon`). |
| Uninstall | Pass | `uninstall.exe /S` exit 0; program files removed; user data in `%APPDATA%\com.dots.cs2inventory` kept. |
| Fresh install | Pass | Installer `/S` exit 0; Start menu shortcut created; previous data picked up. |
| Upgrade (install over existing) | Pass | Installer `/S` over the running-then-stopped install, exit 0; data and sign-in kept. |

## Performance (release build)

| Measure | Result |
|---|---|
| Launch to first screen | 0.52–0.62 s (signed in, cached data) |
| Memory, app process | 41 MB working set |
| Memory, app + WebView2 (7 processes) | 474 MB working set after visiting every page (WebView2 shares much of this with other Edge/WebView2 apps) |
| 1,000-item inventory | Rust parse + store + read 68 ms (debug); frontend mapping and filtering covered by `perf.test.ts` |
| Installer size | 3.75 MiB |

## Issues found and fixed in this pass

1. Network failures showed raw request errors with URLs → now plain wording with the host name (`src-tauri/src/error.rs`, unit test added).
2. Wishlist said "1 items tracked" → singular/plural.
3. Wishlist rows did not show "Alerted just now" until the page was reopened → the list reloads after "Check alerts now".

## Not covered

- CSFloat live calls (listings, sales, float/seed alert requirements) – need the owner's key.
- A notification triggered by the timer (the scheduled path uses the same check as "Check alerts now", which was tested).
- Behaviour with a real 1,000-item Steam account (only synthetic data).

---

# Phase 9 – 1.0.0 release installers

**Date:** 2026-12-18 · same PC and account as above.

| File | Size | SHA-256 |
|---|---|---|
| `DotsCS2Inventory_1.0.0_x64-setup.exe` | 3,940,628 bytes (3.76 MiB) | `4ef18007e5abf0a1cde009897c0022e4be27261e6f6e94818b5b5c7f4708a34f` |
| `DotsCS2Inventory_1.0.0_x64_en-US.msi` | 5,677,056 bytes (5.41 MiB) | `4b5c443192e695110668e69f9ce4f91dad7861c414b5565b975af2276a89a485` |

| Check | Result | Notes |
|---|---|---|
| Automated tests | Pass | Rust 59 passed (+1 ignored), frontend 65 passed, TypeScript typecheck clean. |
| Release bundle scan | Pass | No `demo`, `localhost:1420`, source maps, `console.log` or `remote-debugging` in the web bundle or exe. |
| Uninstall 0.1.0 | Pass | Exit 0, program removed, `%APPDATA%\com.dots.cs2inventory` kept. |
| Clean install 1.0.0 (setup.exe) | Pass | Exit 0, Start menu shortcut; exe ProductVersion 1.0.0, CompanyName "Dots"; uninstall entry "DotsCS2Inventory 1.0.0", publisher Dots, in `%LOCALAPPDATA%`. |
| Data returns after reinstall | Pass | Signed in as the owner's account, loadout "Main (14 slots)", 12 cached items, catalogue (2,246 skins, 11,927 stickers). |
| Release checks | Pass | Live inventory refresh 12 items; Steam price matched a direct request (24¢ / 24¢ / 225 sold); CSFloat correctly reports no key; all 11 pages incl. About open with no console errors; About shows "Version 1.0.0 · data schema 6". |
| Startup / memory | Pass | First screen 0.53 s; app 34 MB, app + WebView2 490 MB. |
| MSI | Built and validated, **not installed** | Administrative extract: ProductName DotsCS2Inventory, ProductVersion 1.0.0, Manufacturer Dots, ALLUSERS 1 (per-machine), contains the 1.0.0 exe. A real install needs admin rights and was not run. |
| SmartScreen | Not testable here | Unsigned files built locally carry no "downloaded from the internet" mark, so SmartScreen does not show on this PC; it will for downloaded copies. Steps documented. |

**Rebuilt 2026-12-19** from the cleaned `v1.0.0` tag (which now includes the LICENSE and the About page's License section). The hashes above are for these rebuilt files; the upgrade install was re-checked and the About page shows "Version 1.0.0" and the License section.

---

# Version 1.1.0

**Date:** 2026-12-19 · same PC and account · branch `v1.1`, installed over 1.0.0 (upgrade).

| File | Size | SHA-256 |
|---|---|---|
| `DotsCS2Inventory_1.1.0_x64-setup.exe` | 4,021,320 bytes (3.84 MiB) | `04251b06ea544fdc4fca548a594ac4242bcee99c307aeff678d92dd1a5bb0270` |
| `DotsCS2Inventory_1.1.0_x64_en-US.msi` | 5,767,168 bytes (5.50 MiB) | `35990f7e789d76eaf070a2a8bde0a37f0be14c8ad8a37465abec4a48a941bb59` |

These were built locally and are not published as a GitHub release.

| Check | Result | Notes |
|---|---|---|
| Automated tests | Pass | Rust 64 passed (+1 ignored); frontend 81 passed; TypeScript clean. New: combos store, catalogue phase round trip, Skinport parse and storage, inspect-link generator pinned against the Rust decoder, appearance contrast for every preset, Discord unlock rule, price source order. |
| Upgrade 1.0.0 → 1.1.0 | Pass | Installer exit 0; schema 6 → 8; sign-in, loadout and inventory kept. |
| Tabs | Pass | Sidebar shows Dashboard, Inventory, Loadout Studio, Combo Finder, Skin Workshop, Wishlist, Settings, About. Old `#/market`, `#/valuation`, `#/match` open the Dashboard. |
| Inventory inspector | Pass | Clicking an item opens the inspector (6 facts, Inspect in CS2, Skinport row); → moves to the next item; `#/inspect/123` opens `#/inventory?item=123`. |
| Combo Finder | Pass | Karambit Doppler + Sport Gloves Vice shown with wear chips and seeds; catalogue re-sync lists Black Pearl, Phase 1–4, Ruby, Sapphire; saving, listing and deleting a combo works (test combo removed). |
| Preview in CS2 | **Not tried in the game** | Links are generated and decode correctly in the Rust tests; opening one in CS2 still needs the owner. |
| Appearance | Pass | Navy & gold preset and the Embers overlay applied live and were stored; the owner's previous look (default, overlay off) was restored afterwards. |
| Discord | Pass | Owner's status is "joined", so no extra step after the upgrade; the unlock rule is unit-tested for pending, later and dismissed. |
| Refresh speed | Pass | Before: inventory refresh 0.47 s, page render 50 ms, Steam prices about 3 s per item (10 items ≈ 30 s). After: Skinport priced 10 of 10 items in 1.9–2.2 s; a repeat call 4 ms; Steam continues in the background, most valuable first. |
| Startup / memory | Pass | First screen 0.50–0.56 s; app + WebView2 about 508 MB with an overlay running. |
| Console errors | None | After fixes found in the first run (see below). |

**Found and fixed during the test:** Skinport prices were rejected by an old database CHECK on the `prices` table (fixed by migration 0008, with a test); the start-up catalogue download failed once and did not retry (now retries after 1 and 5 minutes); the Combo Finder showed "Could not load" when nobody lists an exterior on Steam (now shows "No Steam listing" and the Skinport price); the inspector's arrow-key handler failed on events without an element target (guarded).

---

# Version 1.2.0 – DotsSkinSync

**Date:** 2026-12-20 · same PC and account · branch `v1.2`, installed over DotsCS2Inventory 1.1.0.

| File | Size | SHA-256 |
|---|---|---|
| `DotsSkinSync_1.2.0_x64-setup.exe` | 4,266,516 bytes (4.07 MiB) | `1f8102b933bc8a8a656cb13405af6f93a8b4fd9b9070c6f30faf509add264bde` |
| `DotsSkinSync_1.2.0_x64_en-US.msi` | 6,168,576 bytes (5.88 MiB) | `d688779ca0baa070b33c2719646a666daaec13657d62979ae38e8aadcdd5fff3` |

Both are signed for the updater (`.sig`, `latest.json` built by `scripts/latest-json.mjs`). Not published as a GitHub release.

| Check | Result | Notes |
|---|---|---|
| Automated tests | Pass | Rust 64 passed (+1 ignored); frontend 84 passed (new: inventory diff by asset ID and its wording). |
| Upgrade from DotsCS2Inventory 1.1.0 | Pass | Installer exit 0; the post-install hook removed the old app (folder, uninstall entry, Start menu shortcut); only "DotsSkinSync 1.2.0" remains; `%APPDATA%\com.dots.cs2inventory` kept; signed in, Discord step not shown again, loadout "Main" intact, schema 8. |
| Name and logo | Pass | Window title DotsSkinSync, exe `DotsSkinSync.exe` (ProductName DotsSkinSync 1.2.0), sidebar "Dots / Skin Sync" with the SKIN SYNC logo. |
| Launch refresh | Pass | Sidebar showed "Checking your Steam inventory…" then "Inventory synced"; the catalogue (older than a day) was re-downloaded at start-up. |
| Inventory sync | Pass | No changes on the owner's account during the test (so no New badges); a manual Refresh inside 5 minutes correctly reported "loaded recently". The diff, wording and loadout handling are unit-tested. |
| Combo Finder guns | Pass | "Guns that go with this combo" shows 48 picks (16 guns × 3) for Karambit Doppler + Sport Gloves Vice from the 782 already measured gun skins, with scores, reasons and prices. |
| App update check | Pass | Settings → Updates says "You have the latest version" (no newer release with `latest.json` yet); an actual update download and install needs a newer published release to test. |
| Startup / memory | Pass | First screen 0.78 s; app + WebView2 about 554 MB with the owner's background overlay running. |
| Console errors | None | |

**Found and fixed during the test:** the update check showed "Could not fetch a valid release JSON" when the newest release has no update file; it now counts as "no update".
