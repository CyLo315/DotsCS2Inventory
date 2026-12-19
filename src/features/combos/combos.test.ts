import { describe, expect, it } from "vitest";
import type { CatalogSkin } from "../../services/types";
import { clampFloat, defaultFloat, finishLabel, floatForWear, patternNote, pickRandom, typeOf, typesIn, wearOf } from "./combos";

const skin = (p: Partial<CatalogSkin>): CatalogSkin => ({
  id: "x", name: "★ Karambit | Doppler", weaponId: "weapon_knife_karambit", weaponName: "Karambit", category: "Knives", pattern: "Doppler",
  rarity: { name: "Covert", color: "#eb4b4b" }, minFloat: 0, maxFloat: 0.08, stattrak: true, team: "both", image: "", ...p,
});

describe("combo helpers", () => {
  it("labels finishes with their Doppler phase", () => {
    expect(finishLabel(skin({ phase: "Phase 2" }))).toBe("Doppler · Phase 2");
    expect(finishLabel(skin({ name: "★ Karambit" }))).toBe("Vanilla");
  });

  it("keeps floats inside the skin's range", () => {
    const s = skin({ minFloat: 0.06, maxFloat: 0.8 });
    expect(clampFloat(0.01, s)).toBe(0.06);
    expect(clampFloat(0.95, s)).toBe(0.8);
    expect(floatForWear("Factory New", s)).toBeCloseTo(0.065, 4);
    expect(wearOf(floatForWear("Field-Tested", s))).toBe("Field-Tested");
    expect(defaultFloat(s)).toBeCloseTo(0.065, 4);
  });

  it("lists knife types once, sorted", () => {
    expect(typesIn([skin({}), skin({ weaponName: "Bayonet" }), skin({})])).toEqual(["Bayonet", "Karambit"]);
    expect(typeOf(skin({ weaponName: "" }))).toBe("Karambit");
  });

  it("explains what the seed changes per finish", () => {
    expect(patternNote(skin({ name: "★ Karambit | Case Hardened" }))).toMatch(/blue/);
    expect(patternNote(skin({ phase: "Ruby" }))).toMatch(/Ruby/);
    expect(patternNote(skin({ name: "★ Karambit" }))).toMatch(/Vanilla/);
  });

  it("picks randomly with an injectable source", () => {
    expect(pickRandom([1, 2, 3], () => 0.99)).toBe(3);
    expect(pickRandom([], () => 0.5)).toBeUndefined();
  });
});
