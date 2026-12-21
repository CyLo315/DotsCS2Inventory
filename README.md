# DotsSkinSync

CS2 companion desktop app for Windows. Read-only: it shows your inventory, plans loadouts, compares Steam Market and CSFloat prices, previews sticker crafts, finds colour-matched skins and tracks a wishlist with price alerts. It keeps itself up to date: every launch syncs your Steam inventory (spotting items you added or removed), refreshes prices and checks for a new app version. It never trades, buys, sells or asks for your Steam password.

**Version 1.2.0** · Windows 10/11 x64 · [User guide](docs/USER_GUIDE.md) · [Changelog](CHANGELOG.md) · [Project status](PROJECT_STATUS.md) · [Test report](docs/TEST_REPORT.md) · [GPL-3.0-or-later](LICENSE)

## Screens

| | |
|---|---|
| ![Onboarding](docs/screenshots/01-onboarding-steam.png) | ![Dashboard](docs/screenshots/02-dashboard.png) |
| ![Inventory](docs/screenshots/phase6-01-inventory-prices.png) | ![Loadout Studio](docs/screenshots/phase5-02-loadout-t.png) |
| ![Combo Finder: guns that go with your knife and gloves](docs/screenshots/v12-01-combo-guns.png) | ![Inventory with sync status](docs/screenshots/v12-02-inventory.png) |
| ![Combo Finder](docs/screenshots/v11-01-combo-finder.png) | ![Inventory with inspector](docs/screenshots/v11-02-inventory-inspector.png) |
| ![Appearance settings](docs/screenshots/v11-03-appearance.png) | ![Navy & gold theme with Embers](docs/screenshots/v11-04-dashboard-theme.png) |
| ![Skin Workshop](docs/screenshots/phase7-03-workshop.png) | ![Wishlist alerts](docs/screenshots/phase8-03-wishlist.png) |

All screenshots are in [docs/screenshots](docs/screenshots).

## Install

Two installers are built (both unsigned):

| File | Installs to | Admin rights |
|---|---|---|
| `DotsSkinSync_1.2.0_x64-setup.exe` (recommended) | `%LOCALAPPDATA%\DotsSkinSync`, current user only | No |
| `DotsSkinSync_1.2.0_x64_en-US.msi` | `C:\Program Files\DotsSkinSync`, all users | Yes |

Install only one of them: they install separate copies.

**Coming from DotsCS2Inventory 1.x?** That was this app's old name. Installing DotsSkinSync removes the old app automatically; your sign-in, loadouts, wishlist, settings and saved API keys carry over (the app ID and data folder are unchanged).

