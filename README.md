# DotsCS2Inventory

CS2 companion desktop app for Windows. Read-only: it shows your inventory, plans loadouts, browses Steam Market and CSFloat prices, previews sticker crafts and tracks a wishlist. It never trades, buys, sells or asks for your Steam password.

**Status:** Phase 8 – real Steam inventory and market prices, Loadout Studio, Skin Workshop, colour-based Match Finder, wishlist price alerts with Windows notifications and a Valuation page. CSFloat needs your API key. See [PROJECT_STATUS.md](PROJECT_STATUS.md), [docs/TEST_REPORT.md](docs/TEST_REPORT.md) and [docs/MATCHING.md](docs/MATCHING.md).

Stack: Tauri 2 · React 19 · TypeScript · Vite · Rust · SQLite (rusqlite) · Windows Credential Manager (keyring).

## Screens

| | |
|---|---|
| ![Onboarding](docs/screenshots/01-onboarding-steam.png) | ![Dashboard](docs/screenshots/02-dashboard.png) |
| ![Inventory](docs/screenshots/03-inventory.png) | ![Loadout Studio](docs/screenshots/04-loadout-studio.png) |
| ![Market Explorer](docs/screenshots/05-market-explorer.png) | ![Skin Workshop](docs/screenshots/06-skin-workshop.png) |
| ![Valuation](docs/screenshots/phase8-01-valuation.png) | ![Wishlist alerts](docs/screenshots/phase8-03-wishlist.png) |

All screenshots are in [docs/screenshots](docs/screenshots).

## Requirements (Windows)

- Node.js 20 or newer (tested with 26.15)
- Rust stable, MSVC toolchain (`rustup default stable-x86_64-pc-windows-msvc`)
- Visual Studio 2022 Build Tools with the "Desktop development with C++" workload
- Microsoft Edge WebView2 runtime (built into Windows 10/11)

Install with winget:

```powershell
winget install OpenJS.NodeJS.LTS
winget install Rustlang.Rustup
winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

## Setup

```powershell
git clone https://github.com/CyLo315/DotsCS2Inventory.git
cd DotsCS2Inventory
npm install
```

## Run

```powershell
npm run tauri dev      # desktop app with hot reload
npm run dev            # UI only in a browser at http://localhost:1420
```

Dev-only shortcuts for the browser UI: `http://localhost:1420/?demo=1#/inventory` skips onboarding, `?demo=discord#/welcome` opens onboarding at the Discord step.

## Test

```powershell
npm test                          # Vitest: service layer
cd src-tauri; cargo test          # Rust: migrations, storage, keyring wrapper, catalogue parsing
npm run build                     # TypeScript typecheck + production web build
```

## Build

```powershell
npm run build                              # typecheck + production web build
npm run tauri build -- --bundles nsis      # Windows installer
```

The installer is written to `src-tauri/target/release/bundle/nsis/`. It installs per-user to `%LOCALAPPDATA%\DotsCS2Inventory` (no admin rights) and can be removed from Windows Settings → Apps. Keep the project in a short path: very long paths (around 250 characters) make the MSVC linker fail with `LNK1104`.

## Where data lives

- Database: `%APPDATA%\com.dots.cs2inventory\dots.db` (SQLite; migrations in `src-tauri/migrations`)
- API keys: Windows Credential Manager, generic credentials under `com.dots.cs2inventory`
- Item catalogue: downloaded from CSGO-API on first start and refreshed weekly

## Project layout

```
src/
  app/          shell, routing, session (onboarding gate)
  features/     one folder per screen
  components/   reusable UI (item art, price tag, float bar, modal…)
  services/     typed service layer – screens call only this; calls Rust commands in the app,
                falls back to sample data in a plain browser
  mocks/        sample data (SAMPLE DATA badge on every screen using it)
  styles/       tokens.css (design tokens), global.css, features.css
  config/       external links (Discord invite)
src-tauri/      Rust side: db, migrations, secrets, http, catalog, store, commands
docs/           screenshots
```

## Match Finder

Pick a knife and gloves, press **Analyse colours** once (it downloads small official images and caches their colours), then choose **Match** or **Contrast**. Each recommendation shows a 0–100 score with its four parts explained. How it works: [docs/MATCHING.md](docs/MATCHING.md).

## Data and credits

Item names and images come from [ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API) (MIT). Item artwork belongs to Valve. Not affiliated with or endorsed by Valve, Steam or CSFloat.

See [API_REFERENCE.md](API_REFERENCE.md) for the external endpoints and their status.

## Using it

1. Start DotsCS2Inventory and click **Sign in with Steam**. Steam's own sign-in page opens in your browser; the app only receives your public Steam ID.
2. Your Steam **Inventory** privacy must be **Public** (Steam → Profile → Edit Profile → Privacy Settings). It is a separate setting from profile privacy.
3. Open **Inventory**. It loads from Steam and is cached; **Refresh** is limited to once every 5 minutes so Steam does not block requests. Use **Compare** to put 2–4 items side by side.
4. Prices load automatically for items without a price or older than 6 hours (one request every few seconds). For CSFloat prices and listings, create a free API key in your CSFloat profile (Developers) and paste it in **Settings → CSFloat API key**; it is stored in Windows Credential Manager.
5. Open **Loadout Studio** to plan T and CT loadouts. Click a slot to choose one of your items or a market idea (marked Not owned) and to set a slot budget. Use New / Duplicate to keep several loadouts and **Compare** to see two side by side.
6. Add items to the **Wishlist** with a target price and turn **Alert on**. While the app is open or in the tray (closing the window hides it there), alert items are checked on a schedule (Settings → Alerts, default every 60 min) and a Windows notification appears when the price is at or below your target. **Check alerts now** runs a check at once. Use **Quit** in the tray menu to close the app fully.
7. Open **Valuation** for the value of your inventory per price source, after-fee estimates, loadout costs against budgets and planned purchases.
