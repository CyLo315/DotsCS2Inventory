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
