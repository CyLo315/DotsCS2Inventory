// Wishlist price alerts: checked on a schedule while the app runs (also when hidden in the tray).
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import type { WishlistEntry } from "./types";
import { BackendError, call, isTauri } from "./backend";
import { bestPrice, marketName, priceService } from "./prices";
import { formatMoney } from "./format";

export type AlertSettings = { enabled: boolean; intervalMin: number; closeToTray: boolean };
export const DEFAULT_ALERT_SETTINGS: AlertSettings = { enabled: true, intervalMin: 60, closeToTray: true };

/** Same price is not notified again within this window. */
export const REALERT_MS = 12 * 60 * 60 * 1000;
/** Prices older than this are fetched again before deciding. */
export const ALERT_MAX_AGE_MS = 55 * 60 * 1000;

export type AlertState = { lastAlertAt: string | null; lastAlertCents: number | null };

/** Pure rule: alert when the price is at or under target and this price was not already notified recently. */
export function shouldAlert(entry: Pick<WishlistEntry, "alert" | "targetPrice">, priceCents: number | null, state: AlertState, now = Date.now()): boolean {
  if (!entry.alert || priceCents === null) return false;
  if (priceCents > Math.round(entry.targetPrice * 100)) return false;
  if (!state.lastAlertAt) return true;
  const recent = now - new Date(state.lastAlertAt).getTime() < REALERT_MS;
  // A lower price than the last alert is news even inside the window.
  return !recent || (state.lastAlertCents !== null && priceCents < state.lastAlertCents);
}

type RustWish = {
  id: number;
  wear: string;
  skin: WishlistEntry["skin"];
  targetCents: number;
  floatMin: number | null;
  floatMax: number | null;
  paintSeed: number | null;
  alert: boolean;
  lastAlertAt: string | null;
  lastAlertCents: number | null;
};

export const alertSettingsService = {
  async get(): Promise<AlertSettings> {
    if (!isTauri()) return DEFAULT_ALERT_SETTINGS;
    const read = (key: string) => call<string | null>("settings_get", { key }).catch(() => null);
    const [enabled, interval, tray] = await Promise.all([read("alerts_enabled"), read("alert_interval_min"), read("close_to_tray")]);
    return {
      enabled: enabled !== "0",
      intervalMin: interval ? Number(interval) : DEFAULT_ALERT_SETTINGS.intervalMin,
      closeToTray: tray !== "0",
    };
  },
  async set(s: Partial<AlertSettings>) {
    if (!isTauri()) return;
    if (s.enabled !== undefined) await call("settings_set", { key: "alerts_enabled", value: s.enabled ? "1" : "0" });
    if (s.intervalMin !== undefined) await call("settings_set", { key: "alert_interval_min", value: String(s.intervalMin) });
    if (s.closeToTray !== undefined) await call("settings_set", { key: "close_to_tray", value: s.closeToTray ? "1" : "0" });
  },
};

async function notify(title: string, body: string) {
  let ok = await isPermissionGranted();
  if (!ok) ok = (await requestPermission()) === "granted";
  if (ok) sendNotification({ title, body });
  return ok;
}

export type CheckResult = { checked: number; alerted: string[]; errors: string[]; at: string };

/**
 * Checks every wishlist item with alerts on: fetches a fresh price when the stored one is older than ~1 hour,
 * applies float/seed requirements through CSFloat when a key is saved, and sends a Windows notification on a hit.
 */
export async function runWishlistCheck(): Promise<CheckResult> {
  const result: CheckResult = { checked: 0, alerted: [], errors: [], at: new Date().toISOString() };
  if (!isTauri()) return result;
  const rows = (await call<RustWish[]>("wishlist_list")).filter((w) => w.alert);
  // One Skinport request covers every item; Steam is then only asked for prices older than ~1 hour.
  await priceService.skinport(rows.map((w) => marketName(w.skin, (w.wear || null) as WishlistEntry["wear"]))).catch(() => {});
  for (const w of rows) {
    const name = marketName(w.skin, (w.wear || null) as WishlistEntry["wear"]);
    let priceCents: number | null = null;
    let source = "CSFloat";
    const hasRequirements = w.floatMin !== null || w.floatMax !== null || w.paintSeed !== null;
    try {
      if (hasRequirements) {
        // Only CSFloat lists float and seed per listing.
        const page = await priceService.csfloatListings({
          marketHashName: name,
          minFloat: w.floatMin ?? undefined,
          maxFloat: w.floatMax ?? undefined,
          paintSeed: w.paintSeed ?? undefined,
          sortBy: "lowest_price",
          limit: 5,
        });
        priceCents = page.listings[0]?.priceCents ?? null;
      } else {
        const cached = (await priceService.cached([name])).get(name);
        const p = cached ? bestPrice(cached) : null;
        const old = !p || Date.now() - new Date(p.fetchedAt).getTime() > ALERT_MAX_AGE_MS;
        const fresh = old ? await priceService.steam(name, true) : cached!;
        const best = bestPrice({ ...fresh, skinport: fresh.skinport ?? cached?.skinport ?? null });
        priceCents = best ? Math.round(best.amount * 100) : null;
        if (best) source = best.source;
      }
      result.checked++;
    } catch (e) {
      const code = e instanceof BackendError ? e.code : "unknown";
      result.errors.push(`${w.skin.name}: ${(e as Error).message}`);
      if (code === "rate_limited") break;
      continue;
    }
    if (shouldAlert({ alert: w.alert, targetPrice: w.targetCents / 100 }, priceCents, { lastAlertAt: w.lastAlertAt, lastAlertCents: w.lastAlertCents })) {
      const label = `${w.skin.name}${w.wear ? ` (${w.wear})` : ""}`;
      await notify("Wishlist price hit", `${label} is ${formatMoney(priceCents! / 100)} USD on ${source}, at or below your target of ${formatMoney(w.targetCents / 100)} USD.`).catch(() => false);
      await call("wishlist_mark_alerted", { id: w.id, priceCents });
      result.alerted.push(label);
    }
  }
  return result;
}

export async function testNotification() {
  return notify("DotsCS2Inventory", "Notifications work. Wishlist alerts will appear like this.");
}

// ---------- Scheduler ----------

let lastResult: CheckResult | null = null;
const listeners = new Set<(r: CheckResult) => void>();
export const lastWishlistCheck = () => lastResult;
export function onWishlistCheck(fn: (r: CheckResult) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export async function checkNow(): Promise<CheckResult> {
  const r = await runWishlistCheck();
  lastResult = r;
  listeners.forEach((fn) => fn(r));
  return r;
}

/** Starts periodic checks (first one 30 s after start). Returns a stop function. */
export function startAlertScheduler(): () => void {
  if (!isTauri()) return () => {};
  let timer: number | undefined;
  let stopped = false;
  const loop = async () => {
    const s = await alertSettingsService.get().catch(() => DEFAULT_ALERT_SETTINGS);
    if (s.enabled) await checkNow().catch(() => {});
    if (!stopped) timer = window.setTimeout(loop, s.intervalMin * 60_000);
  };
  timer = window.setTimeout(loop, 30_000);
  return () => {
    stopped = true;
    window.clearTimeout(timer);
  };
}
