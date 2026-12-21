import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSession } from "../../app/session";
import type { CatalogStatus, Currency, SecretStatus } from "../../services/types";
import { catalogService, feeService, priceService, secretsService } from "../../services";
import { DEFAULT_FEES, type Fees } from "../../services/fees";
import { DEFAULT_ALERT_SETTINGS, alertSettingsService, testNotification, type AlertSettings } from "../../services/alerts";
import { openExternal } from "../../services/external";
import { formatDate } from "../../services/format";
import { CSFLOAT_URL, DISCORD_INVITE_URL } from "../../config/links";
import { Avatar, PageHeader, SampleBadge, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { AppearanceBlock } from "./AppearanceBlock";
import { InventorySyncBlock, UpdatesBlock } from "./SyncBlocks";

const CURRENCIES: Currency[] = ["USD", "EUR", "GBP", "CAD", "AUD"];

export function Settings() {
  const { profile, currency, setCurrency, signOut, discordJoined, setDiscord } = useSession();
  const navigate = useNavigate();

  return (
    <div className="page page--narrow">
      <PageHeader title="Settings" subtitle="Account, data sources and preferences." />

      <section className="panel settings-block">
        <div className="settings-block__head">
          <Icon name="user" />
          <h2>Steam account</h2>
        </div>
        {profile && (
          <div className="signed-in">
            <Avatar url={profile.avatarUrl} initial={profile.avatarInitial} large />
            <div>
              <strong>{profile.personaName}</strong>
              <small>Steam ID {profile.steamId}</small>
            </div>
            {profile.isSample && <SampleBadge label="Simulated sign-in" />}
          </div>
        )}
        <p className="muted">Dots is read-only. It never asks for your Steam password and cannot trade or move items.</p>
        <button
          className="btn btn--ghost"
          onClick={async () => {
            await signOut();
            navigate("/welcome");
          }}
        >
          Sign out
        </button>
      </section>

      <ApiKeys />

      <section className="panel settings-block">
        <div className="settings-block__head">
          <Icon name="market" />
          <h2>Currency</h2>
        </div>
        <p className="muted">Steam Market prices are requested in this currency. CSFloat prices are always in USD. Prices already stored in another currency are fetched again when you update.</p>
        <div className="chips">
          {CURRENCIES.map((c) => (
            <button key={c} className={`chip ${currency === c ? "is-on" : ""}`} onClick={() => setCurrency(c)}>{c}</button>
          ))}
        </div>
      </section>

      <AppearanceBlock />

      <InventorySyncBlock />

      <AlertsBlock />

      <UpdatesBlock />

      <FeesBlock />

      <CatalogBlock />

      <section className="panel settings-block">
        <div className="settings-block__head">
          <Icon name="chat" />
          <h2>Community</h2>
          {discordJoined && <Tag tone="ok">Joined</Tag>}
        </div>
        <p className="muted">News, bug reports and loadout sharing on the Dots Discord.</p>
        <button
          className="btn btn--primary"
          onClick={async () => {
            await openExternal(DISCORD_INVITE_URL);
            await setDiscord("joined");
          }}
        >
          <Icon name="external" />Join Discord
        </button>
      </section>

      <section className="panel settings-block">
        <div className="settings-block__head">
          <Icon name="info" />
          <h2>Data</h2>
        </div>
        <p className="muted">
          Loadouts, wishlist, sticker crafts, settings, your inventory and market prices are saved on this PC. Prices come from the
          Steam Community Market (no login) and CSFloat (your API key) and are reused for up to 6 hours.
        </p>
      </section>
    </div>
  );
}

function ApiKeys() {
  const [status, setStatus] = useState<SecretStatus | null>(null);
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    secretsService.status().then(setStatus).catch((e) => setMsg({ ok: false, text: String(e.message ?? e) }));
  }, []);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await secretsService.set("csfloat_api_key", value);
      priceService.resetKeyState();
      setValue("");
      setStatus(await secretsService.status());
      setMsg({ ok: true, text: "Saved in Windows Credential Manager." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    setBusy(true);
    try {
      await secretsService.clear("csfloat_api_key");
      priceService.resetKeyState();
      setStatus(await secretsService.status());
      setMsg({ ok: true, text: "Key removed." });
    } finally {
      setBusy(false);
    }
  };

  const isSet = !!status?.csfloatApiKey;
  return (
    <section className="panel settings-block">
      <div className="settings-block__head">
        <Icon name="key" />
        <h2>CSFloat API key</h2>
        <Tag>Optional</Tag>
        {status?.available && (
          <span className={`key-status ${isSet ? "is-set" : ""}`}>
            <Icon name={isSet ? "check" : "lock"} size={14} />
            {isSet ? "Set" : "Not set"}
          </span>
        )}
      </div>
      <p className="muted">Needed for CSFloat listings (float, seed, stickers). Create one in your CSFloat profile under Developers.</p>
      <div className="key-field">
        <input
          type={show ? "text" : "password"}
          placeholder={isSet ? "A key is saved. Paste a new one to replace it" : "Paste your CSFloat API key"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          disabled={!status?.available || busy}
        />
        <button className="btn btn--ghost" onClick={() => setShow(!show)} disabled={!value}>{show ? "Hide" : "Show"}</button>
        <button className="btn btn--primary" onClick={save} disabled={!status?.available || busy || value.trim().length === 0}>Save</button>
        {isSet && <button className="btn" onClick={clear} disabled={busy}>Remove</button>}
      </div>
      {msg && <span className={msg.ok ? "form-ok" : "form-error"}>{msg.text}</span>}
      <small className="muted">
        {status?.available === false
          ? "Saving keys works in the desktop app only."
          : "Stored in Windows Credential Manager by the app's Rust side. The app never shows the saved key again."}
      </small>
      <button className="link-btn" onClick={() => openExternal(CSFLOAT_URL)}>Open CSFloat <Icon name="external" size={13} /></button>
    </section>
  );
}

function CatalogBlock() {
  const [status, setStatus] = useState<CatalogStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The first download runs in the background at startup; refresh until it lands.
  const downloading = !!status && status.skins === 0 && !status.syncedAt;
  useEffect(() => {
    const load = () => catalogService.status().then(setStatus).catch((e) => setError(String(e.message ?? e)));
    load();
    const t = setInterval(() => {
      if (downloading) load();
    }, 3000);
    return () => clearInterval(t);
  }, [downloading]);

  if (!status && !error) return null;

  const sync = async () => {
    setBusy(true);
    setError(null);
    try {
      setStatus(await catalogService.sync(true));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel settings-block">
      <div className="settings-block__head">
        <Icon name="refresh" />
        <h2>Item catalogue</h2>
        {status && (downloading ? <Tag>Downloading…</Tag> : status.stale ? <Tag tone="warn">Update due</Tag> : <Tag tone="ok">Up to date</Tag>)}
      </div>
      <p className="muted">Skin and sticker names, rarities, float ranges and images from the CSGO-API dataset. Refreshed weekly.</p>
      {status && (
        <div className="catalog-stats">
          <div><span className="label">Skins</span><strong>{status.skins.toLocaleString()}</strong></div>
          <div><span className="label">Stickers</span><strong>{status.stickers.toLocaleString()}</strong></div>
          <div><span className="label">Collections</span><strong>{status.collections.toLocaleString()}</strong></div>
          <div><span className="label">Last update</span><strong>{status.syncedAt ? formatDate(status.syncedAt) : "Never"}</strong></div>
        </div>
      )}
      {error && <span className="form-error">{error}</span>}
      <button className="btn" onClick={sync} disabled={busy}>
        {busy ? <span className="spinner" /> : <Icon name="refresh" size={15} />}
        {busy ? "Updating…" : "Update now"}
      </button>
    </section>
  );
}

function FeesBlock() {
  const [fees, setFees] = useState<Fees>(DEFAULT_FEES);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    feeService.get().then(setFees).catch(() => {});
  }, []);
  const save = async (key: keyof Fees, raw: string) => {
    const pct = Number(raw);
    if (Number.isNaN(pct) || pct < 0 || pct > 50) return;
    setFees((f) => ({ ...f, [key]: pct }));
    try {
      await feeService.set(key, pct);
      setSaved("Saved");
    } catch (e) {
      setSaved(e instanceof Error ? e.message : String(e));
    }
  };
  const field = (key: keyof Fees, label: string) => (
    <label className="fee-field">
      <span className="label">{label}</span>
      <input type="number" min={0} max={50} step={0.1} defaultValue={fees[key]} key={`${key}-${fees[key]}`} onBlur={(e) => save(key, e.target.value)} />
    </label>
  );
  return (
    <section className="panel settings-block">
      <div className="settings-block__head">
        <Icon name="market" />
        <h2>Selling fees for estimates</h2>
      </div>
      <p className="muted">
        Used for the "you'd receive" estimates. Defaults checked on 18 Dec 2026: Steam 5% + CS2 game fee 10%, CSFloat seller fee 2%. Valve's rebuilt
        Market lets games change their fee, so check it if estimates look off.
      </p>
      <div className="fee-fields">
        {field("steamPct", "Steam fee %")}
        {field("gamePct", "CS2 game fee %")}
        {field("csfloatPct", "CSFloat seller fee %")}
      </div>
      {saved && <small className="muted">{saved}</small>}
    </section>
  );
}

