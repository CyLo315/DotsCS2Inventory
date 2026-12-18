import { describe, expect, it } from "vitest";
import { WEIGHTS, ciede2000, colorFamily, colorName, finishFit, finishOf, passesFilters, rank, scoreCandidate, themesOf, type Base, type PaletteColor } from "./engine";
import type { CatalogSkin } from "../../services/types";

const col = (l: number, a: number, b: number, share: number, hex = "#000000"): PaletteColor => ({ l, a, b, share, hex });
const skin = (name: string, pattern: string, category: CatalogSkin["category"] = "Rifles"): CatalogSkin => ({
  id: name,
  name,
  weaponId: "weapon_ak47",
  weaponName: name.split(" | ")[0],
  category,
  pattern,
  rarity: { name: "Covert", color: "#eb4b4b" },
  minFloat: 0,
  maxFloat: 1,
  stattrak: true,
  team: "both",
  image: "",
});

const DEEP_BLUE = col(30, 20, -60, 1);
const AMBER = col(70, 20, 70, 1);
const RED = col(45, 65, 45, 1);
const GREY = col(55, 0, 2, 1);

const base: Base = {
  knife: { skin: skin("★ Karambit | Doppler", "Doppler", "Knives"), palette: [{ ...DEEP_BLUE, share: 0.7 }, { ...col(15, 2, -5, 0.3) }] },
  gloves: { skin: skin("★ Sport Gloves | Vice", "Vice", "Gloves"), palette: [{ ...col(60, 60, -10, 0.6) }, { ...col(70, -30, -20, 0.4) }] },
};