**Updates:** from 1.2 the app checks GitHub for a new signed release on every launch and offers **Update now** (or installs it automatically if you switch that on in Settings → Updates). SHA-256 hashes are listed in [docs/TEST_REPORT.md](docs/TEST_REPORT.md#phase-9--100-release-installers).

The installers are not code-signed, so Windows SmartScreen shows "Windows protected your PC". Click **More info**, check that the app is DotsSkinSync, then click **Run anyway**. Uninstall from Windows Settings → Apps → Installed apps. Your data is kept on uninstall (see [Where data lives](#where-data-lives)).

Step-by-step instructions for using the app are in the [user guide](docs/USER_GUIDE.md).

## Architecture

```
┌──────────────── WebView2 (React 19 + TypeScript) ────────────────┐
│ features/*  screens         components/*  shared UI              │
│ services/*  typed service layer – the only code that talks to    │
│             Rust; falls back to sample data in a plain browser   │
└─────────────── Tauri IPC: invoke(command) → {code,message} ──────┘
┌──────────────────────── Rust (Tauri 2) ──────────────────────────┐
│ commands.rs  every command the UI can call (no generic HTTP)     │
│ steam_auth   OpenID 2.0 sign-in via a loopback listener          │
│ steam        public inventory + asset properties (float, seed)   │
│ inspect      masked inspect-link decoder (stickers, wear)        │
│ prices       Skinport bulk list, Steam priceoverview, CSFloat,   │
│              our own price history                               │
│ catalog      CSGO-API item catalogue, weekly refresh             │
│ palette      CIELAB colour palettes of skin images               │
│ http         per-provider rate limits and back-off               │
│ db / store   SQLite (versioned migrations) – all local state     │
│ secrets      Windows Credential Manager (API keys)               │
│ lib.rs       tray icon, close-to-tray, notification plugin       │
└──────────────────────────────────────────────────────────────────┘
```

- The web view has no network access of its own: the CSP only allows the Tauri IPC and image CDNs. Every request to Steam, CSFloat and GitHub is made in Rust, through a rate-limited client.
- External links open only for an allow-list (Discord, Steam, CSFloat, CSGO-API, CS2 inspect links).
- API keys never reach the web view; it can only ask whether a key is saved.
- The matching engine (`src/features/match/engine.ts`) is pure TypeScript and deterministic; the Combo Finder uses it to rank guns for a knife + gloves. Method in [docs/MATCHING.md](docs/MATCHING.md).
- Launch tasks (`src/services/launch.ts`): inventory sync with added/removed detection (`inventorySync.ts`), prices (Skinport first, then Steam by value) and the update check (`updates.ts`, Tauri updater). The item catalogue is re-downloaded by Rust when older than a day.
- External endpoints and their limits: [API_REFERENCE.md](API_REFERENCE.md).

## Dependencies

| Side | Packages |
|---|---|
| Frontend | React 19, React Router 7, Tauri API 2 + opener and notification plugins, Inter (Fontsource) |
| Frontend dev | Vite 8, TypeScript 6, Vitest 5 + jsdom |
| Rust | tauri 2 (tray-icon), rusqlite 0.44 (bundled SQLite), keyring 3 (windows-native), reqwest 0.12 (rustls), tokio, serde, image 0.25, crc32fast, chrono, thiserror |
| Data | Steam Community, Skinport public API, CSFloat API (your key), [ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API) (MIT) |

## Build from source

Requirements:

- Node.js 20 or newer (built with 26.15)
- Rust stable with the MSVC toolchain (built with 1.100)
- Visual Studio 2022 Build Tools, "Desktop development with C++" workload
- Microsoft Edge WebView2 runtime (part of Windows 10/11)

```powershell
winget install OpenJS.NodeJS.LTS
winget install Rustlang.Rustup
winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"

git clone https://github.com/CyLo315/DotsSkinSync.git
cd DotsSkinSync
npm install
```

| Task | Command |
|---|---|
| Desktop app with hot reload | `npm run tauri dev` |
| UI only in a browser (sample data) | `npm run dev` → http://localhost:1420 |
| Frontend tests | `npm test` |
| Rust tests | `cd src-tauri; cargo test` |
| Typecheck + web build | `npm run build` |
| Installers (NSIS + MSI) | `npm run tauri build` |

**Signed builds for app updates:** set `TAURI_SIGNING_PRIVATE_KEY` (the updater private key, kept outside the repo) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, run `npm run tauri build`, then `node scripts/latest-json.mjs`. Upload the setup.exe and `latest.json` from `bundle/nsis/` to the GitHub release; the app reads `releases/latest/download/latest.json`. Without the key, builds work but cannot be offered as updates.

Installers are written to `src-tauri/target/release/bundle/nsis/` and `bundle/msi/` (the first MSI build downloads the WiX toolset). Keep the project in a short path: paths around 250 characters make the MSVC linker fail with `LNK1104`.

In `npm run dev` only, `?demo=1#/inventory` skips onboarding and `?demo=discord#/welcome` opens the Discord step. These shortcuts are compiled out of release builds.

App icon and installer artwork: `src-tauri/icons/source/` (`app-icon.svg` → `npx tauri icon src-tauri/icons/source/app-icon.svg`; `make-installer-art.ps1` draws the installer BMPs).

## Where data lives

- Database: `%APPDATA%\com.dots.cs2inventory\dots.db` (SQLite; migrations in `src-tauri/migrations`)
- API keys: Windows Credential Manager, generic credentials under `com.dots.cs2inventory`
- Item catalogue: downloaded from CSGO-API on first start and refreshed weekly

## Project layout

```
src/
  app/          shell, routing, session (onboarding gate), alert scheduler start
  features/     one folder per screen (inventory, loadout, match, market, workshop,
                combos, wishlist, settings, about, onboarding, dashboard)
  components/   reusable UI (item art, price tag, float bar, sparkline…)
  services/     typed service layer, prices, fees, alerts
  mocks/        sample data for the browser preview (SAMPLE DATA badge)
  styles/       tokens.css (design tokens), global.css, features.css
  config/       external links
src-tauri/      Rust side (see Architecture), migrations, icons, capabilities
docs/           user guide, matching method, test report, screenshots
```

## Data and credits

Item names and images come from [ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API) (MIT). Item artwork belongs to Valve. Not affiliated with or endorsed by Valve, Steam or CSFloat.

## License

DotsSkinSync is free software, licensed under the [GNU General Public License v3.0 or later](LICENSE) (GPL-3.0-or-later). You may use, study, share and change it; if you distribute a modified version, it must also be under the GPL with its source code available. There is no warranty.

Item data from ByMykel/CSGO-API is MIT-licensed; item artwork and the Counter-Strike name belong to Valve.
