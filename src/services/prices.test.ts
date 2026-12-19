import { describe, expect, it } from "vitest";
import { bestPrice, groupPrices, type PriceEntry } from "./prices";

const entry = (source: PriceEntry["source"], cents: number, priceType = "lowest listing"): PriceEntry => ({
  marketHashName: "AK-47 | Safari Mesh (Minimal Wear)", source, priceType, currency: "USD", amountCents: cents, retrievedAt: "2026-12-19T05:00:00Z", volume: 10,
});

describe("price sources", () => {
  it("groups Skinport separately and labels it", () => {
    const p = groupPrices([entry("skinport", 15), entry("steam", 24), entry("steam", 23, "median sale")]).get("AK-47 | Safari Mesh (Minimal Wear)")!;
    expect(p.skinport?.source).toBe("Skinport");
    expect(p.steam?.amount).toBe(0.24);
    expect(p.steamMedian?.amount).toBe(0.23);
  });

  it("values items by CSFloat, else Steam, else Skinport", () => {
    const only = (e: PriceEntry[]) => bestPrice(groupPrices(e).get("AK-47 | Safari Mesh (Minimal Wear)")!);
    expect(only([entry("skinport", 15)])?.source).toBe("Skinport");
    expect(only([entry("skinport", 15), entry("steam", 24)])?.source).toBe("Steam Market");
    expect(only([entry("skinport", 15), entry("steam", 24), entry("csfloat", 20)])?.source).toBe("CSFloat");
  });
});
