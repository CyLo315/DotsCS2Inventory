import { describe, expect, it } from "vitest";
import { formatMoney, priceLabel, priceTooltip } from "./format";
import type { Price } from "./types";

const price = (over: Partial<Price> = {}): Price => ({
  amount: 2.3,
  currency: "USD",
  source: "CSFloat",
  priceType: "lowest listing",
  fetchedAt: new Date(Date.now() - 15 * 60_000).toISOString(),
  freshness: "cached",
  isSample: true,
  ...over,
});

describe("price formatting", () => {
  it("always shows the currency code, never a source abbreviation", () => {
    expect(priceLabel(price())).toBe("$2.30 USD");
    expect(priceLabel(price({ amount: 1500, currency: "EUR" }))).toBe("€1,500 EUR");
    expect(priceLabel(price())).not.toMatch(/CSF|STM/);
  });

  it("explains source, type, age and sample status in words", () => {
    const t = priceTooltip(price());
    expect(t).toContain("CSFloat lowest listing, USD, retrieved 15 min ago (cached).");
    expect(t).toContain("Sample price");
    expect(priceTooltip(price({ isSample: false, freshness: "live", source: "Steam Market" }))).not.toContain("Sample");
  });

  it("formats large amounts without cents", () => {
    expect(formatMoney(9699.5)).toBe("$9,700");
    expect(formatMoney(0.44)).toBe("$0.44");
  });
});
