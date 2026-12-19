// SAMPLE DATA. Simulated inventory, market listings, profile and price history.
// Nothing here is a real price; every Price is flagged isSample.
import type {
  AppliedSticker,
  CatalogSkin,
  InventoryItem,
  MarketListing,
  Price,
  PricePoint,
  PriceSource,
  PriceType,
  SteamProfile,
  Wear,
  WishlistEntry,
} from "../services/types";
import { availableWears, sampleBasePrice, sampleSkins, sampleStickerPrice, sampleStickers, WEAR_RANGES } from "./catalog";
import { createRng, hashString } from "./random";

const NOW = Date.now();
const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

export function samplePrice(
  amount: number,
  source: PriceSource,
  priceType: PriceType,
  ageMinutes: number,
): Price {
  return {
    amount: Math.round(amount * 100) / 100,
    currency: "USD",
    source,
    priceType,
    fetchedAt: minutesAgo(ageMinutes),
    freshness: ageMinutes <= 5 ? "live" : "cached",
    isSample: true,
  };
}

function floatInWear(skin: CatalogSkin, wear: Wear, rng: ReturnType<typeof createRng>) {
  const [lo, hi] = WEAR_RANGES[wear];
  const min = Math.max(lo, skin.minFloat);
  const max = Math.min(hi, skin.maxFloat);
  return Math.round(rng.range(min, max - 0.0001) * 1e8) / 1e8;
}

function randomStickers(rng: ReturnType<typeof createRng>, max: number): AppliedSticker[] {
  const count = rng.chance(0.45) ? rng.int(1, max) : 0;
  return Array.from({ length: count }, (_, slot) => ({
    slot,
    sticker: rng.pick(sampleStickers),
    wear: rng.chance(0.7) ? 0 : Math.round(rng.range(0.1, 0.6) * 100) / 100,
  }));
}

function buildInventory(): InventoryItem[] {
  const rng = createRng(730);
  // Own roughly two thirds of the catalog so the loadout can show "Not owned" items too.
  const owned = sampleSkins.filter((s) => hashString(s.id) % 3 !== 0 || s.name.includes("Redline"));
  return owned.map((skin, i) => {
    const wear = rng.pick(availableWears(skin));
    const stattrak = skin.stattrak && rng.chance(0.3);
    const base = sampleBasePrice(skin, wear, stattrak);
    const isWeapon = skin.category !== "Gloves";
    const tradableAfter = rng.chance(0.12) ? new Date(NOW + rng.int(1, 7) * 86_400_000).toISOString() : null;
    return {
      assetId: `sample-${30000000000 + i * 7919}`,
      skin,
      marketHashName: `${stattrak ? "StatTrak™ " : ""}${skin.name} (${wear})`,
      itemType: `${stattrak ? "StatTrak™ " : ""}${skin.rarity.name} ${skin.category}`,
      wear,
      float: floatInWear(skin, wear, rng),
      floatSource: "sample",
      paintSeed: rng.int(1, 1000),
      stattrak,
      souvenir: false,
      stattrakKills: stattrak ? rng.int(12, 4800) : null,
      stickers: isWeapon && skin.category !== "Knives" ? randomStickers(rng, 4) : [],
      nameTag: null,
      inspectLink: null,
      collection: null,
      team: null,
      acquiredAt: daysAgo(rng.int(3, 900)),
      tradable: !tradableAfter,
      marketable: true,
      tradableAfter,
      prices: {
        steamMedian: null,
        skinport: null,
        steam: samplePrice(base * rng.range(1.05, 1.2), "Steam Market", "lowest listing", rng.int(8, 90)),
        csfloat: samplePrice(base * rng.range(0.86, 0.98), "CSFloat", "lowest listing", rng.int(1, 40)),
      },
    };
  });
}

function buildListings(source: PriceSource): MarketListing[] {
  const rng = createRng(source === "CSFloat" ? 1337 : 4242);
  const listings: MarketListing[] = [];
  for (const skin of sampleSkins) {
    const per = rng.int(1, 3);
    for (let n = 0; n < per; n++) {
      const wear = rng.pick(availableWears(skin));
      const stattrak = skin.stattrak && rng.chance(0.25);
      const base = sampleBasePrice(skin, wear, stattrak);
      const isFloat = source === "CSFloat";
      listings.push({
        id: `${source === "CSFloat" ? "cf" : "st"}-${skin.id}-${n}`,
        skin,
        wear,
        float: isFloat ? floatInWear(skin, wear, rng) : null,
        paintSeed: isFloat ? rng.int(1, 1000) : null,
        stattrak,
        stickers: isFloat && skin.category !== "Gloves" && skin.category !== "Knives" ? randomStickers(rng, 3) : [],
        price: samplePrice(
          base * (isFloat ? rng.range(0.85, 1.05) : rng.range(1.02, 1.25)),
          source,
          isFloat ? "listing" : "lowest listing",
          rng.int(1, 120),
        ),
      });
    }
  }
  return listings;
}

export const sampleInventory: InventoryItem[] = buildInventory();
export const sampleSteamListings: MarketListing[] = buildListings("Steam Market");
export const sampleCsfloatListings: MarketListing[] = buildListings("CSFloat");

export const sampleProfile: SteamProfile = {
  steamId: "7656119SAMPLE0000",
  personaName: "Dots (sample)",
  avatarInitial: "D",
  memberSince: "2014-03-02",
  inventoryPublic: true,
  isSample: true,
  avatarUrl: null,
};

export function samplePriceHistory(key: string, current: number, days = 30): PricePoint[] {
  const rng = createRng(hashString(key));
  // Random walk backwards from today's price so the series always ends at `current`.
  const points: PricePoint[] = [];
  let v = current;
  for (let d = 0; d <= days; d++) {
    points.push({ date: daysAgo(d).slice(0, 10), amount: Math.round(v * 100) / 100 });
    v = v * rng.range(0.965, 1.035);
  }
  return points.reverse();
}

export function sampleWishlist(): WishlistEntry[] {
  const picks = ["AWP | Dragon Lore", "★ Butterfly Knife | Fade", "M4A1-S | Printstream", "AK-47 | Fire Serpent", "★ Sport Gloves | Vice"];
  const rng = createRng(99);
  return picks
    .map((name) => sampleSkins.find((s) => s.name === name))
    .filter((s): s is CatalogSkin => !!s)
    .map((skin, i) => {
      const wear = availableWears(skin)[0];
      const cur = sampleBasePrice(skin, wear, false);
      return {
        id: `wish-${i}`,
        skin,
        wear,
        targetPrice: Math.round(cur * rng.range(0.82, 1.12)),
        currentPrice: samplePrice(cur * rng.range(0.9, 1.05), "CSFloat", "lowest listing", rng.int(2, 60)),
        alert: i % 2 === 0,
        addedAt: daysAgo(rng.int(2, 60)),
      };
    });
}

export { sampleStickerPrice };