function AlertsBlock() {
  const [s, setS] = useState<AlertSettings>(DEFAULT_ALERT_SETTINGS);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    alertSettingsService.get().then(setS).catch(() => {});
  }, []);
  const save = async (p: Partial<AlertSettings>) => {
    setS({ ...s, ...p });
    try {
      await alertSettingsService.set(p);
      setMsg("Saved");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="panel settings-block">
      <div className="settings-block__head">
        <Icon name="bell" />
        <h2>Wishlist alerts</h2>
      </div>
      <p className="muted">
        Wishlist items with "Alert on" are checked on a schedule while the app is open or in the tray, and a Windows notification appears when a price
        reaches your target. Each check asks Steam about one item every few seconds.
      </p>
      <label className="toggle"><input type="checkbox" checked={s.enabled} onChange={(e) => save({ enabled: e.target.checked })} />Check wishlist prices automatically</label>
      <label className="fee-field">
        <span className="label">Check every</span>
        <select value={s.intervalMin} onChange={(e) => save({ intervalMin: Number(e.target.value) })}>
          {[15, 30, 60, 120, 360, 720].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? "" : "s"}`}</option>)}
        </select>
      </label>
      <label className="toggle"><input type="checkbox" checked={s.closeToTray} onChange={(e) => save({ closeToTray: e.target.checked })} />Closing the window keeps the app in the tray (quit from the tray icon)</label>
      <button className="btn btn--ghost" onClick={() => testNotification().then((ok) => setMsg(ok ? "Test notification sent." : "Windows did not allow notifications for the app."))}>Send a test notification</button>
      {msg && <small className="muted">{msg}</small>}
    </section>
  );
}
