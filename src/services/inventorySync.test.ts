import { describe, expect, it } from "vitest";
import { describeDiff, diffInventory } from "./inventorySync";
import { sampleInventory } from "../mocks/sampleData";

describe("inventory sync", () => {
  const [a, b, c] = sampleInventory;

  it("finds added and removed items by asset ID", () => {
    const d = diffInventory([a, b], [b, c]);
    expect(d.added.map((i) => i.assetId)).toEqual([c.assetId]);
    expect(d.removed.map((i) => i.assetId)).toEqual([a.assetId]);
  });

  it("reports no changes for the same items in another order", () => {
    const d = diffInventory([a, b, c], [c, a, b]);
    expect([d.added.length, d.removed.length]).toEqual([0, 0]);
    expect(describeDiff(d)).toBe("no changes");
  });

  it("describes changes in plain words", () => {
    expect(describeDiff({ added: [1, 2], removed: [3] })).toBe("2 new, 1 removed");
    expect(describeDiff({ added: [], removed: [3] })).toBe("1 removed");
  });
});