describe("colour maths", () => {
  it("matches CIEDE2000 reference pairs", () => {
    expect(ciede2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(ciede2000([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 3);
    expect(ciede2000([50, 2.5, 0], [50, 0, -2.5])).toBeCloseTo(4.3065, 3);
  });

  it("names colours plainly", () => {
    expect(colorName(DEEP_BLUE)).toBe("deep blue");
    expect(colorFamily(AMBER)).toBe("gold");
    expect(colorFamily(RED)).toBe("red");
    expect(colorName(GREY)).toBe("grey");
    expect(colorName(col(10, 1, 1, 1))).toBe("black");
  });
});

describe("tags", () => {
  it("assigns finish families and themes", () => {
    expect(finishOf(skin("★ Karambit | Doppler", "Doppler"))).toBe("gem");
    expect(finishOf(skin("AK-47 | Safari Mesh", "Safari Mesh"))).toBe("camo");
    expect(finishOf(skin("AK-47 | Asiimov", "Asiimov"))).toBe("graphic");
    expect(themesOf(skin("AK-47 | Safari Mesh", "Safari Mesh"))).toContain("military");
    expect(themesOf(skin("M4A1-S | Printstream", "Printstream"))).toEqual(expect.arrayContaining(["clean", "futuristic"]));
    expect(finishFit("gem", "gem")).toBe(1);
    expect(finishFit("gem", "fade")).toBe(finishFit("fade", "gem"));
    expect(finishFit("camo", "graphic")).toBeLessThan(finishFit("gem", "fade"));
  });
});

describe("scoring", () => {
  const blue = { skin: skin("AK-47 | Blue Laminate", "Blue Laminate"), palette: [{ ...DEEP_BLUE, share: 0.8 }, { ...col(20, 0, 0, 0.2) }] };
  const orange = { skin: skin("AK-47 | Orange Thing", "Orange Thing"), palette: [{ ...AMBER, share: 0.9 }, { ...col(20, 0, 0, 0.1) }] };

  it("is deterministic and between 0 and 100", () => {
    const a = scoreCandidate(blue.skin, blue.palette, base, "match");
    const b = scoreCandidate(blue.skin, blue.palette, base, "match");
    expect(a).toEqual(b);
    expect(a.score).toBeGreaterThanOrEqual(0);
    expect(a.score).toBeLessThanOrEqual(100);
    expect(a.details.reduce((s, d) => s + d.max, 0)).toBe(100);
    expect(Object.values(WEIGHTS).reduce((s, w) => s + w, 0)).toBeCloseTo(1, 10);
  });

  it("prefers shared colours in Match mode and opposite hues in Contrast mode", () => {
    const matchBlue = scoreCandidate(blue.skin, blue.palette, base, "match");
    const matchOrange = scoreCandidate(orange.skin, orange.palette, base, "match");
    expect(matchBlue.score).toBeGreaterThan(matchOrange.score);
    const contrastBlue = scoreCandidate(blue.skin, blue.palette, base, "contrast");
    const contrastOrange = scoreCandidate(orange.skin, orange.palette, base, "contrast");
    expect(contrastOrange.parts.harmony).toBeGreaterThan(contrastBlue.parts.harmony);
  });

  it("explains the score in plain words", () => {
    const r = scoreCandidate(blue.skin, blue.palette, base, "match");
    expect(r.explanation).toMatch(/Shares the deep blue of the Doppler Karambit/);
    expect(r.details.map((d) => d.part)).toEqual(["harmony", "shared", "finish", "theme"]);
    const c = scoreCandidate(orange.skin, orange.palette, base, "contrast");
    expect(c.details[0].text).toMatch(/contrasts with the/);
  });

  it("treats neutral skins as safe in Match mode", () => {
    const grey = scoreCandidate(skin("AK-47 | Grey", "Grey"), [GREY], base, "match");
    expect(grey.parts.harmony).toBe(0.55);
    expect(grey.details[0].text).toMatch(/neutral/);
  });

  it("ranks a real colour match above a grey skin that only shares the knife's grey", () => {
    const withGrey: Base = { knife: { ...base.knife!, palette: [{ ...DEEP_BLUE, share: 0.5 }, { ...GREY, share: 0.5 }] }, gloves: base.gloves };
    const greySkin = { skin: skin("AK-47 | Plain", "Plain"), palette: [{ ...GREY, share: 1 }] };
    const blueSkin = { skin: skin("AK-47 | Blue Laminate", "Blue Laminate"), palette: [{ ...DEEP_BLUE, share: 0.6 }, { ...GREY, share: 0.4 }] };
    const g = scoreCandidate(greySkin.skin, greySkin.palette, withGrey, "match");
    const b = scoreCandidate(blueSkin.skin, blueSkin.palette, withGrey, "match");
    expect(b.score).toBeGreaterThan(g.score);
    expect(b.explanation).toMatch(/^Shares the deep blue/);
  });

  it("filters by colour and theme and ranks stably", () => {
    expect(passesFilters(blue.skin, blue.palette, { colors: ["blue"], themes: [] })).toBe(true);
    expect(passesFilters(orange.skin, orange.palette, { colors: ["blue"], themes: [] })).toBe(false);
    const ranked = rank([orange, blue, { skin: skin("AK-47 | Unanalysed", "x"), palette: [] }], base, "match", { colors: [], themes: [] });
    expect(ranked.map((r) => r.skin.name)).toEqual(["AK-47 | Blue Laminate", "AK-47 | Orange Thing"]);
  });
});

describe("colour families of sRGB primaries", () => {
  // Lab values of pure sRGB colours (D65).
  it.each([
    ["red", [53.2, 80.1, 67.2]],
    ["orange", [67.1, 42.8, 74.0]],
    ["gold", [97.1, -21.6, 94.5]],
    ["green", [87.7, -86.2, 83.2]],
    ["teal", [91.1, -48.1, -14.1]],
    ["blue", [32.3, 79.2, -107.9]],
    ["purple", [60.3, 98.2, -60.8]],
  ])("%s", (family, [l, a, b]) => {
    expect(colorFamily({ l, a, b, share: 1, hex: "" })).toBe(family);
  });
});
