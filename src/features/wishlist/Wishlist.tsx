import { useEffect, useState } from "react";
import { priceService, wishlistService } from "../../services";
import { useService } from "../../services/useService";
import type { WishlistEntry } from "../../services/types";
import { formatDate, formatMoney, splitName, timeAgo } from "../../services/format";
import { bestPrice, marketName, type PriceEntry } from "../../services/prices";
import { isTauri } from "../../services/backend";
import { checkNow, lastWishlistCheck, onWishlistCheck, type CheckResult } from "../../services/alerts";
import { Empty, ItemArt, Loading, PageHeader, PriceTag, Sparkline } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { AddWishModal } from "./AddWishModal";

export function Wishlist() {
  const [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const { data, loading, origin } = useService(() => wishlistService.getWishlist(), [reload]);
  const [entries, setEntries] = useState<WishlistEntry[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [check, setCheck] = useState<CheckResult | null>(lastWishlistCheck());
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (data) setEntries(data);
  }, [data]);
  useEffect(() => onWishlistCheck(setCheck), []);

  const patch = (id: string, p: Partial<WishlistEntry>) => {
    const next = entries.map((e) => (e.id === id ? { ...e, ...p } : e));
    setEntries(next);
    const e = next.find((x) => x.id === id);
    if (e) wishlistService.update(id, e.targetPrice, e.alert).catch((err) => console.error(err));
  };
  const remove = (id: string) => {
    setEntries(entries.filter((e) => e.id !== id));
    wishlistService.remove(id).catch((err) => console.error(err));
  };

  const reloadPrices = async () => {
    const names = entries.map((e) => marketName(e.skin, e.wear));
    const book = await priceService.cached(names);
    setEntries((list) => list.map((e) => ({ ...e, currentPrice: bestPrice(book.get(marketName(e.skin, e.wear)) ?? { steam: null, steamMedian: null, csfloat: null }) })));
  };

  const updatePrices = async () => {
    const names = entries.map((e) => marketName(e.skin, e.wear));
    setErrors([]);
    setProgress(`Updating prices 0 / ${names.length}`);
    const r = await priceService.refreshMany(names, { onProgress: (d, t) => setProgress(`Updating prices ${d} / ${t}`) });
    await reloadPrices();
    setErrors(r.errors.map((e) => `${e.source}: ${e.message}`));
    setProgress(null);
  };

  const runCheck = async () => {
    setProgress("Checking alerts…");
    const r = await checkNow();
    setCheck(r);
    // Picks up fresh prices and the "Alerted" stamps the check just wrote.
    setEntries((await wishlistService.getWishlist()).data);
    setProgress(null);
  };

  const priced = entries.filter((e) => e.currentPrice);
  const hits = priced.filter((e) => e.currentPrice!.amount <= e.targetPrice).length;
  const projected = priced.reduce((s, e) => s + e.currentPrice!.amount, 0);
  const atTarget = entries.reduce((s, e) => s + e.targetPrice, 0);

  return (
    <div className="page">
      <PageHeader
        title="Wishlist"
        sample={origin === "sample"}
        subtitle={`${entries.length} ${entries.length === 1 ? "item" : "items"} tracked · ${hits} at or below your target`}
        actions={
          <>
            {isTauri() && entries.length > 0 && (
              <>
                <button className="btn" onClick={runCheck} disabled={!!progress} title="Checks alert items now (also runs on a schedule)">
                  <Icon name="bell" size={15} />Check alerts now
                </button>
                <button className="btn" onClick={updatePrices} disabled={!!progress}>
                  {progress ? <span className="spinner" /> : <Icon name="refresh" size={15} />}
                  {progress ?? "Update prices"}
                </button>
              </>
            )}
            <button className="btn btn--primary" onClick={() => setAdding(true)}><Icon name="plus" />Add item</button>
          </>
        }
      />

      {entries.length > 0 && (
        <section className="wish-summary">
          <div><span className="label">Projected cost at current prices</span><strong>{formatMoney(projected)} USD</strong><small className="muted">{priced.length} of {entries.length} priced · CSFloat lowest, else Steam lowest</small></div>
          <div><span className="label">Cost at your targets</span><strong>{formatMoney(atTarget)} USD</strong></div>
          <div>
            <span className="label">Alerts</span>
            <strong>{entries.filter((e) => e.alert).length} on</strong>
            <small className="muted">
              {check ? `Last check ${timeAgo(check.at)}: ${check.checked} checked, ${check.alerted.length} hit${check.errors.length ? `, ${check.errors.length} errors` : ""}` : "Checked on a schedule while the app runs or sits in the tray"}
            </small>
          </div>
        </section>
      )}
      {errors.map((e) => <p key={e} className="form-error">{e}</p>)}
      {check?.errors.slice(0, 3).map((e) => <p key={e} className="muted">{e}</p>)}

      {adding && <AddWishModal onClose={() => setAdding(false)} onAdded={() => setReload((n) => n + 1)} />}

      {loading ? (
        <Loading />
      ) : entries.length === 0 ? (
        <Empty title="Your wishlist is empty" hint="Use Add item, the Wishlist button on an item in your Inventory, the Combo Finder or a sticker craft." />
      ) : (
        <div className="wish-list">
          {entries.map((e) => {
            const n = splitName(e.skin.name);
            const diff = e.currentPrice ? e.currentPrice.amount - e.targetPrice : null;
            const hit = diff !== null && diff <= 0;
            const reqs = [e.floatMin != null || e.floatMax != null ? `float ${e.floatMin ?? 0}–${e.floatMax ?? 1}` : "", e.paintSeed != null ? `seed ${e.paintSeed}` : ""].filter(Boolean).join(", ");
            return (
              <div key={e.id} className="wish-wrap">
                <div className={`wish ${hit ? "is-hit" : ""}`} style={{ ["--rarity" as string]: e.skin.rarity.color }}>
                  <ItemArt src={e.skin.image} alt={e.skin.name} rarity={e.skin.rarity} size="md" />
                  <div className="wish__name">
                    <strong>{n.weapon}</strong>
                    <span>{[n.finish, e.wear].filter(Boolean).join(" · ")}</span>
                    {reqs && <small className="muted">Needs {reqs}</small>}
                  </div>
                  <PriceTag price={e.currentPrice} missing="No price yet, use Update prices" />
                  <label className="wish__target">
                    <span className="label">Target (USD)</span>
                    <input type="number" min={0} value={e.targetPrice} onChange={(ev) => patch(e.id, { targetPrice: Number(ev.target.value) || 0 })} />
                  </label>
                  <div className={`wish__gap ${hit ? "is-up" : ""}`}>
                    {diff === null ? "—" : hit ? "At target" : `${formatMoney(diff)} above target`}
                    {e.lastAlertAt && <small className="muted">Alerted {timeAgo(e.lastAlertAt)}</small>}
                  </div>
                  <button className={`chip ${e.alert ? "is-on" : ""}`} onClick={() => patch(e.id, { alert: !e.alert })} title="Windows notification when the price reaches your target">
                    <Icon name="bell" size={14} />{e.alert ? "Alert on" : "Alert off"}
                  </button>
                  <button className="icon-btn" title="Requirements and price history" aria-label="More" onClick={() => setOpen(open === e.id ? null : e.id)}>
                    <Icon name="list" size={16} />
                  </button>
                  <button className="icon-btn" aria-label="Remove" onClick={() => remove(e.id)}>
                    <Icon name="trash" size={16} />
                  </button>
                </div>
                {open === e.id && <WishDetails entry={e} onSaved={(p) => setEntries(entries.map((x) => (x.id === e.id ? { ...x, ...p } : x)))} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function WishDetails({ entry, onSaved }: { entry: WishlistEntry; onSaved: (p: Partial<WishlistEntry>) => void }) {
  const [min, setMin] = useState(entry.floatMin != null ? String(entry.floatMin) : "");
  const [max, setMax] = useState(entry.floatMax != null ? String(entry.floatMax) : "");
  const [seed, setSeed] = useState(entry.paintSeed != null ? String(entry.paintSeed) : "");
  const [msg, setMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<PriceEntry[]>([]);
  const name = marketName(entry.skin, entry.wear);

  useEffect(() => {
    priceService.history(name).then(setHistory).catch(() => {});
  }, [name]);

  const save = async () => {
    const num = (s: string) => (s.trim() === "" ? null : Number(s));
    try {
      await wishlistService.setRequirements(entry.id, num(min), num(max), num(seed));
      onSaved({ floatMin: num(min), floatMax: num(max), paintSeed: num(seed) });
      setMsg("Saved. Float and seed are checked against CSFloat listings when a CSFloat key is saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const series = history.filter((h) => h.source === "steam" && h.priceType === "lowest listing");
  const pts = series.map((h) => h.amountCents / 100);
  return (
    <div className="wish-details">
      {entry.wear && (
        <div className="wish-details__req">
          <span className="label">Requirements (optional)</span>
          <div className="range-pair">
            <input type="number" step={0.001} min={0} max={1} placeholder="Float min" value={min} onChange={(e) => setMin(e.target.value)} />
            <span>to</span>
            <input type="number" step={0.001} min={0} max={1} placeholder="Float max" value={max} onChange={(e) => setMax(e.target.value)} />
          </div>
          <input type="number" min={0} max={1000} placeholder="Paint seed" value={seed} onChange={(e) => setSeed(e.target.value)} />
          <button className="btn" onClick={save}>Save requirements</button>
          {msg && <small className="muted">{msg}</small>}
        </div>
      )}
      <div className="wish-details__hist">
        <span className="label">Price over time · our own snapshots of the Steam lowest listing</span>
        {pts.length >= 2 ? (
          <>
            <Sparkline points={pts} height={70} width={520} />
            <small className="muted">
              {pts.length} snapshots from {formatDate(series[0].retrievedAt)} to {formatDate(series[series.length - 1].retrievedAt)} · low {formatMoney(Math.min(...pts))} · high {formatMoney(Math.max(...pts))} {series[0].currency}
            </small>
          </>
        ) : (
          <small className="muted">{pts.length === 1 ? "One snapshot so far; the history grows each time the price is updated." : "No snapshots yet. Use Update prices."}</small>
        )}
      </div>
    </div>
  );
}
