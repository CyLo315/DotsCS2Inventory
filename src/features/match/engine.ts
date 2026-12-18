// Skin matching engine: scores candidate skins against a knife + gloves base using measured colours
// and fixed rules (no AI guesses). Method documented in docs/MATCHING.md.
import type { CatalogSkin } from "../../services/types";

export type PaletteColor = { l: number; a: number; b: number; hex: string; share: number };
export type Mode = "match" | "contrast";

/** Score weights (sum 1). Change here only. */
export const WEIGHTS = { harmony: 0.4, shared: 0.25, finish: 0.2, theme: 0.15 } as const;

// ---------- Colour maths ----------

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** CIEDE2000 colour difference (Sharma, Wu, Dalal 2005). */
export function ciede2000(c1: PaletteColor | [number, number, number], c2: PaletteColor | [number, number, number]): number {
  const [l1, a1, b1] = Array.isArray(c1) ? c1 : [c1.l, c1.a, c1.b];
  const [l2, a2, b2] = Array.isArray(c2) ? c2 : [c2.l, c2.a, c2.b];
  const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
  const a1p = (1 + g) * a1;
  const a2p = (1 + g) * a2;
  const c1p = Math.hypot(a1p, b1);
  const c2p = Math.hypot(a2p, b2);
  const hue = (b: number, a: number) => (b === 0 && a === 0 ? 0 : (deg(Math.atan2(b, a)) + 360) % 360);
  const h1p = hue(b1, a1p);
  const h2p = hue(b2, a2p);
  const dl = l2 - l1;
  const dc = c2p - c1p;
  let dh = 0;
  if (c1p * c2p !== 0) {
    dh = h2p - h1p;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(c1p * c2p) * Math.sin(rad(dh) / 2);
  const lBar = (l1 + l2) / 2;
  const cBarP = (c1p + c2p) / 2;
  let hBar = h1p + h2p;
  if (c1p * c2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hBar = (h1p + h2p) / 2;
    else hBar = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
  }
  const t = 1 - 0.17 * Math.cos(rad(hBar - 30)) + 0.24 * Math.cos(rad(2 * hBar)) + 0.32 * Math.cos(rad(3 * hBar + 6)) - 0.2 * Math.cos(rad(4 * hBar - 63));
  const dTheta = 30 * Math.exp(-(((hBar - 275) / 25) ** 2));
  const rc = 2 * Math.sqrt(cBarP ** 7 / (cBarP ** 7 + 25 ** 7));
  const sl = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2);
  const sc = 1 + 0.045 * cBarP;
  const sh = 1 + 0.015 * cBarP * t;
  const rt = -Math.sin(rad(2 * dTheta)) * rc;
  return Math.sqrt((dl / sl) ** 2 + (dc / sc) ** 2 + (dH / sh) ** 2 + rt * (dc / sc) * (dH / sh));
}

export const chroma = (c: PaletteColor) => Math.hypot(c.a, c.b);
export const hueOf = (c: PaletteColor) => (deg(Math.atan2(c.b, c.a)) + 360) % 360;
const hueDistance = (x: number, y: number) => {
  const d = Math.abs(x - y) % 360;
  return d > 180 ? 360 - d : d;
};

const CHROMATIC = 15;
/** Harmony for neutral (black/grey/white) surfaces: they go with anything but add nothing. */
const NEUTRAL_HARMONY = { match: 0.55, contrast: 0.4 } as const;
/** Matching two neutrals (e.g. grey metal on both) earns less than matching real colours. */
const NEUTRAL_SHARED_FACTOR = 0.4;
const isNeutral = (c: PaletteColor) => chroma(c) < CHROMATIC;

export type ColorFamily = "red" | "orange" | "gold" | "green" | "teal" | "blue" | "purple" | "pink" | "black" | "grey" | "white";

