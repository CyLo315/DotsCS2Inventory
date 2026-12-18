// Colour palettes for the matching engine (computed and cached by Rust).
import type { PaletteColor } from "../features/match/engine";
import { call, isTauri } from "./backend";

type Batch = { palettes: Record<string, PaletteColor[]>; failed: [string, string][]; analysedTotal: number };

export const paletteService = {
  available: () => isTauri(),
  /** Cached palettes (no network). */
  async get(ids: string[]): Promise<{ palettes: Map<string, PaletteColor[]>; analysedTotal: number }> {
    if (!isTauri() || !ids.length) return { palettes: new Map(), analysedTotal: 0 };
    const r = await call<Batch>("palettes_get", { ids });
    return { palettes: new Map(Object.entries(r.palettes)), analysedTotal: r.analysedTotal };
  },
  /**
   * Analyses skins without a palette in batches of 40 (Rust downloads one small image at a time).
   * Calls onBatch after each batch so results can appear progressively.
   */
  async analyse(
    ids: string[],
    opts: { signal?: { cancelled: boolean }; onBatch?: (done: number, total: number, found: Map<string, PaletteColor[]>) => void } = {},
  ): Promise<{ failed: [string, string][] }> {
    if (!isTauri()) return { failed: [] };
    const have = (await paletteService.get(ids)).palettes;
    const todo = ids.filter((id) => !have.has(id));
    const failed: [string, string][] = [];
    for (let i = 0; i < todo.length; i += 40) {
      if (opts.signal?.cancelled) break;
      const r = await call<Batch>("palettes_analyse", { ids: todo.slice(i, i + 40) });
      failed.push(...r.failed);
      opts.onBatch?.(Math.min(i + 40, todo.length), todo.length, new Map(Object.entries(r.palettes)));
    }
    return { failed };
  },
};
