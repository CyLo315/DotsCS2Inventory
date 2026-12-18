// SAMPLE DATA. Real CS2 item names and images from ByMykel/CSGO-API, trimmed to a curated subset.
import skinsJson from "./data/skins.json";
import stickersJson from "./data/stickers.json";
import type { CatalogSkin, Sticker, Wear } from "../services/types";
import { WEARS } from "../services/types";
import { createRng, hashString } from "./random";

export const sampleSkins = skinsJson as CatalogSkin[];
export const sampleStickers = stickersJson as Sticker[];

export function wearForFloat(f: number): Wear {
  if (f < 0.07) return "Factory New";
  if (f < 0.15) return "Minimal Wear";
  if (f < 0.38) return "Field-Tested";
  if (f < 0.45) return "Well-Worn";
  return "Battle-Scarred";
}

export const WEAR_RANGES: Record<Wear, [number, number]> = {
  "Factory New": [0, 0.07],
  "Minimal Wear": [0.07, 0.15],
  "Field-Tested": [0.15, 0.38],
  "Well-Worn": [0.38, 0.45],
  "Battle-Scarred": [0.45, 1],
};

/** Wears a skin can actually drop in, given its float cap. */
export function availableWears(skin: CatalogSkin): Wear[] {
  return WEARS.filter((w) => {
    const [lo, hi] = WEAR_RANGES[w];
    return skin.minFloat < hi && skin.maxFloat > lo;
  });
}

// Rough sample anchors so famous skins look plausible. Not market data.
const ANCHORS: Record<string, number> = {
  "AWP | Dragon Lore": 9800,
  "M4A4 | Howl": 4300,
  "AK-47 | Fire Serpent": 980,
  "AK-47 | Redline": 28,
  "AK-47 | Asiimov": 95,
  "AK-47 | Vulcan": 240,
  "AWP | Asiimov": 120,
  "AWP | Lightning Strike": 410,
  "SSG 08 | Dragonfire": 64,
  "Glock-18 | Fade": 1450,
  "Desert Eagle | Blaze": 620,
  "USP-S | Kill Confirmed": 88,
  "M4A1-S | Printstream": 190,
  "Desert Eagle | Printstream": 74,
};

const RARITY_BASE: Record<string, number> = {
  "Consumer Grade": 0.08,
  "Industrial Grade": 0.2,
  "Mil-Spec Grade": 0.9,
  Restricted: 4,
  Classified: 18,
  Covert: 55,
  Contraband: 4300,
  Extraordinary: 420,
};

const WEAR_MULT: Record<Wear, number> = {
  "Factory New": 1.6,
  "Minimal Wear": 1.15,
  "Field-Tested": 1,
  "Well-Worn": 0.85,
  "Battle-Scarred": 0.75,
};

/** Deterministic sample price in USD for a skin/wear/StatTrak combination. */
export function sampleBasePrice(skin: CatalogSkin, wear: Wear, stattrak: boolean): number {
  const rng = createRng(hashString(skin.id));
  let base = ANCHORS[skin.name] ?? (RARITY_BASE[skin.rarity.name] ?? 2) * rng.range(0.6, 2.2);
  if (skin.category === "Knives") base = Math.max(base, rng.range(380, 1900));
  if (skin.category === "Gloves") base = Math.max(base, rng.range(260, 1400));
  const price = base * WEAR_MULT[wear] * (stattrak ? 1.55 : 1);
  return Math.round(price * 100) / 100;
}

export function sampleStickerPrice(sticker: Sticker): number {
  const rng = createRng(hashString(sticker.id));
  if (/Katowice 2014/.test(sticker.name) && /Holo/.test(sticker.name)) return Math.round(rng.range(900, 4200));
  if (/Crown \(Foil\)/.test(sticker.name)) return 1150;
  if (/Howling Dawn/.test(sticker.name)) return 690;
  if (/Foil|Gold/.test(sticker.name)) return Math.round(rng.range(4, 60) * 100) / 100;
  if (/Holo/.test(sticker.name)) return Math.round(rng.range(1.5, 35) * 100) / 100;
  return Math.round(rng.range(0.1, 4) * 100) / 100;
}
