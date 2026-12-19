// Domain types shared by the service layer and the screens.

export type Rarity = { name: string; color: string };

export type Category = "Knives" | "Gloves" | "Rifles" | "Pistols" | "SMGs" | "Heavy" | "Equipment" | "Other";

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
  /** Weapon and paint indices (from the synced catalogue) for CSFloat searches. */
  defIndex?: number | null;
  paintIndex?: number | null;
  /** Doppler / Gamma Doppler variant ("Phase 2", "Ruby", ...); each variant is its own catalogue entry. */
  phase?: string | null;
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

export type PriceSource = "Steam Market" | "CSFloat" | "Skinport";

export type PriceType = "lowest listing" | "median sale" | "last sale" | "listing" | "estimate";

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
  /** Steam 24 h sales volume, when known. */
  volume?: number | null;
};

/** Prices known for one market hash name. */
export type ItemPrices = { steam: Price | null; steamMedian: Price | null; csfloat: Price | null; skinport: Price | null };

export type AppliedSticker = { slot: number; sticker: Sticker; wear: number };

/** Where an item's float came from. "sample" only for simulated data. */
export type FloatSource = "steam" | "inspect" | "sample" | null;

export type InventoryItem = {
  assetId: string;
  /** Catalogue skin when the item matches one, otherwise built from Steam's description. */
  skin: CatalogSkin;
  marketHashName: string;
  /** Steam's type line, e.g. "StatTrak™ Classified Rifle". */
  itemType: string;
  /** Null for items without an exterior (cases, stickers, agents...). */
  wear: Wear | null;
  float: number | null;
  floatSource: FloatSource;
  paintSeed: number | null;
  stattrak: boolean;
  souvenir: boolean;
  stattrakKills: number | null;
  stickers: AppliedSticker[];
  nameTag: string | null;
  inspectLink: string | null;
  /** Paint index from the inspect certificate, when decoded. */
  paintIndex?: number | null;
  /** Collection name from Steam, e.g. "The Phoenix Collection". */
  collection: string | null;
  /** Agent side from Steam ("Terrorist" / "Counter-Terrorist"). */
  team: string | null;
  acquiredAt: string | null;
  tradable: boolean;
  /** False for items Steam does not allow on the market (e.g. opened graffiti). */
  marketable: boolean;
  tradableAfter: string | null;
  prices: ItemPrices;
};

/** Item as returned by the Rust inventory commands. */
export type SteamItem = {
  assetId: string;
  classId: string;
  name: string;
  marketHashName: string;
  itemType: string;
  typeTag: string | null;
  weapon: string | null;
  collection?: string | null;
  team?: string | null;
  exterior: string | null;
  rarity: Rarity;
  quality: string | null;
  stattrak: boolean;
  souvenir: boolean;
  image: string | null;
  tradable: boolean;
  marketable: boolean;
  stickers: { name: string; image: string | null; kind: string; wear?: number | null }[];
  inspectLink: string | null;
  float: number | null;
  paintSeed: number | null;
  paintIndex: number | null;
  floatSource: "steam" | "inspect" | null;
  kills: number | null;
  nameTag: string | null;
  catalog: CatalogSkin | null;
};

export type InventorySnapshot = { items: InventoryItem[]; origin: "live" | "sample"; fetchedAt: string | null; totalCount: number };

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
  avatarUrl: string | null;
};

export type DiscordStatus = "pending" | "later" | "joined" | "dismissed";

export type SessionState = { profile: SteamProfile | null; discord: DiscordStatus; currency: Currency };

export type SecretName = "csfloat_api_key" | "steam_web_api_key";

export type SecretStatus = { csfloatApiKey: boolean; steamWebApiKey: boolean; available: boolean };

export type CatalogStatus = { skins: number; stickers: number; collections: number; syncedAt: string | null; stale: boolean };

/** A loadout slot holds an owned item or a market skin the user does not own yet. */
export type Pick = { kind: "owned"; assetId: string } | { kind: "market"; skinId: string };

export type LoadoutState = {
  id: number;
  name: string;
  budgetCents: number;
  initialized: boolean;
  picks: Record<string, Pick>;
  /** Optional spending limit per slot, in cents. */
  slotBudgets: Record<string, number>;
};

export type LoadoutSummary = { id: number; name: string; budgetCents: number; slotCount: number; updatedAt: string };

export type CraftSlot = { slot: number; stickerId: string; scrape: number };

export type StickerCraft = { id: string; name: string; catalogId: string; slots: CraftSlot[]; updatedAt: string };

export type WishlistEntry = {
  id: string;
  skin: CatalogSkin;
  /** Null for stickers, which have no exterior. */
  wear: Wear | null;
  /** Optional requirements, checked against CSFloat listings when a key is saved. */
  floatMin?: number | null;
  floatMax?: number | null;
  paintSeed?: number | null;
  lastAlertAt?: string | null;
  targetPrice: number;
  currentPrice: Price | null;
  alert: boolean;
  addedAt: string;
};

/** Wraps every service response so screens can show where data came from. */
export type ServiceResult<T> = { data: T; origin: "sample" | "live" };
