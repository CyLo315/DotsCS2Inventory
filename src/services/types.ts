// Domain types shared by the service layer and the screens.

export type Rarity = { name: string; color: string };

export type Category = "Knives" | "Gloves" | "Rifles" | "Pistols" | "SMGs" | "Heavy" | "Equipment";

export type Team = "terrorists" | "counter-terrorists" | "both";

/** A skin definition from the item catalog (no instance data such as float). */
export type CatalogSkin = {
  id: string;
  name: string;
  weaponId: string;
  weaponName: string;
  category: Category;
  pattern: string;
  rarity: Rarity;
  minFloat: number;
  maxFloat: number;
  stattrak: boolean;
  team: Team;
  image: string;
};

export type Sticker = {
  id: string;
  name: string;
  rarity: Rarity;
  type: string;
  effect: string;
  tournament: string;
  image: string;
};

export type Wear = "Factory New" | "Minimal Wear" | "Field-Tested" | "Well-Worn" | "Battle-Scarred";

export const WEARS: Wear[] = ["Factory New", "Minimal Wear", "Field-Tested", "Well-Worn", "Battle-Scarred"];

export const WEAR_SHORT: Record<Wear, string> = {
  "Factory New": "FN",
  "Minimal Wear": "MW",
  "Field-Tested": "FT",
  "Well-Worn": "WW",
  "Battle-Scarred": "BS",
};

export type PriceSource = "Steam Market" | "CSFloat";

export type PriceType = "lowest listing" | "median sale" | "listing" | "estimate";

export type Currency = "USD" | "EUR" | "GBP" | "CAD" | "AUD";

/** Every price in the app carries where it came from and how fresh it is. */
export type Price = {
  amount: number;
  currency: Currency;
  source: PriceSource;
  priceType: PriceType;
  fetchedAt: string;
  freshness: "live" | "cached";
  isSample: boolean;
};

export type AppliedSticker = { slot: number; sticker: Sticker; wear: number };

export type InventoryItem = {
  assetId: string;
  skin: CatalogSkin;
  wear: Wear;
  float: number;
  paintSeed: number;
  stattrak: boolean;
  stattrakKills: number | null;
  stickers: AppliedSticker[];
  acquiredAt: string;
  tradableAfter: string | null;
  prices: { steam: Price; csfloat: Price };
};

export type MarketListing = {
  id: string;
  skin: CatalogSkin;
  wear: Wear;
  /** CSFloat exposes float and seed per listing; the Steam price API does not. */
  float: number | null;
  paintSeed: number | null;
  stattrak: boolean;
  stickers: AppliedSticker[];
  price: Price;
};

export type MarketFilters = {
  query: string;
  wears: Wear[];
  floatMin: number;
  floatMax: number;
  paintSeed: string;
  stattrak: "any" | "only" | "none";
  priceMin: string;
  priceMax: string;
  sort: "price-asc" | "price-desc" | "float-asc" | "float-desc";
};

export type PricePoint = { date: string; amount: number };

export type SteamProfile = {
  steamId: string;
  personaName: string;
  avatarInitial: string;
  memberSince: string;
  inventoryPublic: boolean;
  isSample: boolean;
};

export type DiscordStatus = "pending" | "later" | "joined" | "dismissed";

export type SessionState = { profile: SteamProfile | null; discord: DiscordStatus; currency: Currency };

export type SecretName = "csfloat_api_key" | "steam_web_api_key";

export type SecretStatus = { csfloatApiKey: boolean; steamWebApiKey: boolean; available: boolean };

export type CatalogStatus = { skins: number; stickers: number; collections: number; syncedAt: string | null; stale: boolean };

/** A loadout slot holds an owned item or a market skin the user does not own yet. */
export type Pick = { kind: "owned"; assetId: string } | { kind: "market"; skinId: string };

export type LoadoutState = { budgetCents: number; initialized: boolean; picks: Record<string, Pick> };

export type CraftSlot = { slot: number; stickerId: string; scrape: number };

export type StickerCraft = { id: string; name: string; catalogId: string; slots: CraftSlot[]; updatedAt: string };

export type WishlistEntry = {
  id: string;
  skin: CatalogSkin;
  wear: Wear;
  targetPrice: number;
  currentPrice: Price;
  alert: boolean;
  addedAt: string;
};

/** Wraps every service response so screens can show where data came from. */
export type ServiceResult<T> = { data: T; origin: "sample" | "live" };
