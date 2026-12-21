# Changelog

All notable changes to DotsSkinSync (called DotsCS2Inventory up to 1.1). Versions follow [Semantic Versioning](https://semver.org/).

## [1.2.0] – 2026-12-20

### Added
- **Combo Finder → Guns that go with this combo:** the top three skins for 16 main guns, ranked for the chosen knife + gloves (Match or Contrast, colour filter, budget per gun), each with its score, the reason, Owned / Not owned, a real price, and buttons for the T/CT loadout and the wishlist. Everything else in the Combo Finder is unchanged.
- **Inventory sync:** every launch and every 15 minutes, items added to or removed from the Steam inventory are found (by asset ID). New items get a New badge, a note says "N new, M removed", loadout slots that used a removed item keep the skin as Not owned, and an optional Windows notification tells you.
- **Auto-update on every launch:** inventory, prices (Skinport first, then Steam by value), the item catalogue (when older than a day) and the app version are refreshed in the background, with a status line in the sidebar.
- **App updates:** signed updates from GitHub Releases with an **Update now** banner and Settings → Updates (Check now, automatic install).

### Changed
- **New name: DotsSkinSync** (app, exe, installer, Start menu, docs, GitHub repo). The app ID and data folder are unchanged, so sign-in, data and keys carry over; installing removes DotsCS2Inventory 1.x.
- **New logo** (SKIN SYNC) for the exe, taskbar, tray, installer and the app itself.

## [1.1.0] – 2026-12-19

### Added
- **Combo Finder:** any knife with any gloves, with Doppler phases, wear (exterior chips and a float slider within each skin's range), pattern seed, Steam and Skinport prices, a colour match score, saved combos, random combos, "use in loadout", and **Preview in CS2** links for the exact float and seed.
- **Settings → Appearance:** any colours for background, panels and accents (with presets and reset), plus five mouse-reactive background overlays (Particles, Fog, Embers, Grid ripple, Aurora) with their own colour and intensity, off by default.
- **Skinport prices:** every item priced from one request in about 2 seconds; shown as its own source.
- **Wishlist → Add item:** search every skin, pick the exterior, see its price and set a target.

### Changed
- The Item Inspector is now part of the Inventory: click an item to open it beside the grid; arrow keys step through items.
- Update prices fills every item from Skinport first, then asks Steam most valuable first. Values use CSFloat, else Steam, else Skinport.
- Joining the Discord is required to continue ("Maybe later" and the Dashboard's Dismiss are gone).
- New app and installer logo.
- The item catalogue keeps Doppler phases; the start-up catalogue download retries after a failure.

### Removed
- Match Finder, Market Explorer and Valuation tabs.

## [1.0.0] – 2026-12-18

First production release for Windows 10/11 x64.

### Added
- **Release packaging:** version 1.0.0, app icon (graphite tile, amber dots), branded NSIS installer (per-user, no admin) and MSI installer (per-machine), both unsigned. Instructions for the SmartScreen "More info → Run anyway" step.
- **About page:** version, data sources, "not affiliated with Valve" notice, privacy note, Discord link.
- **License:** GPL-3.0-or-later (`LICENSE`, package metadata, README and About page).
- **Docs:** user guide (`docs/USER_GUIDE.md`), final README with architecture and dependencies, this changelog.

### Changed
- Removed the unused Vite template files. Dev-only `?demo` shortcuts are confirmed absent from the release bundle (compiled out), as are source maps and debug ports.

## Phase 8 – Alerts, valuation, test pass
- Wishlist price alerts with Windows notifications on a schedule (15 min – 12 h), close-to-tray with Open/Quit menu, test notification.
- Float range and paint seed requirements per wishlist item (checked through CSFloat).
- Price history from Dots's own snapshots (newest 200 per item and source), with a sparkline on the Wishlist.
- Valuation page: value per price source, after-fee estimates, category and knife/glove totals, loadout costs against budgets, planned purchases, Steam vs CSFloat per item.
- Item Inspector: paint index, collection, sticker wear, exterior labels, all price sources, "Inspect in CS2".
- Readable network errors when offline; release test pass ([docs/TEST_REPORT.md](docs/TEST_REPORT.md)).

## Phase 7 – Skin Workshop and matching engine
- Colour palettes of skin images (CIELAB k-means, cached), Match Finder with Match/Contrast modes, explained 0–100 scores and budgets.
- Skin Workshop: five sticker slots, approximate positions, scrape preview, real sticker costs, saved crafts and comparison.

## Phase 6 – Real market prices
- Steam Community Market price overview (lowest, median, volume) with queueing, 6 h reuse and back-off on rate limits.
- CSFloat listings, lowest prices and recent sales with the user's key; configurable selling fees.
- Prices shown with an explicit currency and source everywhere.

## Phase 5 – Inventory management and Loadout Studio
- Inventory filters, sorting and compare (2–4 items).
- Multiple loadouts with CS2 slot rules, per-slot and total budgets, compare.

## Phase 4 – Steam sign-in and inventory
- Steam OpenID sign-in, public inventory with float and pattern from asset properties, inspect-link decoder for stickers and wear.
- Clear messages for private inventories and Steam rate limits.

## Phase 3 – Foundation
- SQLite with versioned migrations, Windows Credential Manager for API keys, typed commands, rate-limited HTTP client, item catalogue sync, installer.

## Phase 2 – Design and prototype
- Clickable prototype of all screens with sample data and the graphite/amber design system.
