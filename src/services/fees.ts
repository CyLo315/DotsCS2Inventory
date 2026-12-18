// "You'd receive" estimates after marketplace fees. Percentages come from Settings.

export type Fees = { steamPct: number; gamePct: number; csfloatPct: number };

/** Defaults checked 2026-12-18: Steam 5% + CS2 game fee 10%; CSFloat seller fee 2%. */
export const DEFAULT_FEES: Fees = { steamPct: 5, gamePct: 10, csfloatPct: 2 };

/** What a buyer pays on Steam when the seller receives `receiveCents` (each fee at least 1 cent). */
export function steamBuyerPays(receiveCents: number, fees: Fees = DEFAULT_FEES): number {
  const steamFee = Math.max(1, Math.floor((receiveCents * fees.steamPct) / 100));
  const gameFee = fees.gamePct > 0 ? Math.max(1, Math.floor((receiveCents * fees.gamePct) / 100)) : 0;
  return receiveCents + steamFee + gameFee;
}

/** Largest amount the seller receives for a Steam listing at `priceCents` (what buyers see). */
export function steamReceive(priceCents: number, fees: Fees = DEFAULT_FEES): number {
  if (priceCents <= 2) return 0;
  const guess = Math.floor(priceCents / (1 + (fees.steamPct + fees.gamePct) / 100));
  // Walk from the estimate to the exact value, as Steam rounds each fee down separately.
  let r = Math.max(0, guess - 2);
  while (steamBuyerPays(r + 1, fees) <= priceCents) r++;
  while (r > 0 && steamBuyerPays(r, fees) > priceCents) r--;
  return r;
}

/** Seller proceeds on CSFloat for a listing at `priceCents`. */
export function csfloatReceive(priceCents: number, fees: Fees = DEFAULT_FEES): number {
  return Math.floor(priceCents * (1 - fees.csfloatPct / 100));
}
