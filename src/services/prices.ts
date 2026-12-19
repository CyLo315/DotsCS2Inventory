// Real prices from the Steam Community Market and CSFloat (via Rust, cached in SQLite).
// In a plain browser preview the same functions return sample prices, flagged isSample.
import type { CatalogSkin, InventoryItem, ItemPrices, Price, PricePoint, Wear } from "./types";
import { WEARS } from "./types";
import { DEFAULT_FEES, type Fees } from "./fees";
import { BackendError, call, isTauri } from "./backend";
import { WEAR_RANGES, sampleBasePrice } from "../mocks/catalog";
import { samplePrice, samplePriceHistory } from "../mocks/sampleData";
import { hashString } from "../mocks/random";

export type PriceEntry = {
  marketHashName: string;
  source: "steam" | "csfloat" | "skinport";
  priceType: string;
  currency: string;
  amountCents: number;
  retrievedAt: string;
  volume: number | null;
};

export type CsfSticker = { name: string; image: string | null; wear: number | null };
export type CsfListing = {
  id: string;
  listingType: string;
  priceCents: number;
  marketHashName: string;
  wearName: string | null;
  float: number | null;
  paintSeed: number | null;
  paintIndex: number | null;
  defIndex: number | null;
  stattrak: boolean;
  souvenir: boolean;
  image: string | null;
  inspectLink: string | null;
  stickers: CsfSticker[];
  createdAt: string | null;
  soldAt: string | null;
};
export type CsfPage = { listings: CsfListing[]; cursor: string | null; retrievedAt: string };
export type CsfQuery = {
  marketHashName?: string;
  defIndex?: number;
  paintIndex?: number;
  minFloat?: number;
  maxFloat?: number;
  paintSeed?: number;
  /** 0 any, 1 normal, 2 StatTrak, 3 Souvenir. */
  category?: number;
  minPriceCents?: number;
  maxPriceCents?: number;
  sortBy?: "lowest_price" | "highest_price" | "most_recent" | "lowest_float" | "highest_float";
  limit?: number;
  cursor?: string;
};

export const EMPTY_PRICES: ItemPrices = { steam: null, steamMedian: null, csfloat: null, skinport: null };
/** Same 6-hour reuse window as the Rust price cache. */
export const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const LIVE_WINDOW_MS = 10 * 60_000;

export function toPrice(e: PriceEntry): Price {
  return {
    amount: e.amountCents / 100,
    currency: e.currency as Price["currency"],
    source: e.source === "steam" ? "Steam Market" : e.source === "skinport" ? "Skinport" : "CSFloat",
    priceType: e.priceType as Price["priceType"],
    fetchedAt: e.retrievedAt,
    freshness: Date.now() - new Date(e.retrievedAt).getTime() < LIVE_WINDOW_MS ? "live" : "cached",
    isSample: false,
    volume: e.volume,
  };
}

/** Groups price entries by market hash name. */
export function groupPrices(entries: PriceEntry[]): Map<string, ItemPrices> {
  const map = new Map<string, ItemPrices>();
  for (const e of entries) {
    const p = map.get(e.marketHashName) ?? { ...EMPTY_PRICES };
    if (e.source === "csfloat") p.csfloat = toPrice(e);
    else if (e.source === "skinport") p.skinport = toPrice(e);
    else if (e.priceType === "median sale") p.steamMedian = toPrice(e);
    else p.steam = toPrice(e);
    map.set(e.marketHashName, p);
  }
  return map;
}

/** Price used for values and sorting: CSFloat lowest listing, else Steam lowest listing, else Skinport lowest listing. */
export function bestPrice(p: ItemPrices): Price | null {
  return p.csfloat ?? p.steam ?? p.skinport ?? null;
}

export const itemValue = (i: InventoryItem) => bestPrice(i.prices)?.amount ?? 0;

/** Market hash name for a catalogue skin in a given exterior. */
export function marketName(skin: CatalogSkin, wear: Wear | null, stattrak = false) {
  const prefix = stattrak ? (skin.category === "Knives" || skin.category === "Gloves" ? "★ StatTrak™ " : "StatTrak™ ") : "";
  const name = prefix ? skin.name.replace(/^★ /, prefix) : skin.name;
  return wear ? `${name} (${wear})` : name;
}

/** Exteriors a skin exists in, given its float range. */
export function wearsFor(skin: CatalogSkin): Wear[] {
  return WEARS.filter((w) => {
    const [lo, hi] = WEAR_RANGES[w];
    return skin.minFloat < hi && skin.maxFloat > lo;
  });
}

/** Exterior used to price a skin idea: Field-Tested when possible, else the closest available. */
export function ideaWear(skin: CatalogSkin): Wear | null {
  const wears = wearsFor(skin);
  if (skin.category === "Other" || wears.length === 0) return null;
  return wears.includes("Field-Tested") ? "Field-Tested" : wears[Math.floor(wears.length / 2)];
}

// ---------- Browser preview (sample) ----------

function samplePricesFor(name: string): ItemPrices {
  const fake: CatalogSkin = { id: name, name, weaponId: "", weaponName: "", category: "Other", pattern: "", rarity: { name: "", color: "" }, minFloat: 0, maxFloat: 1, stattrak: false, team: "both", image: "" };
  const base = sampleBasePrice(fake, "Field-Tested", false);
  const j = (hashString(name) % 100) / 1000;
  return {
    steam: samplePrice(base * (1.1 + j), "Steam Market", "lowest listing", 30),
    steamMedian: samplePrice(base * (1.05 + j), "Steam Market", "median sale", 30),
    csfloat: samplePrice(base * (0.92 + j), "CSFloat", "lowest listing", 15),
    skinport: null,
  };
}

