import { describe, expect, it } from "vitest";
import { DEFAULT_FEES, csfloatReceive, steamBuyerPays, steamReceive } from "./fees";

describe("fee estimates", () => {
  it("matches Steam's per-fee rounding (5% + 10%, each at least 1 cent)", () => {
    expect(steamBuyerPays(100)).toBe(115);
    expect(steamBuyerPays(20)).toBe(23);
    expect(steamBuyerPays(1)).toBe(3);
    expect(steamReceive(115)).toBe(100);
    expect(steamReceive(24)).toBe(21);
    expect(steamReceive(3)).toBe(1);
    expect(steamReceive(2)).toBe(0);
  });

  it("never exceeds the listing price and is the largest possible amount", () => {
    for (const price of [5, 24, 99, 1000, 2831, 123456]) {
      const r = steamReceive(price);
      expect(steamBuyerPays(r)).toBeLessThanOrEqual(price);
      expect(steamBuyerPays(r + 1)).toBeGreaterThan(price);
    }
  });

  it("uses the configured percentages", () => {
    const noGameFee = { ...DEFAULT_FEES, gamePct: 0 };
    expect(steamReceive(105, noGameFee)).toBe(100);
    expect(csfloatReceive(10000)).toBe(9800);
    expect(csfloatReceive(10000, { ...DEFAULT_FEES, csfloatPct: 5 })).toBe(9500);
  });
});
