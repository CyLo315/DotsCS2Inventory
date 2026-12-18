// Loadout value and budget calculations (pure functions, used by the Loadout Studio and its tests).
import type { CatalogSkin, InventoryItem, LoadoutState, Pick, Price } from "../../services/types";
import { bestPrice } from "../../services/prices";
import { ALL_SLOTS, type Side, type Slot } from "./slots";

/** Price for a skin the user does not own: the exterior it was priced in and the price, if known. */
export type IdeaPrice = (skin: CatalogSkin) => { price: Price | null; wear: string | null };

export type Resolved = {
  slot: Slot;
  skin: CatalogSkin;
  owned: boolean;
  price: Price | null;
  wear: string | null;
  item?: InventoryItem;
};

/** Turns a stored pick into something displayable. Owned picks whose item left the inventory resolve to null. */
export function resolvePick(
  slot: Slot,
  pick: Pick | undefined,
  inventory: InventoryItem[],
  catalog: CatalogSkin[],
  priceFor: IdeaPrice,
): Resolved | null {
  if (!pick) return null;
  if (pick.kind === "owned") {
    const item = inventory.find((i) => i.assetId === pick.assetId);
    return item ? { slot, skin: item.skin, owned: true, price: bestPrice(item.prices), wear: item.wear, item } : null;
  }
  const skin = catalog.find((s) => s.id === pick.skinId);
  if (!skin) return null;
  const p = priceFor(skin);
  return { slot, skin, owned: false, price: p.price, wear: p.wear };
}

export type MissingPurchase = { resolved: Resolved; cost: number; cumulative: number; withinBudget: boolean };

export type Summary = {
  ownedValue: number;
  toBuyCost: number;
  totalValue: number;
  budget: number;
  remaining: number;
  overBudget: boolean;
  /** Not-owned picks in slot order with a running total against the budget. */
  missing: MissingPurchase[];
  /** Slots whose pick costs more than that slot's own budget. */
  slotOverBudget: Record<string, { limit: number; cost: number }>;
};

export function summarize(state: LoadoutState, resolved: Record<string, Resolved | null>, sides: Side[] = ["T", "CT"]): Summary {
  const slots = ALL_SLOTS.filter((s) => sides.includes(s.side));
  let ownedValue = 0;
  let toBuyCost = 0;
  const missing: MissingPurchase[] = [];
  const slotOverBudget: Summary["slotOverBudget"] = {};
  const budget = state.budgetCents / 100;
  for (const slot of slots) {
    const r = resolved[slot.id];
    if (!r) continue;
    const cost = r.price?.amount ?? 0;
    if (r.owned) {
      ownedValue += cost;
    } else {
      toBuyCost += cost;
      missing.push({ resolved: r, cost, cumulative: toBuyCost, withinBudget: toBuyCost <= budget });
      const limit = state.slotBudgets[slot.id];
      if (limit !== undefined && cost > limit / 100) slotOverBudget[slot.id] = { limit: limit / 100, cost };
    }
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    ownedValue: round(ownedValue),
    toBuyCost: round(toBuyCost),
    totalValue: round(ownedValue + toBuyCost),
    budget,
    remaining: round(budget - toBuyCost),
    overBudget: toBuyCost > budget,
    missing,
    slotOverBudget,
  };
}

export type CompareRow = { slot: Slot; left: Resolved | null; right: Resolved | null; same: boolean };

/** Slot-by-slot comparison of two loadouts. */
export function compareLoadouts(left: Record<string, Resolved | null>, right: Record<string, Resolved | null>, side: Side): CompareRow[] {
  return ALL_SLOTS.filter((s) => s.side === side).map((slot) => {
    const l = left[slot.id] ?? null;
    const r = right[slot.id] ?? null;
    const key = (x: Resolved | null) => (x ? `${x.owned ? x.item?.assetId : "m"}:${x.skin.id}` : "");
    return { slot, left: l, right: r, same: key(l) === key(r) };
  });
}
