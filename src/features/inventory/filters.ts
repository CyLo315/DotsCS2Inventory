// Inventory filtering and sorting (pure; saved filter state is restored from settings).
import type { Category, InventoryItem, Wear } from "../../services/types";
import { itemValue } from "../../services/prices";

export type Sort = "value-desc" | "value-asc" | "float-asc" | "float-desc" | "rarity" | "category" | "name";

export type InventoryFilters = {
  view: "grid" | "list";
  query: string;
  category: "All" | Category;
  wear: "All" | Wear;
  rarity: string;
  stattrak: boolean;
  souvenir: boolean;
  stickers: boolean;
  tradable: "all" | "tradable" | "hold";
  sort: Sort;
};

export const DEFAULT_FILTERS: InventoryFilters = {
  view: "grid",
  query: "",
  category: "All",
  wear: "All",
  rarity: "All",
  stattrak: false,
  souvenir: false,
  stickers: false,
  tradable: "all",
  sort: "value-desc",
};

export const CATEGORIES: ("All" | Category)[] = ["All", "Knives", "Gloves", "Rifles", "Pistols", "SMGs", "Heavy", "Other"];

export const RARITY_ORDER = [
  "Contraband", "Extraordinary", "Covert", "Classified", "Restricted", "Mil-Spec Grade", "Industrial Grade", "Consumer Grade",
  "Exotic", "Remarkable", "High Grade", "Base Grade",
];

const rarityRank = (name: string) => {
  const i = RARITY_ORDER.indexOf(name);
  return i === -1 ? RARITY_ORDER.length : i;
};

/** Merges saved filters over the defaults, dropping unknown keys and bad values. */
export function restoreFilters(saved: Partial<InventoryFilters> | null): InventoryFilters {
  if (!saved) return DEFAULT_FILTERS;
  const f = { ...DEFAULT_FILTERS };
  for (const k of Object.keys(DEFAULT_FILTERS) as (keyof InventoryFilters)[]) {
    if (k in saved && typeof saved[k] === typeof DEFAULT_FILTERS[k]) (f as Record<string, unknown>)[k] = saved[k];
  }
  return f;
}

export function applyFilters(items: InventoryItem[], f: InventoryFilters): InventoryItem[] {
  const q = f.query.trim().toLowerCase();
  const list = items.filter(
    (i) =>
      (f.category === "All" || i.skin.category === f.category) &&
      (f.wear === "All" || i.wear === f.wear) &&
      (f.rarity === "All" || i.skin.rarity.name === f.rarity) &&
      (!f.stattrak || i.stattrak) &&
      (!f.souvenir || i.souvenir) &&
      (!f.stickers || i.stickers.length > 0) &&
      (f.tradable === "all" || (f.tradable === "tradable" ? i.tradable : !i.tradable)) &&
      (!q ||
        i.marketHashName.toLowerCase().includes(q) ||
        i.skin.name.toLowerCase().includes(q) ||
        (i.collection ?? "").toLowerCase().includes(q) ||
        i.stickers.some((s) => s.sticker.name.toLowerCase().includes(q))),
  );
  const byName = (a: InventoryItem, b: InventoryItem) => a.skin.name.localeCompare(b.skin.name);
  const cmp: Record<Sort, (a: InventoryItem, b: InventoryItem) => number> = {
    "value-desc": (a, b) => itemValue(b) - itemValue(a),
    "value-asc": (a, b) => itemValue(a) - itemValue(b),
    // Items without a float go last in both directions.
    "float-asc": (a, b) => (a.float ?? 2) - (b.float ?? 2),
    "float-desc": (a, b) => (b.float ?? -1) - (a.float ?? -1),
    rarity: (a, b) => rarityRank(a.skin.rarity.name) - rarityRank(b.skin.rarity.name) || byName(a, b),
    category: (a, b) => CATEGORIES.indexOf(a.skin.category) - CATEGORIES.indexOf(b.skin.category) || byName(a, b),
    name: byName,
  };
  return [...list].sort(cmp[f.sort]);
}

/** Rarities present in the inventory, best first, for the rarity filter. */
export function raritiesIn(items: InventoryItem[]): string[] {
  return [...new Set(items.map((i) => i.skin.rarity.name).filter(Boolean))].sort((a, b) => rarityRank(a) - rarityRank(b));
}

export const MAX_COMPARE = 4;

/** Adds or removes an item from the compare selection (at most four). */
export function toggleCompare(selected: string[], assetId: string): string[] {
  if (selected.includes(assetId)) return selected.filter((id) => id !== assetId);
  return selected.length >= MAX_COMPARE ? selected : [...selected, assetId];
}