/** Plain colour family of a Lab colour. */
export function colorFamily(c: PaletteColor): ColorFamily {
  if (chroma(c) < 12) return c.l < 28 ? "black" : c.l > 78 ? "white" : "grey";
  // CIELAB hue angles of the sRGB primaries: red ≈ 40°, orange ≈ 60°, yellow ≈ 102°, green ≈ 136°,
  // cyan ≈ 196°, blue ≈ 306°, magenta ≈ 328°. Bucket edges sit between them.
  const h = hueOf(c);
  if (h < 48 || h >= 350) return c.l > 70 ? "pink" : "red";
  if (h < 72) return "orange";
  if (h < 110) return "gold";
  if (h < 165) return "green";
  if (h < 230) return "teal";
  if (h < 315) return "blue";
  if (h < 340) return "purple";
  return "pink";
}

/** Human description, e.g. "deep blue" or "light gold". */
export function colorName(c: PaletteColor): string {
  const fam = colorFamily(c);
  if (fam === "black" || fam === "white" || fam === "grey") return fam;
  return `${c.l < 38 ? "deep " : c.l > 75 ? "light " : ""}${fam}`;
}

// ---------- Finish, pattern and theme tags ----------

export type FinishFamily = "gem" | "fade" | "case-hardened" | "classic" | "camo" | "anodized" | "graphic";
export type Theme = "neon" | "military" | "luxury" | "futuristic" | "nature" | "clean" | "anime";

/** Hand-checked tags for finishes whose names alone are misleading. */
export const TAG_TABLE: Record<string, { finish?: FinishFamily; themes?: Theme[] }> = {
  Doppler: { finish: "gem", themes: ["luxury"] },
  "Gamma Doppler": { finish: "gem", themes: ["luxury", "neon"] },
  Fade: { finish: "fade", themes: ["luxury"] },
  "Marble Fade": { finish: "fade", themes: ["luxury"] },
  "Amber Fade": { finish: "fade", themes: ["luxury"] },
  "Case Hardened": { finish: "case-hardened", themes: ["luxury"] },
  Lore: { themes: ["luxury"] },
  "Dragon Lore": { themes: ["luxury", "nature"] },
  Printstream: { themes: ["clean", "futuristic"] },
  "Black Laminate": { finish: "classic", themes: ["clean"] },
  Ultraviolet: { finish: "classic", themes: ["clean"] },
  Night: { finish: "classic", themes: ["clean"] },
  "Blue Steel": { finish: "classic", themes: ["clean"] },
  Stained: { finish: "classic" },
  "Crimson Web": { finish: "classic" },
  Slaughter: { finish: "classic" },
  "Tiger Tooth": { finish: "anodized", themes: ["luxury"] },
  Damascus: { finish: "classic" },
  Autotronic: { themes: ["futuristic"] },
  Asiimov: { themes: ["futuristic", "clean"] },
  "Neo-Noir": { themes: ["futuristic", "neon"] },
  "Hyper Beast": { themes: ["neon", "nature"] },
  Vulcan: { themes: ["futuristic"] },
  "Fire Serpent": { themes: ["nature"] },
  "Water Elemental": { themes: ["nature"] },
  "Akihabara Accept": { themes: ["anime"] },
  "Kami": { themes: ["anime"] },
};

const FINISH_RULES: [RegExp, FinishFamily][] = [
  [/Doppler|Emerald|Ruby|Sapphire|Black Pearl/i, "gem"],
  [/Fade/i, "fade"],
  [/Case Hardened|Heat Treated/i, "case-hardened"],
  [/DDPAT|Camo|Mesh|Forest|Boreal|Urban|Safari|Desert|Woodland|Jungle|Army|Predator|Sand Dune|Contractor|Groundwater|Spruce/i, "camo"],
  [/Anodized|Candy Apple|Bright Water|Tiger Tooth|Pinstripe/i, "anodized"],
  [/Crimson Web|Slaughter|Damascus|Night|Ultraviolet|Stained|Rust Coat|Scorched|Blue Steel|Vanilla|Black Laminate|Freehand/i, "classic"],
];

