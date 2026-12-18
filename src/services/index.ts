// Typed service layer. Screens call these functions and never touch external APIs directly.
// In the desktop app, persistent data goes through Rust commands (SQLite, Credential Manager).
// In a plain browser or in tests the same functions fall back to sample data and localStorage.
// The inventory comes from Steam (inventory.ts); prices and market listings stay sample until Phase 6.
import type {
  CatalogSkin,
  CatalogStatus,
  CraftSlot,
  Currency,
  DiscordStatus,
  LoadoutState,
  MarketFilters,
  MarketListing,
  Pick,
  PricePoint,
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
import { sampleBasePrice, sampleSkins, sampleStickers } from "../mocks/catalog";
import {
  sampleCsfloatListings,
  samplePrice,
  samplePriceHistory,
  sampleProfile,
  sampleSteamListings,
  sampleWishlist,
} from "../mocks/sampleData";
import { readJson, removeKey, writeJson } from "./storage";
import { call, isTauri } from "./backend";
import { inventoryService } from "./inventory";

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

export const priceService = {
  getPriceHistory: (key: string, current: number) => sample<PricePoint[]>(samplePriceHistory(key, current)),
};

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

type RustLoadout = { id: number; name: string; budgetCents: number; initialized: boolean; slots: { slotId: string; pick: Pick }[] };
const LOADOUT_KEY = "dots.loadout.v2";
const EMPTY_LOADOUT: LoadoutState = { budgetCents: 150000, initialized: false, picks: {} };

const fromRustLoadout = (l: RustLoadout): LoadoutState => ({
  budgetCents: l.budgetCents,
  initialized: l.initialized,
  picks: Object.fromEntries(l.slots.map((s) => [s.slotId, s.pick])),
});

function updateLocalLoadout(f: (l: LoadoutState) => LoadoutState): LoadoutState {
  const next = f(readJson<LoadoutState>(LOADOUT_KEY) ?? EMPTY_LOADOUT);
  writeJson(LOADOUT_KEY, next);
  return next;
}

export const loadoutService = {
  async get(): Promise<LoadoutState> {
    if (!isTauri()) return readJson<LoadoutState>(LOADOUT_KEY) ?? EMPTY_LOADOUT;
    return fromRustLoadout(await call<RustLoadout>("loadout_get"));
  },
  async setSlot(slotId: string, pick: Pick | null): Promise<LoadoutState> {
    if (!isTauri()) {
      return updateLocalLoadout((l) => {
        const picks = { ...l.picks };
        if (pick) picks[slotId] = pick;
        else delete picks[slotId];
        return { ...l, initialized: true, picks };
      });
    }
    return fromRustLoadout(await call<RustLoadout>("loadout_set_slot", { slotId, pick }));
  },
  async replace(picks: Record<string, Pick>): Promise<LoadoutState> {
    if (!isTauri()) return updateLocalLoadout((l) => ({ ...l, initialized: true, picks }));
    const slots = Object.entries(picks).map(([slotId, pick]) => ({ slotId, pick }));
    return fromRustLoadout(await call<RustLoadout>("loadout_replace", { slots }));
  },
  async setBudget(budgetCents: number) {
    if (!isTauri()) return void updateLocalLoadout((l) => ({ ...l, budgetCents }));
    await call("loadout_set_budget", { budgetCents: Math.round(budgetCents) });
  },
};

// ---------- Wishlist ----------

type RustWish = {
  id: number;
  catalogId: string;
  wear: Wear;
  skin: CatalogSkin;
  targetCents: number;
  floatMin: number | null;
  floatMax: number | null;
  paintSeed: number | null;
  alert: boolean;
  addedAt: string;
};
const WISHLIST_KEY = "dots.wishlist.v1";

/** Current price is still sample data until Phase 6. */
function withSamplePrice(w: RustWish): WishlistEntry {
  const amount = sampleBasePrice(w.skin, w.wear, false);
  return {
    id: String(w.id),
    skin: w.skin,
    wear: w.wear,
    targetPrice: w.targetCents / 100,
    currentPrice: samplePrice(amount, "CSFloat", "lowest listing", 20),
    alert: w.alert,
    addedAt: w.addedAt,
  };
}

const readLocalWishlist = () => readJson<WishlistEntry[]>(WISHLIST_KEY) ?? sampleWishlist();

export const wishlistService = {
  async getWishlist(): Promise<ServiceResult<WishlistEntry[]>> {
    if (!isTauri()) return sample(readLocalWishlist());
    return { data: (await call<RustWish[]>("wishlist_list")).map(withSamplePrice), origin: "sample" };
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
        wear: entry.wear,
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
