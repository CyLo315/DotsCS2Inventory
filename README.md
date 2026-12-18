# DotsCS2Inventory

CS2 companion desktop app for Windows. Read-only: it shows your inventory, plans loadouts, browses Steam Market and CSFloat prices, previews sticker crafts and tracks a wishlist. It never trades, buys, sells or asks for your Steam password.

**Status:** Phase 2 – clickable UI prototype running on sample data. See [PROJECT_STATUS.md](PROJECT_STATUS.md).

Stack: Tauri 2 · React 19 · TypeScript · Vite · Rust · SQLite (SQLite arrives in Phase 3).

## Screens

| | |
|---|---|
| ![Onboarding](docs/screenshots/01-onboarding-steam.png) | ![Dashboard](docs/screenshots/02-dashboard.png) |
| ![Inventory](docs/screenshots/03-inventory.png) | ![Loadout Studio](docs/screenshots/04-loadout-studio.png) |
| ![Market Explorer](docs/screenshots/05-market-explorer.png) | ![Skin Workshop](docs/screenshots/06-skin-workshop.png) |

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

## Build

```powershell
npm run build                              # typecheck + production web build
npm run tauri build -- --bundles nsis      # Windows installer
```

The installer is written to `src-tauri/target/release/bundle/nsis/`. Keep the project in a short path: very long paths (around 250 characters) make the MSVC linker fail with `LNK1104`.

## Project layout

```
src/
  app/          shell, routing, session (onboarding gate)
  features/     one folder per screen
  components/   reusable UI (item art, price tag, float bar, modal…)
  services/     typed service layer – screens call only this
  mocks/        sample data (SAMPLE DATA badge on every screen using it)
  styles/       tokens.css (design tokens), global.css, features.css
  config/       external links (Discord invite)
src-tauri/      Rust side (Tauri 2)
docs/           screenshots
```

## Data and credits

Item names and images come from [ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API) (MIT). Item artwork belongs to Valve. Not affiliated with or endorsed by Valve, Steam or CSFloat.

See [API_REFERENCE.md](API_REFERENCE.md) for the external endpoints and their status.
