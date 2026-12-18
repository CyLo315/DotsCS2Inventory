// Typed service layer. Screens call these functions and never touch external APIs directly.
// Phase 2: everything resolves from src/mocks. Later phases swap the bodies for Tauri
// commands (Rust fetches Steam/CSFloat and caches in SQLite) without changing the signatures.
import type {
  CatalogSkin,
  InventoryItem,
  MarketFilters,
  MarketListing,
  PricePoint,
  PriceSource,
  ServiceResult,
  SteamProfile,
  Sticker,
  WishlistEntry,
} from "./types";
import { sampleSkins, sampleStickers } from "../mocks/catalog";
import {
  sampleCsfloatListings,
  sampleInventory,
  samplePriceHistory,
  sampleProfile,
  sampleSteamListings,
  sampleWishlist,
} from "../mocks/sampleData";
import { readJson, writeJson } from "./storage";

const LATENCY_MS = 180;

function sample<T>(data: T): Promise<ServiceResult<T>> {
  return new Promise((resolve) => setTimeout(() => resolve({ data, origin: "sample" }), LATENCY_MS));
}

export const steamService = {
  /** Simulated Steam OpenID sign-in. A later phase opens the real Steam login window from Rust. */
  async signIn(): Promise<ServiceResult<SteamProfile>> {
    await new Promise((r) => setTimeout(r, 1100));
    return { data: sampleProfile, origin: "sample" };
  },
  getProfile: () => sample(sampleProfile),
};

export const inventoryService = {
  getInventory: () => sample<InventoryItem[]>(sampleInventory),
  getItem: (assetId: string) => sample<InventoryItem | null>(sampleInventory.find((i) => i.assetId === assetId) ?? null),
  getPriceHistory: (key: string, current: number) => sample<PricePoint[]>(samplePriceHistory(key, current)),
};

export const catalogService = {
  getSkins: () => sample<CatalogSkin[]>(sampleSkins),
  getStickers: () => sample<Sticker[]>(sampleStickers),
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

const WISHLIST_KEY = "dots.wishlist.v1";

export const wishlistService = {
  getWishlist(): Promise<ServiceResult<WishlistEntry[]>> {
    return sample(readJson<WishlistEntry[]>(WISHLIST_KEY) ?? sampleWishlist());
  },
  save(entries: WishlistEntry[]) {
    writeJson(WISHLIST_KEY, entries);
  },
  async add(entry: WishlistEntry) {
    const { data } = await wishlistService.getWishlist();
    if (data.some((e) => e.skin.id === entry.skin.id && e.wear === entry.wear)) return false;
    wishlistService.save([entry, ...data]);
    return true;
  },
};
