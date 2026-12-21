// Everything that refreshes on each launch, in the background: Steam inventory (with added/removed items),
// prices (Skinport for every item at once, then Steam most valuable first) and the app update check.
// The item catalogue is refreshed by Rust at start-up and wishlist alerts by their own scheduler.
import type { InventoryItem } from "./types";
import { isTauri } from "./backend";
import { inventoryService } from "./inventory";
import { MAX_AGE_MS, bestPrice, itemValue, priceService } from "./prices";
import { SYNC_INTERVAL_MIN, describeDiff, syncInventory, syncSettingsService, type SyncResult } from "./inventorySync";
import { updateOnLaunch } from "./updates";

export type LaunchStatus = { busy: boolean; text: string; at: string | null };

let status: LaunchStatus = { busy: false, text: "", at: null };
const statusListeners = new Set<(s: LaunchStatus) => void>();
const priceListeners = new Set<() => void>();
const setStatus = (busy: boolean, text: string) => {
  status = { busy, text, at: new Date().toISOString() };
  statusListeners.forEach((fn) => fn(status));
};

export const launchStatus = () => status;
export function onLaunchStatus(fn: (s: LaunchStatus) => void) {
  statusListeners.add(fn);
  return () => {
    statusListeners.delete(fn);
  };
}
/** Called after prices were stored, so open screens can re-read them. */
export function onPricesUpdated(fn: () => void) {
  priceListeners.add(fn);
  return () => {
    priceListeners.delete(fn);
  };
}

const stale = (i: InventoryItem) => {
  if (!i.marketable) return false;
  const p = bestPrice(i.prices);
  return !p || Date.now() - new Date(p.fetchedAt).getTime() > MAX_AGE_MS;
};

/** Prices for items that have none or only old ones; Skinport first (one request), then Steam by value. */
export async function refreshInventoryPrices(items: InventoryItem[], signal?: { cancelled: boolean }) {
  const names = [...new Set([...items.filter(stale)].sort((a, b) => itemValue(b) - itemValue(a)).map((i) => i.marketHashName))];
  if (!names.length) return { errors: [] as { source: string; code: string; message: string }[] };
  setStatus(true, `Prices for ${names.length} items…`);
  const r = await priceService.refreshMany(names, {
    signal,
    onFastPrices: async () => {
      await inventoryService.reloadPrices();
      priceListeners.forEach((fn) => fn());
    },
    onProgress: async (done, total) => {
      setStatus(true, `Steam prices ${done} / ${total}`);
      if (done % 3 === 0 || done === total) {
        await inventoryService.reloadPrices();
        priceListeners.forEach((fn) => fn());
      }
    },
  });
  await inventoryService.reloadPrices();
  priceListeners.forEach((fn) => fn());
  return r;
}

function summary(r: SyncResult): string {
  if (r.skipped) {
    if (r.skipped.code === "too_soon") return "Inventory up to date";
    if (r.skipped.code === "inventory_private") return "Steam inventory is private";
    return "Could not reach Steam; showing saved data";
  }
  const changes = r.added.length || r.removed.length ? ` · ${describeDiff(r)}` : "";
  return `Inventory synced${changes}`;
}

let started = false;

/** Runs the launch refresh once per app start and the periodic inventory check. Returns a stop function. */
export function startLaunchTasks(): () => void {
  if (!isTauri() || started) return () => {};
  started = true;
  const run = { cancelled: false };
  let timer: number | undefined;

  updateOnLaunch().catch(() => {});

  const cycle = async (reason: "launch" | "timer") => {
    if (reason === "timer" && !(await syncSettingsService.get().catch(() => ({ enabled: true }))).enabled) return;
    setStatus(true, "Checking your Steam inventory…");
    const r = await syncInventory(reason);
    const snap = r.snapshot ?? (await inventoryService.snapshot().catch(() => null));
    if (snap?.origin === "live") await refreshInventoryPrices(snap.items, run).catch(() => {});
    setStatus(false, summary(r));
  };

  cycle("launch").finally(() => {
    if (!run.cancelled) timer = window.setInterval(() => cycle("timer").catch(() => {}), SYNC_INTERVAL_MIN * 60_000);
  });

  return () => {
    run.cancelled = true;
    window.clearInterval(timer);
  };
}
