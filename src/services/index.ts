// Typed service layer. Screens call these functions and never touch external APIs directly.
// In the desktop app, persistent data goes through Rust commands (SQLite, Credential Manager).
// In a plain browser or in tests the same functions fall back to sample data and localStorage.
// The inventory comes from Steam (inventory.ts); prices come from prices.ts; sample listings only in the browser preview.
import type {
  CatalogSkin,
  CatalogStatus,
  ItemPrices,
  CraftSlot,
  Currency,
  DiscordStatus,
  LoadoutState,
  LoadoutSummary,
  MarketFilters,
  MarketListing,
  Pick,
  PriceSource,
  SecretName,
  SecretStatus,
  ServiceResult,
  SessionState,
  SteamProfile,
  Sticker,
  StickerCraft,
  Wear,
  WishlistEntry,
} from "./types";
import { sampleSkins, sampleStickers } from "../mocks/catalog";
import {
  sampleCsfloatListings,
  sampleProfile,
  sampleSteamListings,
  sampleWishlist,
} from "../mocks/sampleData";
import { readJson, removeKey, writeJson } from "./storage";
import { call, isTauri } from "./backend";
import { inventoryService } from "./inventory";
import { bestPrice, marketName, priceService } from "./prices";

export { inventoryService };

const LATENCY_MS = import.meta.env.MODE === "test" ? 0 : 180;

function sample<T>(data: T): Promise<ServiceResult<T>> {
  return new Promise((resolve) => setTimeout(() => resolve({ data, origin: "sample" }), LATENCY_MS));
}

// ---------- Session, onboarding, settings ----------

type RustAccount = { steamid64: string; persona: string; avatarUrl: string | null; isSample: boolean; signedInAt: string };
type RustSession = { account: RustAccount | null; discord: DiscordStatus; currency: Currency };

const toProfile = (a: RustAccount): SteamProfile => ({
  steamId: a.steamid64,
  personaName: a.persona,
  avatarInitial: a.persona.slice(0, 1).toUpperCase() || "?",
  memberSince: a.signedInAt,
  inventoryPublic: true,
  isSample: a.isSample,
  avatarUrl: a.avatarUrl,
});

const SESSION_KEY = "dots.session.v2";
const EMPTY_SESSION: SessionState = { profile: null, discord: "pending", currency: "USD" };
const readSession = () => ({ ...EMPTY_SESSION, ...(readJson<SessionState>(SESSION_KEY) ?? {}) });
const patchSession = (patch: Partial<SessionState>) => writeJson(SESSION_KEY, { ...readSession(), ...patch });

export const sessionService = {
  async get(): Promise<SessionState> {
    if (!isTauri()) return readSession();
    const s = await call<RustSession>("session_get");
    return { profile: s.account ? toProfile(s.account) : null, discord: s.discord, currency: s.currency };
  },
  /** Steam OpenID sign-in in the default browser (desktop app). The browser preview signs in a sample profile. */
  async signIn(): Promise<SteamProfile> {
    inventoryService.reset();
    if (!isTauri()) {
      await new Promise((r) => setTimeout(r, LATENCY_MS ? 1100 : 0));
      patchSession({ profile: sampleProfile });
      return sampleProfile;
    }
    return toProfile(await call<RustAccount>("auth_steam_start"));
  },
  /** Stops a sign-in that is waiting for the browser. */
  async cancelSignIn() {
    if (isTauri()) await call("auth_steam_cancel");
  },
  async signOut() {
    inventoryService.reset();
    if (!isTauri()) return removeKey(SESSION_KEY);
    await call("account_sign_out");
  },
  async setDiscord(status: DiscordStatus) {
    if (!isTauri()) return patchSession({ discord: status });
    await call("discord_set", { status });
  },
  async setCurrency(currency: Currency) {
    if (!isTauri()) return patchSession({ currency });
    await call("settings_set", { key: "currency", value: currency });
  },
};

// ---------- Secrets (status only; raw keys never come back from Rust) ----------

export const secretsService = {
  async status(): Promise<SecretStatus> {
    if (!isTauri()) return { csfloatApiKey: false, steamWebApiKey: false, available: false };
    const s = await call<Omit<SecretStatus, "available">>("secret_status");
    return { ...s, available: true };
  },
  async set(name: SecretName, value: string): Promise<boolean> {
    if (!isTauri()) throw new Error("Saving keys needs the desktop app");
    return call<boolean>("secret_set", { name, value });
  },
  async clear(name: SecretName) {
    if (!isTauri()) return;
    await call("secret_clear", { name });
  },
};

// ---------- Catalogue (real item data from CSGO-API via Rust) ----------

