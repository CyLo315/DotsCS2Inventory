// Pure helpers for the Combo Finder (knife + gloves with chosen wear and pattern).
import type { CatalogSkin, Wear } from "../../services/types";
import { WEAR_RANGES, wearForFloat } from "../../mocks/catalog";
import { wearsFor } from "../../services/prices";

export type Piece = { skin: CatalogSkin; float: number; seed: number };

export const WEAR_SHORT: Record<Wear, string> = {
  "Factory New": "FN",
  "Minimal Wear": "MW",
  "Field-Tested": "FT",
  "Well-Worn": "WW",
  "Battle-Scarred": "BS",
};

/** "Doppler · Phase 2", "Case Hardened", "Vanilla" for ★ items without a finish. */
export function finishLabel(skin: CatalogSkin): string {
  const finish = skin.name.split(" | ")[1] ?? "Vanilla";
  return skin.phase ? `${finish} · ${skin.phase}` : finish;
}

/** Knife or glove type ("Karambit", "Sport Gloves") without the ★. */
export const typeOf = (skin: CatalogSkin) => skin.weaponName || skin.name.replace(/^★ /, "").split(" | ")[0];

export function typesIn(skins: CatalogSkin[]): string[] {
  return [...new Set(skins.map(typeOf))].sort((a, b) => a.localeCompare(b));
}

export const clampFloat = (f: number, skin: CatalogSkin) => Math.min(skin.maxFloat, Math.max(skin.minFloat, f));

export const wearOf = (f: number): Wear => wearForFloat(f);

/** A float in the middle of the wear's range, limited to what this skin can have. */
export function floatForWear(wear: Wear, skin: CatalogSkin): number {
  const [lo, hi] = WEAR_RANGES[wear];
  const a = Math.max(lo, skin.minFloat);
  const b = Math.min(hi, skin.maxFloat);
  return Math.round(((a + b) / 2) * 10000) / 10000;
}

/** The starting float for a newly picked skin: Factory New if possible, else its lowest wear. */
export function defaultFloat(skin: CatalogSkin): number {
  const wears = wearsFor(skin);
  return wears.length ? floatForWear(wears[0], skin) : skin.minFloat;
}

/** What the pattern seed does for this finish, and what the 2D image can and cannot show. */
export function patternNote(skin: CatalogSkin): string {
  const name = skin.name.toLowerCase();
  if (skin.phase) return `This is the ${skin.phase} variant; its colours are fixed. The seed moves where the pattern sits on the model.`;
  if (name.includes("case hardened")) return "The seed decides how much blue and gold shows (blue gems are specific seeds). The image shows one standard pattern.";
  if (name.includes("marble fade")) return "The seed decides the colour layout at the tip (e.g. fire-and-ice patterns). The image shows one standard pattern.";
  if (name.includes("fade")) return "The seed decides how much of the fade is visible. The image shows one standard pattern.";
  if (name.includes("crimson web")) return "The seed decides where the webs land (centred webs are sought after). The image shows one standard pattern.";
  if (!name.includes(" | ")) return "Vanilla items have no paint, so float and seed do not change the look.";
  return "The seed shifts where the pattern sits on the model. The image shows one standard pattern.";
}

/** Pick one entry with an injectable random source (for tests). */
export const pickRandom = <T,>(list: T[], rand: () => number = Math.random): T | undefined => list[Math.floor(rand() * list.length)];
