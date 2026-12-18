import { describe, expect, it } from "vitest";
import { ALL_SLOTS, GROUPS, SLOTS, itemFits, skinFits, weaponSides, type Side } from "./slots";
import { sampleSkins } from "../../mocks/catalog";
import { sampleInventory } from "../../mocks/sampleData";
import type { InventoryItem } from "../../services/types";

const count = (side: Side, group: string) => SLOTS[side].filter((s) => s.group === group).length;

describe("CS2 loadout slot rules", () => {
  it("has the CS2 slot layout on both sides", () => {
    for (const side of ["T", "CT"] as Side[]) {
      expect(count(side, "Starting pistol")).toBe(1);
      expect(count(side, "Pistols")).toBe(4);
      expect(count(side, "Mid-tier")).toBe(5);
      expect(count(side, "Rifles")).toBe(5);
      expect(count(side, "Melee")).toBe(1);
      expect(count(side, "Gloves")).toBe(1);
      expect(count(side, "Agent")).toBe(1);
    }
    expect(GROUPS).toHaveLength(7);
    expect(new Set(ALL_SLOTS.map((s) => s.id)).size).toBe(ALL_SLOTS.length);
  });

  it("keeps side-exclusive weapons on their side", () => {
    const tOnly = ["ak47", "galilar", "sg556", "g3sg1", "mac10", "tec9", "glock", "sawedoff"];
    const ctOnly = ["m4a1", "m4a1_silencer", "famas", "aug", "scar20", "mp9", "fiveseven", "usp_silencer", "hkp2000", "mag7"];
    for (const w of tOnly) expect(weaponSides(`weapon_${w}`)).toEqual(["T"]);
    for (const w of ctOnly) expect(weaponSides(`weapon_${w}`)).toEqual(["CT"]);
  });

  it("puts shared weapons on both sides", () => {
    for (const w of ["p250", "deagle", "revolver", "elite", "cz75a", "mp7", "mp5sd", "ump45", "p90", "bizon", "nova", "xm1014", "m249", "negev", "ssg08", "awp"]) {
      expect(weaponSides(`weapon_${w}`)).toEqual(["T", "CT"]);
    }
  });

  it("lists every weapon at most once per side", () => {
    for (const side of ["T", "CT"] as Side[]) {
      const ids = SLOTS[side].flatMap((s) => s.weapons ?? []);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("matches skins to slots by weapon or category", () => {
    const ak = sampleSkins.find((s) => s.name === "AK-47 | Redline")!;
    const knife = sampleSkins.find((s) => s.category === "Knives")!;
    const tRifle = SLOTS.T.find((s) => s.id === "t-r2")!;
    const ctRifle = SLOTS.CT.find((s) => s.id === "ct-r2")!;
    expect(skinFits(tRifle, ak)).toBe(true);
    expect(skinFits(ctRifle, ak)).toBe(false);
    expect(skinFits(SLOTS.T.find((s) => s.id === "t-knife")!, knife)).toBe(true);
    expect(skinFits(SLOTS.CT.find((s) => s.id === "ct-knife")!, knife)).toBe(true);
    expect(skinFits(SLOTS.T.find((s) => s.agent)!, ak)).toBe(false);
  });

  it("only accepts agents of the matching side in agent slots", () => {
    const base = sampleInventory[0];
    const agent = (team: string | null): InventoryItem => ({ ...base, itemType: "Superior Agent", team, skin: { ...base.skin, category: "Other", weaponId: "" } });
    const tAgent = SLOTS.T.find((s) => s.agent)!;
    const ctAgent = SLOTS.CT.find((s) => s.agent)!;
    expect(itemFits(tAgent, agent("Terrorist"))).toBe(true);
    expect(itemFits(ctAgent, agent("Terrorist"))).toBe(false);
    expect(itemFits(ctAgent, agent("Counter-Terrorist"))).toBe(true);
    expect(itemFits(tAgent, agent(null))).toBe(true);
    expect(itemFits(tAgent, base)).toBe(false);
  });
});