// ---------- Service ----------

let csfloatKeyMissing: boolean | null = null;

export const priceService = {
  /** Stored prices for many names at once (no network). */
  async cached(names: string[]): Promise<Map<string, ItemPrices>> {
    const unique = [...new Set(names.filter(Boolean))];
    if (!isTauri()) return new Map(unique.map((n) => [n, samplePricesFor(n)]));
    if (!unique.length) return new Map();
    return groupPrices(await call<PriceEntry[]>("prices_cached", { names: unique }));
  },
  async steam(name: string, force = false): Promise<ItemPrices> {
    if (!isTauri()) return samplePricesFor(name);
    return groupPrices(await call<PriceEntry[]>("price_steam", { name, force })).get(name) ?? { ...EMPTY_PRICES };
  },
  async csfloat(name: string, force = false): Promise<Price> {
    if (!isTauri()) return samplePricesFor(name).csfloat!;
    return toPrice(await call<PriceEntry>("price_csfloat", { name, force }));
  },
  /** Skinport lowest listings for many names from one request (Rust keeps the full list for 10 minutes). */
  async skinport(names: string[]): Promise<Map<string, ItemPrices>> {
    const unique = [...new Set(names.filter(Boolean))];
    if (!isTauri() || !unique.length) return new Map();
    return groupPrices(await call<PriceEntry[]>("prices_skinport", { names: unique }));
  },
  /**
   * Updates prices for many items. First every item gets a Skinport price from one request (about 2 s),
   * then Steam (one request every 3 s) and CSFloat are asked item by item, in the order given
   * (callers pass the most valuable first). Fresh prices (< 6 h) are reused.
   * Stops asking a market after it rate-limits or the CSFloat key is missing.
   */
  async refreshMany(
    names: string[],
    opts: { onProgress?: (done: number, total: number) => void; onFastPrices?: () => void | Promise<void>; signal?: { cancelled: boolean }; force?: boolean } = {},
  ): Promise<{ errors: { source: string; code: string; message: string }[] }> {
    const unique = [...new Set(names.filter(Boolean))];
    const errors: { source: string; code: string; message: string }[] = [];
    if (!isTauri()) return { errors };
    try {
      await call("prices_skinport", { names: unique });
      await opts.onFastPrices?.();
    } catch (e) {
      const code = e instanceof BackendError ? e.code : "unknown";
      errors.push({ source: "Skinport", code, message: (e as Error).message });
    }
    let steamOn = true;
    let csfOn = csfloatKeyMissing !== true;
    for (let i = 0; i < unique.length; i++) {
      if (opts.signal?.cancelled) break;
      const name = unique[i];
      if (steamOn) {
        try {
          await call("price_steam", { name, force: !!opts.force });
        } catch (e) {
          const code = e instanceof BackendError ? e.code : "unknown";
          if (code === "rate_limited" || code === "network" || code === "timeout") {
            steamOn = false;
            errors.push({ source: "Steam", code, message: (e as Error).message });
          }
        }
      }
      if (csfOn) {
        try {
          await call("price_csfloat", { name, force: !!opts.force });
          csfloatKeyMissing = false;
        } catch (e) {
          const code = e instanceof BackendError ? e.code : "unknown";
          if (code === "csfloat_key_missing") csfloatKeyMissing = true;
          if (["csfloat_key_missing", "csfloat_key_invalid", "rate_limited", "network", "timeout"].includes(code)) {
            csfOn = false;
            errors.push({ source: "CSFloat", code, message: (e as Error).message });
          }
        }
      }
      opts.onProgress?.(i + 1, unique.length);
      if (!steamOn && !csfOn) break;
    }
    return { errors };
  },
  async csfloatListings(query: CsfQuery): Promise<CsfPage> {
    if (!isTauri()) throw new BackendError("csfloat_key_missing", "CSFloat listings need the desktop app and your CSFloat API key.");
    return call<CsfPage>("csfloat_listings", { query });
  },
  async csfloatSales(name: string): Promise<CsfPage> {
    if (!isTauri()) throw new BackendError("csfloat_key_missing", "CSFloat sales need the desktop app and your CSFloat API key.");
    return call<CsfPage>("csfloat_sales", { name });
  },
  /** Sample history for the browser preview only. */
  sampleHistory(key: string, current: number): PricePoint[] {
    return samplePriceHistory(key, current);
  },
  /** The app's own stored snapshots for one item, oldest first. */
  async history(name: string): Promise<PriceEntry[]> {
    if (!isTauri()) return [];
    return call<PriceEntry[]>("price_history", { name });
  },
  /** Reset the "no CSFloat key" memo after the key changes in Settings. */
  resetKeyState() {
    csfloatKeyMissing = null;
  },
};

// ---------- Fees ----------

const FEE_KEYS: Record<keyof Fees, string> = { steamPct: "steam_fee_pct", gamePct: "cs2_game_fee_pct", csfloatPct: "csfloat_fee_pct" };

export const feeService = {
  async get(): Promise<Fees> {
    if (!isTauri()) return DEFAULT_FEES;
    const out = { ...DEFAULT_FEES };
    for (const k of Object.keys(FEE_KEYS) as (keyof Fees)[]) {
      const v = await call<string | null>("settings_get", { key: FEE_KEYS[k] }).catch(() => null);
      if (v !== null && v !== "" && !Number.isNaN(Number(v))) out[k] = Number(v);
    }
    return out;
  },
  async set(key: keyof Fees, pct: number) {
    if (!isTauri()) return;
    await call("settings_set", { key: FEE_KEYS[key], value: String(pct) });
  },
};
