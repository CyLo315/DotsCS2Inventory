import { describe, expect, it } from "vitest";
import { compareLoadouts, resolvePick, summarize, type Resolved } from "./budget";
import { slotById } from "./slots";
import { sampleSkins } from "../../mocks/catalog";
import { sampleInventory, samplePrice } from "../../mocks/sampleData";
import type { LoadoutState, MarketListing } from "../../services/types";

const ak = sampleSkins.find((s) => s.name === "AK-47 | Redline")!;
const awp = sampleSkins.find((s) => s.name === "AWP | Asiimov")!;
const listing = (skinId: string, amount: number): MarketListing => ({
  id: `l-${skinId}`,
  skin: sampleSkins.find((s) => s.id === skinId)!,
  wear: "Field-Tested",
  float: null,
  paintSeed: null,
  stattrak: false,
  stickers: [],
  price: samplePrice(amount, "CSFloat", "listing", 5),
});
const prices: Record<string, number> = { [ak.id]: 30, [awp.id]: 120 };
const cheapest = (id: string) => (prices[id] ? listing(id, prices[id]) : null);
const owned = { ...sampleInventory[0], prices: { ...sampleInventory[0].prices, csfloat: samplePrice(500, "CSFloat", "lowest listing", 1) } };

const state = (over: Partial<LoadoutState> = {}): LoadoutState => ({
  id: 1,
  name: "Main",
  budgetCents: 10000,
  initialized: true,
  picks: {},
  slotBudgets: {},
  ...over,
});

const resolveAll = (s: LoadoutState) =>
  Object.fromEntries(Object.entries(s.picks).map(([slotId, p]) => [slotId, resolvePick(slotById(slotId)!, p, [owned], sampleSkins, cheapest)]));

describe("loadout budgets", () => {
  it("separates owned value from purchases and tracks the budget", () => {
    const s = state({
      picks: { "t-knife": { kind: "owned", assetId: owned.assetId }, "t-r2": { kind: "market", skinId: ak.id }, "t-r5": { kind: "market", skinId: awp.id } },
    });
    const sum = summarize(s, resolveAll(s));
    expect(sum.ownedValue).toBe(500);
    expect(sum.toBuyCost).toBe(150);
    expect(sum.totalValue).toBe(650);
    expect(sum.remaining).toBe(-50);
    expect(sum.overBudget).toBe(true);
    expect(sum.missing.map((m) => [m.resolved.skin.name, m.cumulative, m.withinBudget])).toEqual([
      ["AK-47 | Redline", 30, true],
      ["AWP | Asiimov", 150, false],
    ]);
  });

  it("flags slots that exceed their own budget", () => {
    const s = state({ picks: { "t-r5": { kind: "market", skinId: awp.id } }, slotBudgets: { "t-r5": 20000, "t-r2": 100 } });
    expect(summarize(s, resolveAll(s)).slotOverBudget).toEqual({});
    const tight = { ...s, slotBudgets: { "t-r5": 5000 } };
    expect(summarize(tight, resolveAll(tight)).slotOverBudget).toEqual({ "t-r5": { limit: 50, cost: 120 } });
  });

  it("keeps ownership flags straight and ignores items no longer owned", () => {
    const s = state({ picks: { "t-knife": { kind: "owned", assetId: owned.assetId }, "ct-knife": { kind: "owned", assetId: "gone" } } });
    const r = resolveAll(s);
    expect(r["t-knife"]?.owned).toBe(true);
    expect(r["ct-knife"]).toBeNull();
    expect(resolvePick(slotById("t-r2")!, { kind: "market", skinId: ak.id }, [], sampleSkins, cheapest)?.owned).toBe(false);
  });

  it("can limit the summary to one side", () => {
    const s = state({ picks: { "t-r2": { kind: "market", skinId: ak.id }, "ct-r5": { kind: "market", skinId: awp.id } } });
    expect(summarize(s, resolveAll(s), ["T"]).toBuyCost).toBe(30);
    expect(summarize(s, resolveAll(s), ["CT"]).toBuyCost).toBe(120);
  });
});

describe("loadout comparison", () => {
  it("marks equal and different slots", () => {
    const a = state({ picks: { "t-r2": { kind: "market", skinId: ak.id }, "t-r5": { kind: "market", skinId: awp.id } } });
    const b = state({ id: 2, picks: { "t-r2": { kind: "market", skinId: ak.id } } });
    const rows = compareLoadouts(resolveAll(a), resolveAll(b), "T");
    const row = (id: string) => rows.find((r) => r.slot.id === id)!;
    expect(row("t-r2").same).toBe(true);
    expect(row("t-r5").same).toBe(false);
    expect((row("t-r5").left as Resolved).skin.name).toBe("AWP | Asiimov");
    expect(row("t-r5").right).toBeNull();
    expect(row("t-start").same).toBe(true);
    expect(rows.every((r) => r.slot.side === "T")).toBe(true);
  });
});
