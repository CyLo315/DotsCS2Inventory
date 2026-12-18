import { describe, expect, it } from "vitest";
import { applyFilters, DEFAULT_FILTERS } from "./filters";
import { toInventoryItem } from "../../services/inventory";
import type { SteamItem } from "../../services/types";

const steamItem = (i: number): SteamItem => ({
  assetId: String(40000000000 + i),
  classId: `c${i}`,
  name: `AK-47 | Test ${i}`,
  marketHashName: `AK-47 | Test ${i} (Field-Tested)`,
  itemType: "Classified Rifle",
  typeTag: "Rifle",
  weapon: "AK-47",
  exterior: "Field-Tested",
  rarity: { name: "Classified", color: "#d32ce6" },
  quality: null,
  stattrak: i % 3 === 0,
  souvenir: false,
  image: null,
  tradable: i % 7 !== 0,
  marketable: true,
  stickers: i % 2 ? [{ name: `Test ${i}`, image: null, kind: "sticker" }] : [],
  inspectLink: null,
  float: (i % 1000) / 1000,
  paintSeed: i % 1000,
  paintIndex: null,
  floatSource: "steam",
  kills: null,
  nameTag: null,
  catalog: null,
});

describe("large inventory (synthetic 1000 items)", () => {
  it("maps, filters and sorts quickly", () => {
    const raw = Array.from({ length: 1000 }, (_, i) => steamItem(i));
    const t0 = performance.now();
    const items = raw.map(toInventoryItem);
    const t1 = performance.now();
    const a = applyFilters(items, { ...DEFAULT_FILTERS, query: "test 9", stattrak: true, sort: "float-asc" });
    const b = applyFilters(items, { ...DEFAULT_FILTERS, sort: "name" });
    const t2 = performance.now();
    expect(items).toHaveLength(1000);
    expect(b).toHaveLength(1000);
    expect(a.every((x) => x.stattrak)).toBe(true);
    expect(t1 - t0).toBeLessThan(200);
    expect(t2 - t1).toBeLessThan(200);
  });
});
