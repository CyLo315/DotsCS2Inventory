// Real market prices for one item: Steam lowest/median/volume, CSFloat lowest, fee-adjusted estimates.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { ItemPrices as Prices } from "../services/types";
import { BackendError } from "../services/backend";
import { feeService, priceService } from "../services/prices";
import { DEFAULT_FEES, csfloatReceive, steamReceive, type Fees } from "../services/fees";
import { formatMoney } from "../services/format";
import { PriceTag } from "./ui";
import { Icon } from "./Icon";

export function ItemPrices({ name, prices, onUpdated }: { name: string; prices: Prices; onUpdated?: (p: Prices) => void }) {
  const navigate = useNavigate();
  const [fees, setFees] = useState<Fees>(DEFAULT_FEES);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<{ code: string; message: string }[]>([]);

  useEffect(() => {
    feeService.get().then(setFees).catch(() => {});
  }, []);

  const update = async () => {
    setBusy(true);
    setNotes([]);
    const next: Prices = { ...prices };
    const problems: { code: string; message: string }[] = [];
    try {
      const s = await priceService.steam(name, true);
      next.steam = s.steam;
      next.steamMedian = s.steamMedian;
    } catch (e) {
      problems.push({ code: e instanceof BackendError ? e.code : "unknown", message: `Steam: ${(e as Error).message}` });
    }
    try {
      next.skinport = (await priceService.skinport([name])).get(name)?.skinport ?? next.skinport;
    } catch (e) {
      problems.push({ code: e instanceof BackendError ? e.code : "unknown", message: `Skinport: ${(e as Error).message}` });
    }
    try {
      next.csfloat = await priceService.csfloat(name, true);
    } catch (e) {
      problems.push({ code: e instanceof BackendError ? e.code : "unknown", message: `CSFloat: ${(e as Error).message}` });
    }
    setNotes(problems);
    onUpdated?.(next);
    setBusy(false);
  };

  const steamCents = prices.steam ? Math.round(prices.steam.amount * 100) : null;
  const csfCents = prices.csfloat ? Math.round(prices.csfloat.amount * 100) : null;
  const keyMissing = notes.some((n) => n.code === "csfloat_key_missing");

  return (
    <div className="item-prices">
      <div className="item-prices__grid">
        <div>
          <span className="label">Steam lowest listing</span>
          <PriceTag price={prices.steam} />
        </div>
        <div>
          <span className="label">Steam median sale (24 h)</span>
          <PriceTag price={prices.steamMedian} missing="No recent sales" />
          {prices.steamMedian?.volume != null && <small className="muted">{prices.steamMedian.volume} sold in 24 h</small>}
        </div>
        <div>
          <span className="label">CSFloat lowest listing</span>
          <PriceTag price={prices.csfloat} />
        </div>
        <div>
          <span className="label">Skinport lowest listing</span>
          <PriceTag price={prices.skinport} missing="No Skinport listing" />
        </div>
      </div>
      {(steamCents !== null || csfCents !== null) && (
        <div className="item-prices__receive">
          <span className="label">You'd receive if sold at that price (estimate)</span>
          {steamCents !== null && prices.steam && (
            <span>
              Steam: {formatMoney(steamReceive(steamCents, fees) / 100, prices.steam.currency)} {prices.steam.currency}
              <small className="muted"> after {fees.steamPct}% Steam + {fees.gamePct}% CS2 fee</small>
            </span>
          )}
          {csfCents !== null && (
            <span>
              CSFloat: {formatMoney(csfloatReceive(csfCents, fees) / 100)} USD<small className="muted"> after {fees.csfloatPct}% seller fee</small>
            </span>
          )}
        </div>
      )}
      <div className="item-prices__actions">
        <button className="btn" onClick={update} disabled={busy}>
          {busy ? <span className="spinner" /> : <Icon name="refresh" size={15} />}
          {busy ? "Asking Steam, Skinport and CSFloat…" : "Update price"}
        </button>
        {keyMissing && <button className="link-btn" onClick={() => navigate("/settings")}>Add CSFloat API key <Icon name="arrowRight" size={13} /></button>}
      </div>
      {notes.map((n) => <small key={n.message} className={n.code === "not_found" ? "muted" : "form-error"}>{n.message}</small>)}
    </div>
  );
}
