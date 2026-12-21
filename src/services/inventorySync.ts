// Keeps the cached inventory in step with Steam: finds items added to or removed from the Steam inventory,
// marks loadout picks of removed items as "Not owned" (instead of emptying the slot) and can notify.
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import type { InventoryItem, InventorySnapshot } from "./types";
import { BackendError, call, isTauri } from "./backend";
import { inventoryService, loadoutService } from "./index";
import { readJson, writeJson } from "./storage";

export type InventoryDiff = { added: InventoryItem[]; removed: InventoryItem[] };

/** Items are matched by Steam asset ID. */
export function diffInventory(prev: InventoryItem[], next: InventoryItem[]): InventoryDiff {
  const before = new Set(prev.map((i) => i.assetId));
  const after = new Set(next.map((i) => i.assetId));
  return { added: next.filter((i) => !before.has(i.assetId)), removed: prev.filter((i) => !after.has(i.assetId)) };
}

/** "2 new, 1 removed" */
export function describeDiff(d: { added: unknown[]; removed: unknown[] }): string {
  const parts = [d.added.length ? `${d.added.length} new` : "", d.removed.length ? `${d.removed.length} removed` : ""].filter(Boolean);
  return parts.length ? parts.join(", ") : "no changes";
}

export type SyncResult = {
  at: string;
  snapshot: InventorySnapshot | null;
  added: string[];
  removed: { assetId: string; name: string }[];
  loadoutSlotsChanged: number;
  /** Set when Steam could not be asked (too soon, private, offline, rate limited). */
  skipped?: { code: string; message: string };
};

/** The latest change with items in it, kept so the Inventory can mark new items until the next change. */
export type ChangeLog = { at: string; added: string[]; removed: { assetId: string; name: string }[]; loadoutSlotsChanged: number };
const CHANGES_KEY = "dots.inventoryChanges";
export const lastChanges = (): ChangeLog | null => readJson<ChangeLog>(CHANGES_KEY);
export const clearChanges = () => writeJson(CHANGES_KEY, null);

const listeners = new Set<(r: SyncResult) => void>();
export function onInventorySync(fn: (r: SyncResult) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export type SyncSettings = { enabled: boolean; notify: boolean };
export const syncSettingsService = {
  async get(): Promise<SyncSettings> {
    if (!isTauri()) return { enabled: true, notify: true };
    const read = (key: string) => call<string | null>("settings_get", { key }).catch(() => null);
    const [enabled, notify] = await Promise.all([read("inventory_sync"), read("inventory_notify")]);
    return { enabled: enabled !== "0", notify: notify !== "0" };
  },
  async set(s: Partial<SyncSettings>) {
    if (!isTauri()) return;
    if (s.enabled !== undefined) await call("settings_set", { key: "inventory_sync", value: s.enabled ? "1" : "0" });
    if (s.notify !== undefined) await call("settings_set", { key: "inventory_notify", value: s.notify ? "1" : "0" });
  },
};

/** Owned loadout picks pointing at removed items become "Not owned" picks of the same skin. Returns how many changed. */
async function markRemovedInLoadouts(removed: InventoryItem[]): Promise<number> {
  if (!removed.length) return 0;
  const byAsset = new Map(removed.map((i) => [i.assetId, i]));
  let changed = 0;
  for (const summary of await loadoutService.list()) {
    const l = await loadoutService.get(summary.id);
    for (const [slotId, pick] of Object.entries(l.picks)) {
      if (pick.kind !== "owned") continue;
      const gone = byAsset.get(pick.assetId);
      if (!gone) continue;
      // Skins outside the catalogue (e.g. brand-new items) cannot be kept as an idea; the slot is cleared.
      await loadoutService.setSlot(l.id, slotId, gone.skin.id.startsWith("steam-") ? null : { kind: "market", skinId: gone.skin.id });
      changed++;
    }
  }
  return changed;
}

async function notifyChanges(diff: InventoryDiff, slots: number) {
  let ok = await isPermissionGranted();
  if (!ok) ok = (await requestPermission()) === "granted";
  if (!ok) return;
  const names = (list: InventoryItem[]) => list.slice(0, 3).map((i) => i.marketHashName || i.skin.name).join(", ") + (list.length > 3 ? "…" : "");
  const lines = [
    diff.added.length ? `New: ${names(diff.added)}` : "",
    diff.removed.length ? `Gone: ${names(diff.removed)}` : "",
    slots ? `${slots} loadout slot${slots === 1 ? "" : "s"} now marked Not owned.` : "",
  ].filter(Boolean);
  sendNotification({ title: `Steam inventory: ${describeDiff(diff)}`, body: lines.join("\n") });
}

let running: Promise<SyncResult> | null = null;

/** Loads the inventory from Steam and applies the changes. Safe to call often: Rust allows one load per 5 minutes. */
export function syncInventory(reason: "launch" | "timer" | "manual"): Promise<SyncResult> {
  if (running) return running;
  running = (async () => {
    const at = new Date().toISOString();
    const prev = isTauri() ? await inventoryService.snapshot().catch(() => null) : null;
    let snapshot: InventorySnapshot;
    try {
      snapshot = await inventoryService.refresh();
    } catch (e) {
      const r: SyncResult = { at, snapshot: prev, added: [], removed: [], loadoutSlotsChanged: 0, skipped: { code: e instanceof BackendError ? e.code : "unknown", message: (e as Error).message } };
      listeners.forEach((fn) => fn(r));
      return r;
    }
    // The first ever load has nothing to compare with.
    const diff = prev && prev.origin === "live" && prev.items.length ? diffInventory(prev.items, snapshot.items) : { added: [], removed: [] };
    const slots = await markRemovedInLoadouts(diff.removed).catch(() => 0);
    const result: SyncResult = {
      at,
      snapshot,
      added: diff.added.map((i) => i.assetId),
      removed: diff.removed.map((i) => ({ assetId: i.assetId, name: i.marketHashName || i.skin.name })),
      loadoutSlotsChanged: slots,
    };
    if (result.added.length || result.removed.length) {
      writeJson(CHANGES_KEY, { at, added: result.added, removed: result.removed, loadoutSlotsChanged: slots } satisfies ChangeLog);
      const s = await syncSettingsService.get().catch(() => ({ enabled: true, notify: true }));
      if (reason !== "manual" && s.notify) await notifyChanges(diff, slots).catch(() => {});
    }
    listeners.forEach((fn) => fn(result));
    return result;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** How often the inventory is compared with Steam while the app runs. */
export const SYNC_INTERVAL_MIN = 15;