const THEME_RULES: [RegExp, Theme][] = [
  [/Neon|Hyper|Fever|Cyrex|Vapor|Synth|Glow|Radiant/i, "neon"],
  [/DDPAT|Camo|Army|Safari|Forest|Urban|Desert|Woodland|Jungle|Predator|Tactical|Contractor/i, "military"],
  [/Gold|Gilded|Lore|Royal|Emperor|King|Queen|Crown|Doppler|Fade|Imperial|Empress/i, "luxury"],
  [/Asiimov|Cyrex|Vulcan|Mecha|Neo|Printstream|Cyber|Mainframe|Nitro|Turbo|Hypnotic/i, "futuristic"],
  [/Fire|Water|Elemental|Serpent|Dragon|Beast|Tiger|Wild|Jungle|Wolf|Snake|Koi|Bloom|Flower/i, "nature"],
  [/Printstream|Laminate|Night|Ultraviolet|Steel|Minimal|Monochrome|Whiteout|Arctic/i, "clean"],
  [/Akihabara|Kami|Chatterbox|Cartoon|Sugar|Anime|Manga|Chibi/i, "anime"],
];

export function finishOf(skin: Pick<CatalogSkin, "pattern" | "name">): FinishFamily {
  const pattern = skin.pattern || skin.name.split(" | ")[1] || "";
  const exact = TAG_TABLE[pattern]?.finish;
  if (exact) return exact;
  return FINISH_RULES.find(([re]) => re.test(pattern))?.[1] ?? "graphic";
}

export function themesOf(skin: Pick<CatalogSkin, "pattern" | "name">): Theme[] {
  const pattern = skin.pattern || skin.name.split(" | ")[1] || "";
  const exact = TAG_TABLE[pattern]?.themes;
  const found = new Set<Theme>(exact ?? []);
  for (const [re, t] of THEME_RULES) if (re.test(pattern)) found.add(t);
  return [...found];
}

const RELATED: Partial<Record<FinishFamily, Partial<Record<FinishFamily, number>>>> = {
  gem: { fade: 0.8, anodized: 0.8, "case-hardened": 0.6, graphic: 0.55 },
  fade: { gem: 0.8, anodized: 0.7, graphic: 0.6 },
  "case-hardened": { gem: 0.6, classic: 0.6, anodized: 0.6 },
  classic: { camo: 0.7, "case-hardened": 0.6, graphic: 0.5 },
  camo: { classic: 0.7, graphic: 0.3 },
  anodized: { gem: 0.8, fade: 0.7, graphic: 0.55 },
  graphic: { fade: 0.6, gem: 0.55, anodized: 0.55, classic: 0.5, camo: 0.3 },
};

/** 0–1: how well two finish families sit together. */
export function finishFit(a: FinishFamily, b: FinishFamily): number {
  if (a === b) return 1;
  return RELATED[a]?.[b] ?? RELATED[b]?.[a] ?? 0.45;
}

// ---------- Scoring ----------

export type Base = { knife: { skin: CatalogSkin; palette: PaletteColor[] } | null; gloves: { skin: CatalogSkin; palette: PaletteColor[] } | null };

export type Parts = { harmony: number; shared: number; finish: number; theme: number };

export type ScoreResult = {
  score: number;
  parts: Parts;
  explanation: string;
  /** One line per part, in plain words. */
  details: { part: keyof Parts; points: number; max: number; text: string }[];
};

const short = (skin: CatalogSkin) => {
  const [weapon, finish] = skin.name.replace(/^★ /, "").split(" | ");
  return finish ? `${finish} ${weapon.toLowerCase().includes("gloves") || weapon.toLowerCase().includes("wraps") ? "gloves" : weapon}` : weapon;
};

type BaseColor = { color: PaletteColor; share: number; from: CatalogSkin };