export const catalogService = {
  /** Full skin catalogue from SQLite; falls back to the bundled sample subset until the first sync. */
  async getSkins(): Promise<ServiceResult<CatalogSkin[]>> {
    if (!isTauri()) return sample(sampleSkins);
    const skins = await call<CatalogSkin[]>("catalog_skins", { limit: 10000 });
    return skins.length ? { data: skins, origin: "live" } : sample(sampleSkins);
  },
  async getStickers(): Promise<ServiceResult<Sticker[]>> {
    if (!isTauri()) return sample(sampleStickers);
    const stickers = await call<Sticker[]>("catalog_stickers", { limit: 10000 });
    return stickers.length ? { data: stickers, origin: "live" } : sample(sampleStickers);
  },
  async status(): Promise<CatalogStatus | null> {
    return isTauri() ? call<CatalogStatus>("catalog_status") : null;
  },
  async sync(force = true): Promise<CatalogStatus> {
    return call<CatalogStatus>("catalog_sync", { force });
  },
};

// ---------- Prices and market (sample until Phase 6) ----------

export { priceService, feeService } from "./prices";

export const marketService = {
  search(source: PriceSource, f: MarketFilters): Promise<ServiceResult<MarketListing[]>> {
    const all = source === "CSFloat" ? sampleCsfloatListings : sampleSteamListings;
    const q = f.query.trim().toLowerCase();
    const seed = f.paintSeed.trim() ? Number(f.paintSeed) : null;
    const pMin = f.priceMin ? Number(f.priceMin) : null;
    const pMax = f.priceMax ? Number(f.priceMax) : null;
    const filtered = all.filter((l) => {
      if (q && !l.skin.name.toLowerCase().includes(q)) return false;
      if (f.wears.length && !f.wears.includes(l.wear)) return false;
      if (l.float !== null && (l.float < f.floatMin || l.float > f.floatMax)) return false;
      if (seed !== null && l.paintSeed !== seed) return false;
      if (f.stattrak === "only" && !l.stattrak) return false;
      if (f.stattrak === "none" && l.stattrak) return false;
      if (pMin !== null && l.price.amount < pMin) return false;
      if (pMax !== null && l.price.amount > pMax) return false;
      return true;
    });
    const sorted = [...filtered].sort((a, b) => {
      switch (f.sort) {
        case "price-asc": return a.price.amount - b.price.amount;
        case "price-desc": return b.price.amount - a.price.amount;
        case "float-asc": return (a.float ?? 1) - (b.float ?? 1);
        case "float-desc": return (b.float ?? 0) - (a.float ?? 0);
      }
    });
    return sample(sorted);
  },
  /** Cheapest sample listing for a skin, used for "Not owned" items in the Loadout Studio. */
  cheapestFor(skinId: string): MarketListing | null {
    const all = [...sampleCsfloatListings, ...sampleSteamListings].filter((l) => l.skin.id === skinId);
    return all.sort((a, b) => a.price.amount - b.price.amount)[0] ?? null;
  },
};

// ---------- Loadouts ----------

type RustLoadout = {
  id: number;
  name: string;
  budgetCents: number;
  initialized: boolean;
  slots: { slotId: string; pick: Pick }[];
  slotBudgets: { slotId: string; budgetCents: number }[];
};

const fromRustLoadout = (l: RustLoadout): LoadoutState => ({
  id: l.id,
  name: l.name,
  budgetCents: l.budgetCents,
  initialized: l.initialized,
  picks: Object.fromEntries(l.slots.map((s) => [s.slotId, s.pick])),
  slotBudgets: Object.fromEntries(l.slotBudgets.map((s) => [s.slotId, s.budgetCents])),
});

// Browser fallback: all loadouts in one localStorage entry.
const LOADOUTS_KEY = "dots.loadouts.v3";
type LocalLoadouts = { nextId: number; items: LoadoutState[] };

function readLocal(): LocalLoadouts {
  const stored = readJson<LocalLoadouts>(LOADOUTS_KEY);
  if (stored?.items.length) return stored;
  return { nextId: 2, items: [{ id: 1, name: "Main", budgetCents: 150000, initialized: false, picks: {}, slotBudgets: {} }] };
}

function updateLocal(id: number, f: (l: LoadoutState) => LoadoutState): LoadoutState {
  const all = readLocal();
  const current = all.items.find((l) => l.id === id);
  if (!current) throw new Error("Loadout not found");
  const next = f(current);
  writeJson(LOADOUTS_KEY, { ...all, items: all.items.map((l) => (l.id === id ? next : l)) });
  return next;
}

function validName(name: string) {
  const n = name.trim();
  if (!n || n.length > 60) throw new Error("Loadout name must be 1 to 60 characters");
  return n;
}

