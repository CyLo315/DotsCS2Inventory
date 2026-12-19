import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, PRESETS, contrast, mix, normalise, tokensFor } from "./appearance";

describe("appearance", () => {
  it("keeps every preset readable", () => {
    for (const p of PRESETS) {
      const t = tokensFor({ ...DEFAULT_APPEARANCE, ...p.colors });
      expect(contrast(t["--text"], t["--surface"]), p.name).toBeGreaterThanOrEqual(7);
      expect(contrast(t["--muted"], t["--surface"]), p.name).toBeGreaterThanOrEqual(3);
      expect(contrast(t["--accent-ink"], t["--accent"]), p.name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("switches to dark text on light colours", () => {
    expect(tokensFor({ ...DEFAULT_APPEARANCE, bg: "#ffffff", surface: "#f4f4f4" })["--text"]).toBe("#16181c");
    expect(tokensFor(DEFAULT_APPEARANCE)["--text"]).toBe("#ece9e4");
  });

  it("repairs missing or invalid stored values", () => {
    const a = normalise({ bg: "red", accent: "#123456", overlay: { mode: "lasers", intensity: 400 } });
    expect(a.bg).toBe(DEFAULT_APPEARANCE.bg);
    expect(a.accent).toBe("#123456");
    expect(a.overlay).toEqual({ mode: "off", color: DEFAULT_APPEARANCE.overlay.color, intensity: 100 });
    expect(normalise(null)).toEqual(DEFAULT_APPEARANCE);
  });

  it("mixes colours", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
  });
});