function baseColors(base: Base): BaseColor[] {
  const parts = [base.knife, base.gloves].filter((x): x is NonNullable<Base["knife"]> => !!x && x.palette.length > 0);
  return parts.flatMap((p) => p.palette.map((color) => ({ color, share: color.share / parts.length, from: p.skin })));
}

/** Scores one candidate. Deterministic for the same inputs. */
export function scoreCandidate(skin: CatalogSkin, palette: PaletteColor[], base: Base, mode: Mode): ScoreResult {
  const bases = baseColors(base);

  // Shared dominant colours (CIEDE2000): each candidate colour is credited by its closest base colour.
  // Neutral-to-neutral matches count less, and the explanation prefers a real shared colour.
  let shared = 0;
  type SharedHit = { c: PaletteColor; b: BaseColor; de: number; credit: number };
  let bestShared = null as SharedHit | null;
  let bestChromaticShared = null as SharedHit | null;
  for (const c of palette) {
    let best: { b: BaseColor; de: number } | null = null;
    for (const b of bases) {
      const de = ciede2000(c, b.color);
      if (!best || de < best.de) best = { b, de };
    }
    if (best) {
      const factor = isNeutral(c) && isNeutral(best.b.color) ? NEUTRAL_SHARED_FACTOR : 1;
      const credit = c.share * Math.max(0, 1 - best.de / 35) * factor;
      shared += credit;
      const entry = { c, b: best.b, de: best.de, credit };
      if (!bestShared || credit > bestShared.credit) bestShared = entry;
      if (!isNeutral(c) && (!bestChromaticShared || credit > bestChromaticShared.credit)) bestChromaticShared = entry;
    }
  }
  if (bestChromaticShared && bestChromaticShared.de < 20 && bestShared && bestChromaticShared.credit >= bestShared.credit * 0.4) bestShared = bestChromaticShared;

  // Colour harmony on hue: similar hues for Match, complementary or triadic hues for Contrast.
  const candChrom = palette.filter((c) => chroma(c) >= CHROMATIC);
  const baseChrom = bases.filter((b) => chroma(b.color) >= CHROMATIC);
  let harmony: number;
  let bestPair: { c: PaletteColor; b: BaseColor; s: number } | null = null;
  if (!candChrom.length || !baseChrom.length) {
    // Neutral colours (black, grey, white) go with anything, but do not create contrast.
    harmony = NEUTRAL_HARMONY[mode];
  } else {
    // Each coloured area is judged against the base colour it goes with best.
    let sum = 0;
    let weight = 0;
    for (const c of candChrom) {
      let best: { b: BaseColor; s: number } | null = null;
      for (const b of baseChrom) {
        const d = hueDistance(hueOf(c), hueOf(b.color));
        const s = mode === "match" ? Math.max(0, 1 - d / 75) : Math.max(0, 1 - Math.abs(d - 180) / 45, 1 - Math.abs(d - 120) / 30);
        if (!best || s > best.s) best = { b, s };
      }
      if (!best) continue;
      sum += best.s * c.share;
      weight += c.share;
      if (!bestPair || best.s * c.share > bestPair.s * bestPair.c.share) bestPair = { c, b: best.b, s: best.s };
    }
    // Blend with the neutral value by how much of the skin is actually coloured.
    const chromShare = Math.min(1, weight);
    harmony = (weight ? sum / weight : 0) * chromShare + NEUTRAL_HARMONY[mode] * (1 - chromShare);
  }

  // Finish / pattern fit against the knife (gloves count half).
  const cf = finishOf(skin);
  const fits = [base.knife && { fit: finishFit(cf, finishOf(base.knife.skin)), w: 1, skin: base.knife.skin }, base.gloves && { fit: finishFit(cf, finishOf(base.gloves.skin)), w: 0.5, skin: base.gloves.skin }].filter(
    (x): x is { fit: number; w: number; skin: CatalogSkin } => !!x,
  );
  const finish = fits.length ? fits.reduce((s, f) => s + f.fit * f.w, 0) / fits.reduce((s, f) => s + f.w, 0) : 0.5;

  // Theme.
  const ct = themesOf(skin);
  const bt = new Set([...(base.knife ? themesOf(base.knife.skin) : []), ...(base.gloves ? themesOf(base.gloves.skin) : [])]);
  const common = ct.filter((t) => bt.has(t));
  const theme = common.length ? 1 : !ct.length || !bt.size ? 0.5 : 0.2;

  const parts: Parts = { harmony, shared, finish, theme };
  const score = Math.round(100 * (WEIGHTS.harmony * harmony + WEIGHTS.shared * shared + WEIGHTS.finish * finish + WEIGHTS.theme * theme));

  const pts = (k: keyof Parts) => Math.round(100 * WEIGHTS[k] * parts[k]);
  const harmonyText = bestPair
    ? mode === "match"
      ? `${cap(colorName(bestPair.c))} sits close in hue to the ${colorName(bestPair.b.color)} of the ${short(bestPair.b.from)}`
      : `${cap(colorName(bestPair.c))} ${bestPair.s > 0.5 ? "contrasts with" : "only loosely contrasts with"} the ${colorName(bestPair.b.color)} of the ${short(bestPair.b.from)}`
    : palette.length
      ? "Mostly neutral colours, which go with any knife and gloves"
      : "Colours not analysed yet";
  const sharedText =
    bestShared && bestShared.de < 20
      ? `Shares the ${colorName(bestShared.b.color)} of the ${short(bestShared.b.from)}`
      : "Few colours in common with the knife and gloves";
  const finishText = fits.length
    ? cf === finishOf(fits[0].skin)
      ? `Same ${cf} finish style as the knife`
      : `${cap(cf)} finish next to a ${finishOf(fits[0].skin)} knife`
    : "No knife chosen";
  const themeText = common.length ? `Same ${common[0]} theme` : ct.length ? `${cap(ct[0])} theme, different from the base` : "No clear theme";

  const lead = [sharedText, harmonyText].filter((t) => !t.startsWith("Few") && !t.startsWith("Colours not")).slice(0, 2);
  const explanation = (lead.length ? lead : [harmonyText]).map((t, i) => (i ? t.charAt(0).toLowerCase() + t.slice(1) : t)).join("; ") + ".";
  return {
    score,
    parts,
    explanation,
    details: [
      { part: "harmony", points: pts("harmony"), max: 100 * WEIGHTS.harmony, text: harmonyText },
      { part: "shared", points: pts("shared"), max: 100 * WEIGHTS.shared, text: sharedText },
      { part: "finish", points: pts("finish"), max: 100 * WEIGHTS.finish, text: finishText },
      { part: "theme", points: pts("theme"), max: 100 * WEIGHTS.theme, text: themeText },
    ],
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type Filters = { colors: ColorFamily[]; themes: Theme[] };

/** Whether a candidate passes the colour and theme filters (any of the chosen values). */
export function passesFilters(skin: CatalogSkin, palette: PaletteColor[], f: Filters): boolean {
  if (f.colors.length && !palette.filter((c) => c.share >= 0.15).some((c) => f.colors.includes(colorFamily(c)))) return false;
  if (f.themes.length && !themesOf(skin).some((t) => f.themes.includes(t))) return false;
  return true;
}

export type Ranked = { skin: CatalogSkin; palette: PaletteColor[]; result: ScoreResult };

/** Best candidates first; ties broken by name so the order is stable. */
export function rank(candidates: { skin: CatalogSkin; palette: PaletteColor[] }[], base: Base, mode: Mode, filters: Filters): Ranked[] {
  return candidates
    .filter((c) => c.palette.length && passesFilters(c.skin, c.palette, filters))
    .map((c) => ({ ...c, result: scoreCandidate(c.skin, c.palette, base, mode) }))
    .sort((a, b) => b.result.score - a.result.score || a.skin.name.localeCompare(b.skin.name));
}