export const loadoutService = {
  async list(): Promise<LoadoutSummary[]> {
    if (isTauri()) return call<LoadoutSummary[]>("loadout_list");
    return readLocal().items.map((l) => ({ id: l.id, name: l.name, budgetCents: l.budgetCents, slotCount: Object.keys(l.picks).length, updatedAt: "" }));
  },
  /** A loadout by id, or the first one when no id is given. */
  async get(id?: number): Promise<LoadoutState> {
    if (isTauri()) return fromRustLoadout(await call<RustLoadout>("loadout_get", { loadoutId: id ?? null }));
    const all = readLocal().items;
    const l = id === undefined ? all[0] : all.find((x) => x.id === id);
    if (!l) throw new Error("Loadout not found");
    return l;
  },
  async create(name: string): Promise<LoadoutState> {
    if (isTauri()) return fromRustLoadout(await call<RustLoadout>("loadout_create", { name }));
    const all = readLocal();
    const l: LoadoutState = { id: all.nextId, name: validName(name), budgetCents: 150000, initialized: true, picks: {}, slotBudgets: {} };
    writeJson(LOADOUTS_KEY, { nextId: all.nextId + 1, items: [...all.items, l] });
    return l;
  },
  async rename(id: number, name: string) {
    if (isTauri()) return void (await call("loadout_rename", { loadoutId: id, name }));
    updateLocal(id, (l) => ({ ...l, name: validName(name) }));
  },
  async duplicate(id: number, name: string): Promise<LoadoutState> {
    if (isTauri()) return fromRustLoadout(await call<RustLoadout>("loadout_duplicate", { loadoutId: id, name }));
    const all = readLocal();
    const src = all.items.find((l) => l.id === id);
    if (!src) throw new Error("Loadout not found");
    const copy = { ...src, id: all.nextId, name: validName(name), picks: { ...src.picks }, slotBudgets: { ...src.slotBudgets } };
    writeJson(LOADOUTS_KEY, { nextId: all.nextId + 1, items: [...all.items, copy] });
    return copy;
  },
  async remove(id: number) {
    if (isTauri()) return void (await call("loadout_delete", { loadoutId: id }));
    const all = readLocal();
    if (all.items.length <= 1) throw new Error("Keep at least one loadout");
    writeJson(LOADOUTS_KEY, { ...all, items: all.items.filter((l) => l.id !== id) });
  },
  async setSlot(id: number, slotId: string, pick: Pick | null): Promise<LoadoutState> {
    if (isTauri()) return fromRustLoadout(await call<RustLoadout>("loadout_set_slot", { loadoutId: id, slotId, pick }));
    return updateLocal(id, (l) => {
      const picks = { ...l.picks };
      if (pick) picks[slotId] = pick;
      else delete picks[slotId];
      return { ...l, initialized: true, picks };
    });
  },
  async replace(id: number, picks: Record<string, Pick>): Promise<LoadoutState> {
    if (isTauri()) {
      const slots = Object.entries(picks).map(([slotId, pick]) => ({ slotId, pick }));
      return fromRustLoadout(await call<RustLoadout>("loadout_replace", { loadoutId: id, slots }));
    }
    return updateLocal(id, (l) => ({ ...l, initialized: true, picks }));
  },
  async setBudget(id: number, budgetCents: number) {
    const cents = Math.max(0, Math.round(budgetCents));
    if (isTauri()) return void (await call("loadout_set_budget", { loadoutId: id, budgetCents: cents }));
    updateLocal(id, (l) => ({ ...l, budgetCents: cents }));
  },
  /** Sets (or clears with null) the spending limit for one slot. */
  async setSlotBudget(id: number, slotId: string, budgetCents: number | null): Promise<LoadoutState> {
    const cents = budgetCents === null ? null : Math.max(0, Math.round(budgetCents));
    if (isTauri()) return fromRustLoadout(await call<RustLoadout>("loadout_set_slot_budget", { loadoutId: id, slotId, budgetCents: cents }));
    return updateLocal(id, (l) => {
      const slotBudgets = { ...l.slotBudgets };
      if (cents === null) delete slotBudgets[slotId];
      else slotBudgets[slotId] = cents;
      return { ...l, slotBudgets };
    });
  },
};

// ---------- Settings for UI state ----------

const FILTERS_KEY = "dots.inventory-filters.v1";

export const uiSettingsService = {
  async getInventoryFilters<T extends object>(): Promise<Partial<T> | null> {
    try {
      const raw = isTauri() ? await call<string | null>("settings_get", { key: "inventory_filters" }) : JSON.stringify(readJson(FILTERS_KEY));
      return raw ? (JSON.parse(raw) as Partial<T>) : null;
    } catch {
      return null;
    }
  },
  async setInventoryFilters(filters: object) {
    if (isTauri()) return void (await call("settings_set", { key: "inventory_filters", value: JSON.stringify(filters) }));
    writeJson(FILTERS_KEY, filters);
  },
};

// ---------- Wishlist ----------

