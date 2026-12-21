// App updates from GitHub Releases (Tauri updater: signed latest.json + installer). Checked on every launch.
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { call, isTauri } from "./backend";

export type UpdateState =
  | { status: "idle" | "checking" | "none" }
  | { status: "available"; version: string; notes: string }
  | { status: "downloading"; version: string; percent: number | null }
  | { status: "error"; message: string };

let state: UpdateState = { status: "idle" };
let pending: Update | null = null;
const listeners = new Set<(s: UpdateState) => void>();
const set = (s: UpdateState) => {
  state = s;
  listeners.forEach((fn) => fn(s));
};

export const updateState = () => state;
export function onUpdateState(fn: (s: UpdateState) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const updateSettings = {
  async autoInstall(): Promise<boolean> {
    if (!isTauri()) return false;
    return (await call<string | null>("settings_get", { key: "auto_update" }).catch(() => null)) === "1";
  },
  async setAutoInstall(on: boolean) {
    if (isTauri()) await call("settings_set", { key: "auto_update", value: on ? "1" : "0" });
  },
};

/** Asks GitHub for a newer signed release. Network problems are reported but never block the app. */
export async function checkForUpdate(): Promise<UpdateState> {
  if (!isTauri()) return state;
  set({ status: "checking" });
  try {
    pending = await check();
    set(pending ? { status: "available", version: pending.version, notes: pending.body ?? "" } : { status: "none" });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // The newest GitHub release has no update file (e.g. it predates automatic updates): nothing to install.
    set(/release JSON/i.test(message) ? { status: "none" } : { status: "error", message });
  }
  return state;
}

/** Downloads and installs the pending update, then restarts (Windows closes the app while the installer runs). */
export async function installUpdate() {
  if (!pending) return;
  const version = pending.version;
  let total = 0;
  let got = 0;
  set({ status: "downloading", version, percent: null });
  try {
    await pending.downloadAndInstall((ev) => {
      if (ev.event === "Started") total = ev.data.contentLength ?? 0;
      if (ev.event === "Progress") {
        got += ev.data.chunkLength;
        set({ status: "downloading", version, percent: total ? Math.round((got / total) * 100) : null });
      }
    });
    await relaunch();
  } catch (e) {
    set({ status: "error", message: e instanceof Error ? e.message : String(e) });
  }
}

/** Launch step: check, and install straight away when the user chose automatic updates. */
export async function updateOnLaunch() {
  const s = await checkForUpdate();
  if (s.status === "available" && (await updateSettings.autoInstall())) await installUpdate();
}
