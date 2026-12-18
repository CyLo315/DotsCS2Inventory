# Project status

**Current phase:** 2 – Design and clickable prototype (complete, awaiting sign-off on the look)
**Last updated:** 2026-12-18
**Plan:** https://claude.ai/artifact/MdG7kQgTLXNAfpHtesW62t

## Done

- Development PC set up: Node.js 26.15.1, npm 11.21.3, Rust 1.100.1 (MSVC), VS 2022 Build Tools 17.14 (MSVC 14.44), WebView2 159, git.
- Tauri 2 smoke test: NSIS installer built successfully on this PC.
- Project scaffolded (Tauri 2 + React 19 + TypeScript + Vite), product name DotsCS2Inventory, identifier `com.dots.cs2inventory`, window 1440×900 (min 1100×700).
- Design system: graphite/charcoal surfaces, amber accent, CS2 rarity colours, Inter bundled locally (no CDN), restrained transitions, reduced-motion support, layouts from 1100 to 1920 px wide.
- Typed service layer (`src/services`): screens never fetch external APIs. Every price carries source, price type, currency, timestamp, live/cached and a sample flag.
- Sample data (`src/mocks`): 53 real skins and 48 real stickers from CSGO-API; simulated inventory, listings, profile, history and wishlist.
- Screens, all clickable:
  - Onboarding: required (simulated) Sign in with Steam, main app locked until done; Discord card with Join (opens the invite via the Tauri opener) and Maybe later.
  - Dashboard, Inventory (grid/list, search, category/exterior/StatTrak/sticker filters, sort, item detail panel), Loadout Studio (T and CT, real CS2 slots, knife and gloves, budget bar, "Not owned" market picks), Market Explorer (CSFloat and Steam tabs; exterior, float range, seed, StatTrak, price filters; sort), Skin Workshop (weapon art with sticker slots, sticker picker, scrape slider, cost), Item Inspector (float bar, seed, stickers, 30-day history, both prices), Wishlist (targets, alerts toggle, remove), Settings (Steam account, CSFloat key field, currency, Discord).
  - SAMPLE DATA badge on every screen that uses mocks.
- Checks: `npm run build` (tsc + vite) passes; every route rendered in a browser with no console errors and no broken images; `npm run tauri dev` launches the desktop window.
- Screenshots at 1440×900 in `docs/screenshots/`.

## Not done (by design in this phase)

- No real Steam sign-in, inventory, prices or CSFloat calls (Phases 4 and 6).
- No SQLite, migrations or Rust commands yet; UI state uses localStorage (Phase 3).
- CSFloat key field does not save (Phase 3, Windows Credential Manager).
- Currency setting is stored but sample prices stay in USD.
- Inspect-in-game button disabled (Phase 4).
- Matching engine not started (Phase 7).

## Known issues

- Sticker positions in the Skin Workshop are fixed approximations along the weapon.
- Item images are hot-linked from Steam's CDN, so the prototype needs internet for artwork (a fallback label shows if an image fails).
- Very long project paths (~250 chars) make the MSVC linker fail with LNK1104; keep the repo in a short path.
- CSFloat `/api/v1/listings` returns HTTP 403 without a key (expected; retest with key in Phase 6).

## Decisions

- Hash-based routing (works in Tauri and plain browsers without server config).
- Discord invite URL lives only in `src/config/links.ts`.
- Discord step is a soft prompt (Join or Maybe later); it cannot verify membership without Discord sign-in.
- Secrets never stored in the web view; localStorage is used only for UI state.
- Dev-only URL flags `?demo=1` and `?demo=discord` exist for screenshots and are compiled out of production builds (`import.meta.env.DEV`).
- Sample prices are deterministic (seeded) so screenshots are reproducible.

## Next actions

1. Owner reviews the screenshots and signs off on the look (or lists changes).
2. Phase 3 – Foundation: SQLite with migrations, settings, Credential Manager key storage, Rust error handling, typed Tauri commands behind the existing service layer, first automated tests.