type RustWish = {
  id: number;
  catalogId: string;
  wear: Wear | "";
  skin: CatalogSkin;
  targetCents: number;
  floatMin: number | null;
  floatMax: number | null;
  paintSeed: number | null;
  alert: boolean;
  addedAt: string;
  lastAlertAt?: string | null;
};
const WISHLIST_KEY = "dots.wishlist.v1";

/** Wishlist row with its latest stored price (CSFloat lowest listing, else Steam lowest listing). */
function fromRustWish(w: RustWish, book: Map<string, ItemPrices>): WishlistEntry {
  const p = book.get(marketName(w.skin, w.wear || null));
  return {
    id: String(w.id),
    skin: w.skin,
    wear: w.wear || null,
    targetPrice: w.targetCents / 100,
    currentPrice: p ? bestPrice(p) : null,
    alert: w.alert,
    addedAt: w.addedAt,
    floatMin: w.floatMin,
    floatMax: w.floatMax,
    paintSeed: w.paintSeed,
    lastAlertAt: w.lastAlertAt ?? null,
  };
}

const readLocalWishlist = () => readJson<WishlistEntry[]>(WISHLIST_KEY) ?? sampleWishlist();

export const wishlistService = {
  async getWishlist(): Promise<ServiceResult<WishlistEntry[]>> {
    if (!isTauri()) return sample(readLocalWishlist());
    const rows = await call<RustWish[]>("wishlist_list");
    const book = await priceService.cached(rows.map((w) => marketName(w.skin, w.wear || null)));
    return { data: rows.map((w) => fromRustWish(w, book)), origin: "live" };
  },
  /** Returns false if the same skin and exterior is already on the list. */
  async add(entry: WishlistEntry): Promise<boolean> {
    if (!isTauri()) {
      const list = readLocalWishlist();
      if (list.some((e) => e.skin.id === entry.skin.id && e.wear === entry.wear)) return false;
      writeJson(WISHLIST_KEY, [entry, ...list]);
      return true;
    }
    return call<boolean>("wishlist_add", {
      item: {
        catalogId: entry.skin.id,
        wear: entry.wear ?? "",
        skin: entry.skin,
        targetCents: Math.round(entry.targetPrice * 100),
        floatMin: null,
        floatMax: null,
        paintSeed: null,
        alert: entry.alert,
      },
    });
  },
  async update(id: string, targetPrice: number, alert: boolean) {
    if (!isTauri()) {
      writeJson(WISHLIST_KEY, readLocalWishlist().map((e) => (e.id === id ? { ...e, targetPrice, alert } : e)));
      return;
    }
    await call("wishlist_update", { id: Number(id), targetCents: Math.round(targetPrice * 100), alert });
  },
  async remove(id: string) {
    if (!isTauri()) {
      writeJson(WISHLIST_KEY, readLocalWishlist().filter((e) => e.id !== id));
      return;
    }
    await call("wishlist_remove", { id: Number(id) });
  },
  /** Float range and paint seed a wanted item must have (null clears). */
  async setRequirements(id: string, floatMin: number | null, floatMax: number | null, paintSeed: number | null) {
    if (!isTauri()) {
      writeJson(WISHLIST_KEY, readLocalWishlist().map((e) => (e.id === id ? { ...e, floatMin, floatMax, paintSeed } : e)));
      return;
    }
    await call("wishlist_set_requirements", { id: Number(id), floatMin, floatMax, paintSeed });
  },
};

// ---------- Sticker crafts ----------

type RustCraft = { id: number; name: string; catalogId: string; slots: CraftSlot[]; updatedAt: string };
const CRAFTS_KEY = "dots.crafts.v1";

export const craftService = {
  async list(): Promise<StickerCraft[]> {
    if (!isTauri()) return readJson<StickerCraft[]>(CRAFTS_KEY) ?? [];
    return (await call<RustCraft[]>("craft_list")).map((c) => ({ ...c, id: String(c.id) }));
  },
  async save(craft: Omit<StickerCraft, "id" | "updatedAt"> & { id?: string }): Promise<string> {
    if (!isTauri()) {
      const list = readJson<StickerCraft[]>(CRAFTS_KEY) ?? [];
      const id = craft.id ?? `craft-${Date.now()}`;
      writeJson(CRAFTS_KEY, [{ ...craft, id, updatedAt: new Date().toISOString() }, ...list.filter((c) => c.id !== id)]);
      return id;
    }
    const id = await call<number>("craft_save", { craft: { ...craft, id: craft.id ? Number(craft.id) : 0 } });
    return String(id);
  },
  async remove(id: string) {
    if (!isTauri()) {
      writeJson(CRAFTS_KEY, (readJson<StickerCraft[]>(CRAFTS_KEY) ?? []).filter((c) => c.id !== id));
      return;
    }
    await call("craft_delete", { id: Number(id) });
  },
};
