// Inventory from Steam (via Rust, cached in SQLite), with real prices from the local price cache.
import type { AppliedSticker, CatalogSkin, Category, InventoryItem, InventorySnapshot, ServiceResult, SteamItem, Wear } from "./types";
import { WEARS } from "./types";
import { sampleInventory } from "../mocks/sampleData";
import { call, isTauri } from "./backend";
import { EMPTY_PRICES, priceService } from "./prices";

type RustInventory = { steamid64: string; fetchedAt: string; totalCount: number; items: SteamItem[] };

const TYPE_CATEGORY: Record<string, Category> = {
  Knife: "Knives",
  Gloves: "Gloves",
  Pistol: "Pistols",
  Rifle: "Rifles",
  "Sniper Rifle": "Rifles",
  SMG: "SMGs",
  Shotgun: "Heavy",
  Machinegun: "Heavy",
};

/** Name without StatTrak™/Souvenir prefixes and without the exterior suffix. */
export function baseName(marketHashName: string) {
  return marketHashName
    .replace("StatTrak™ ", "")
    .replace(/^Souvenir /, "")
    .replace(/ \((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/, "");
}

function skinFor(s: SteamItem): CatalogSkin {
  if (s.catalog) return { ...s.catalog, image: s.image ?? s.catalog.image, rarity: s.rarity.name ? s.rarity : s.catalog.rarity };
  return {
    id: `steam-${s.classId}`,
    name: baseName(s.marketHashName || s.name),
    weaponId: "",
    weaponName: s.weapon ?? s.typeTag ?? "",
    category: TYPE_CATEGORY[s.typeTag ?? ""] ?? "Other",
    pattern: "",
    rarity: s.rarity,
    minFloat: 0,
    maxFloat: 1,
    stattrak: s.stattrak,
    team: "both",
    image: s.image ?? "",
  };
}

/** Maps a Steam item from Rust into the shape the screens use. Prices are attached separately from the cache. */
export function toInventoryItem(s: SteamItem): InventoryItem {
  const skin = skinFor(s);
  const wear = (WEARS as string[]).includes(s.exterior ?? "") ? (s.exterior as Wear) : null;
  const stickers: AppliedSticker[] = s.stickers.map((st, slot) => ({
    slot,
    wear: st.wear ?? 0,
    sticker: {
      id: `steam-${st.kind}-${st.name}`,
      name: `${st.kind === "charm" ? "Charm" : st.kind === "patch" ? "Patch" : "Sticker"} | ${st.name}`,
      rarity: { name: "", color: "#b0c3d9" },
      type: st.kind,
      effect: "",
      tournament: "",
      image: st.image ?? "",
    },
  }));
  return {
    assetId: s.assetId,
    skin,
    marketHashName: s.marketHashName,
    itemType: s.itemType,
    wear,
    float: s.float,
    floatSource: s.floatSource,
    paintSeed: s.paintSeed,
    paintIndex: s.paintIndex,
    stattrak: s.stattrak,
    souvenir: s.souvenir,
    stattrakKills: s.kills,
    stickers,
    nameTag: s.nameTag,
    inspectLink: s.inspectLink,
    collection: s.collection ?? null,
    team: s.team ?? null,
    acquiredAt: null,
    tradable: s.tradable,
    marketable: s.marketable,
    tradableAfter: null,
    prices: { ...EMPTY_PRICES },
  };
}

/** Builds a snapshot and attaches the latest stored prices (no network). */
async function toSnapshot(r: RustInventory): Promise<InventorySnapshot> {
  const items = r.items.map(toInventoryItem);
  return { items: await withCachedPrices(items), origin: "live", fetchedAt: r.fetchedAt, totalCount: r.totalCount };
}

export async function withCachedPrices(items: InventoryItem[]): Promise<InventoryItem[]> {
  const book = await priceService.cached(items.map((i) => i.marketHashName));
  return items.map((i) => ({ ...i, prices: book.get(i.marketHashName) ?? { ...EMPTY_PRICES } }));
}

// One shared load so every screen sees the same snapshot without extra Steam requests.
let current: Promise<InventorySnapshot> | null = null;

async function loadSnapshot(): Promise<InventorySnapshot> {
  if (!isTauri()) return { items: sampleInventory, origin: "sample", fetchedAt: null, totalCount: sampleInventory.length };
  const cached = await call<RustInventory | null>("inventory_get");
  if (cached) return toSnapshot(cached);
  // First visit for this account: load from Steam once.
  return toSnapshot(await call<RustInventory>("inventory_refresh"));
}

export const inventoryService = {
  snapshot(): Promise<InventorySnapshot> {
    if (!current) {
      current = loadSnapshot();
      current.catch(() => (current = null));
    }
    return current;
  },
  async getInventory(): Promise<ServiceResult<InventoryItem[]>> {
    const s = await inventoryService.snapshot();
    return { data: s.items, origin: s.origin };
  },
  /** Loads fresh data from Steam. Fails with code "too_soon" inside the 5-minute window. */
  async refresh(): Promise<InventorySnapshot> {
    if (!isTauri()) return inventoryService.snapshot();
    const fresh = await toSnapshot(await call<RustInventory>("inventory_refresh"));
    current = Promise.resolve(fresh);
    return fresh;
  },
  /** Re-reads stored prices into the current snapshot (after a price update). */
  async reloadPrices(): Promise<InventorySnapshot> {
    const s = await inventoryService.snapshot();
    if (s.origin !== "live") return s;
    const next = { ...s, items: await withCachedPrices(s.items) };
    current = Promise.resolve(next);
    return next;
  },
  /** Forgets the in-memory snapshot (after sign-in or sign-out). */
  reset() {
    current = null;
  },
};
