import { describe, expect, it } from "vitest";
import { MAX_STICKERS, moveSlot, slotPositions } from "./SkinWorkshop";

describe("sticker slot rules", () => {
  it("gives every weapon shape five approximate positions inside the art box", () => {
    for (const s of [
      { category: "Rifles" as const, weaponId: "weapon_ak47" },
      { category: "Rifles" as const, weaponId: "weapon_awp" },
      { category: "Pistols" as const, weaponId: "weapon_glock" },
      { category: "SMGs" as const, weaponId: "weapon_mac10" },
      { category: "Heavy" as const, weaponId: "weapon_nova" },
    ]) {
      const pos = slotPositions(s);
      expect(pos).toHaveLength(MAX_STICKERS);
      for (const p of pos) {
        expect(p.left).toBeGreaterThan(0);
        expect(p.left).toBeLessThan(100);
        expect(p.top).toBeGreaterThan(0);
        expect(p.top).toBeLessThan(100);
      }
    }
    expect(slotPositions({ category: "Rifles", weaponId: "weapon_awp" })).not.toEqual(slotPositions({ category: "Rifles", weaponId: "weapon_ak47" }));
  });

  it("moves stickers between neighbouring slots and keeps the ends fixed", () => {
    const s = ["a", null, "c", null, "e"];
    expect(moveSlot(s, 0, 1)).toEqual([null, "a", "c", null, "e"]);
    expect(moveSlot(s, 2, -1)).toEqual(["a", "c", null, null, "e"]);
    expect(moveSlot(s, 0, -1)).toBe(s);
    expect(moveSlot(s, 4, 1)).toBe(s);
  });
});
