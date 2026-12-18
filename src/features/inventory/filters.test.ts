import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, applyFilters, raritiesIn, restoreFilters, toggleCompare, type InventoryFilters } from "./filters";
import { sampleInventory } from "../../mocks/sampleData";
import type { InventoryItem } from "../../services/types";

const base = sampleInventory[0];
const item = (over: Partial<InventoryItem> & { name?: string; category?: InventoryItem["skin"]["category"]; rarity?: string; price?: number }): InventoryItem => ({
  ...base,
  ...over,
  skin: { ...base.skin, name: over.name ?? base.skin.name, category: over.category ?? base.skin.category, rarity: { name: over.rarity ?? "Covert", color: "#eb4b4b" } },
  marketHashName: over.marketHashName ?? over.name ?? base.marketHashName,
  prices: { ...base.prices, csfloat: { ...base.prices.csfloat!, amount: over.price ?? 1 } },
});

const items = [
  item({ assetId: "1", name: "AK-47 | Redline", category: "Rifles", rarity: "Classified", wear: "Field-Tested", float: 0.2, stattrak: true, price: 30, tradable: true }),
  item({ assetId: "2", name: "AWP | Asiimov", category: "Rifles", rarity: "Covert", wear: "Battle-Scarred", float: 0.6, souvenir: true, price: 120, tradable: false }),
  item({ assetId: "3", name: "Kilowatt Case", category: "Other", rarity: "Base Grade", wear: null, float: null, price: 1.8, tradable: true, stickers: [] }),
  item({ assetId: "4", name: "Glock-18 | Fade", category: "Pistols", rarity: "Restricted", wear: "Factory New", float: 0.01, price: 900, tradable: true, collection: "The Assault Collection" }),
];
const run = (f: Partial<InventoryFilters>) => applyFilters(items, { ...DEFAULT_FILTERS, ...f }).map((i) => i.assetId);

describe("inventory filters", () => {
  it("filters by category, exterior, rarity, StatTrak, Souvenir and tradability", () => {
    expect(run({ category: "Rifles" }).sort()).toEqual(["1", "2"]);
    expect(run({ wear: "Factory New" })).toEqual(["4"]);
    expect(run({ rarity: "Covert" })).toEqual(["2"]);
    expect(run({ stattrak: true })).toEqual(["1"]);
    expect(run({ souvenir: true })).toEqual(["2"]);
    expect(run({ tradable: "hold" })).toEqual(["2"]);
    expect(run({ tradable: "tradable" }).sort()).toEqual(["1", "3", "4"]);
  });

  it("searches names and collections", () => {
    expect(run({ query: "asiimov" })).toEqual(["2"]);
    expect(run({ query: "assault" })).toEqual(["4"]);
  });

  it("sorts by price, float (no float last), category and rarity", () => {
    expect(run({ sort: "value-desc" })).toEqual(["4", "2", "1", "3"]);
    expect(run({ sort: "value-asc" })).toEqual(["3", "1", "2", "4"]);
    expect(run({ sort: "float-asc" })).toEqual(["4", "1", "2", "3"]);
    expect(run({ sort: "float-desc" })).toEqual(["2", "1", "4", "3"]);
    expect(run({ sort: "category" })).toEqual(["1", "2", "4", "3"]);
    expect(run({ sort: "rarity" })).toEqual(["2", "1", "4", "3"]);
  });

  it("lists rarities best first", () => {
    expect(raritiesIn(items)).toEqual(["Covert", "Classified", "Restricted", "Base Grade"]);
  });

  it("restores saved filters safely", () => {
    expect(restoreFilters(null)).toEqual(DEFAULT_FILTERS);
    const r = restoreFilters({ view: "list", sort: "name", stattrak: "yes" as unknown as boolean, bogus: 1 } as Partial<InventoryFilters>);
    expect(r.view).toBe("list");
    expect(r.sort).toBe("name");
    expect(r.stattrak).toBe(false);
    expect("bogus" in r).toBe(false);
  });

  it("limits compare to four items", () => {
    let sel: string[] = [];
    for (const id of ["a", "b", "c", "d", "e"]) sel = toggleCompare(sel, id);
    expect(sel).toEqual(["a", "b", "c", "d"]);
    expect(toggleCompare(sel, "b")).toEqual(["a", "c", "d"]);
  });
});
