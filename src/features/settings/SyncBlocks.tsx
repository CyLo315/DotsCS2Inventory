import { useEffect, useState } from "react";
import { SYNC_INTERVAL_MIN, syncSettingsService, type SyncSettings } from "../../services/inventorySync";
import { checkForUpdate, installUpdate, onUpdateState, updateSettings, updateState } from "../../services/updates";
import { call, isTauri } from "../../services/backend";
import { Icon } from "../../components/Icon";

/** Settings → Inventory sync: periodic check against Steam and the change notification. */
export function InventorySyncBlock() {
  const [s, setS] = useState<SyncSettings>({ enabled: true, notify: true });
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    syncSettingsService.get().then(setS).catch(() => {});
  }, []);
  const save = async (p: Partial<SyncSettings>) => {
    setS({ ...s, ...p });
    try {
      await syncSettingsService.set(p);
      setMsg("Saved");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="panel settings-block">
      <div className="settings-block__head">
        <Icon name="inventory" />
        <h2>Inventory sync</h2>
      </div>
      <p className="muted">
        Your Steam inventory is loaded on every launch. Items you add or remove in Steam are found by comparing with the last load: new items are
        marked New, and loadout slots that used a removed item keep the skin as Not owned.
      </p>
      <label className="toggle"><input type="checkbox" checked={s.enabled} onChange={(e) => save({ enabled: e.target.checked })} />Check for changes every {SYNC_INTERVAL_MIN} minutes while the app is open or in the tray</label>
      <label className="toggle"><input type="checkbox" checked={s.notify} onChange={(e) => save({ notify: e.target.checked })} />Show a Windows notification when items arrive or leave</label>
      {msg && <small className="muted">{msg}</small>}
    </section>
  );
}

/** Settings → Updates: current version, manual check and automatic installs. */
export function UpdatesBlock() {
  const [state, setState] = useState(updateState());
  const [auto, setAuto] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => onUpdateState(setState), []);
  useEffect(() => {
    updateSettings.autoInstall().then(setAuto).catch(() => {});
    if (isTauri()) call<{ version: string }>("app_info").then((i) => setVersion(i.version)).catch(() => {});
  }, []);
  const text =
    state.status === "checking" ? "Checking GitHub for a new version…"
    : state.status === "none" ? "You have the latest version."
    : state.status === "available" ? `Version ${state.version} is available.`
    : state.status === "downloading" ? `Downloading ${state.version}${state.percent !== null ? ` · ${state.percent}%` : "…"}`
    : state.status === "error" ? `Could not check for updates: ${state.message}`
    : "Checked on every launch.";
  return (
    <section className="panel settings-block">
      <div className="settings-block__head">
        <Icon name="refresh" />
        <h2>Updates</h2>
      </div>
      <p className="muted">
        DotsSkinSync {version ?? ""} checks GitHub for a new signed release every time it starts. Installing closes the app, runs the installer
        and opens the new version; your data stays.
      </p>
      <span className="detail__actions">
        <button className="btn" onClick={() => checkForUpdate()} disabled={state.status === "checking" || state.status === "downloading"}>Check now</button>
        {state.status === "available" && <button className="btn btn--primary" onClick={() => installUpdate()}>Update now</button>}
        <small className="muted">{text}</small>
      </span>
      <label className="toggle">
        <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); updateSettings.setAutoInstall(e.target.checked).catch(() => {}); }} />
        Install updates automatically when the app starts
      </label>
    </section>
  );
}
