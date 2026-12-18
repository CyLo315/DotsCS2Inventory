import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { priceService, wishlistService } from "../../services";
import { useService } from "../../services/useService";
import type { WishlistEntry } from "../../services/types";
import { formatMoney, splitName } from "../../services/format";
import { bestPrice, marketName } from "../../services/prices";
import { isTauri } from "../../services/backend";
import { Empty, ItemArt, Loading, PageHeader, PriceTag } from "../../components/ui";
import { Icon } from "../../components/Icon";

export function Wishlist() {
  const { data, loading, origin } = useService(() => wishlistService.getWishlist(), []);
  const [entries, setEntries] = useState<WishlistEntry[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    if (data) setEntries(data);
  }, [data]);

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

  const updatePrices = async () => {
    const names = entries.map((e) => marketName(e.skin, e.wear));
    setErrors([]);
    setProgress(`Updating prices 0 / ${names.length}`);
    const r = await priceService.refreshMany(names, { onProgress: (d, t) => setProgress(`Updating prices ${d} / ${t}`) });
    const book = await priceService.cached(names);
    setEntries((list) => list.map((e) => ({ ...e, currentPrice: bestPrice(book.get(marketName(e.skin, e.wear)) ?? { steam: null, steamMedian: null, csfloat: null }) })));
    setErrors(r.errors.map((e) => `${e.source}: ${e.message}`));
    setProgress(null);
  };

  const priced = entries.filter((e) => e.currentPrice);
  const hits = priced.filter((e) => e.currentPrice!.amount <= e.targetPrice).length;

  return (
    <div className="page">
      <PageHeader
        title="Wishlist"
        sample={origin === "sample"}
        subtitle={`${entries.length} items tracked · ${hits} at or below your target`}
        actions={
          <>
            {isTauri() && entries.length > 0 && (
              <button className="btn" onClick={updatePrices} disabled={!!progress}>
                {progress ? <span className="spinner" /> : <Icon name="refresh" size={15} />}
                {progress ?? "Update prices"}
              </button>
            )}
            <button className="btn" onClick={() => navigate("/market")}><Icon name="plus" />Add from market</button>
          </>
        }
      />
      {errors.map((e) => <p key={e} className="form-error">{e}</p>)}
      {loading ? (
        <Loading />
      ) : entries.length === 0 ? (
        <Empty title="Your wishlist is empty" hint="Add items from the Market Explorer or an item's detail panel." />
      ) : (
        <div className="wish-list">
          {entries.map((e) => {
            const n = splitName(e.skin.name);
            const diff = e.currentPrice ? e.currentPrice.amount - e.targetPrice : null;
            const hit = diff !== null && diff <= 0;
            return (
              <div key={e.id} className={`wish ${hit ? "is-hit" : ""}`} style={{ ["--rarity" as string]: e.skin.rarity.color }}>
                <ItemArt src={e.skin.image} alt={e.skin.name} rarity={e.skin.rarity} size="md" />
                <div className="wish__name">
                  <strong>{n.weapon}</strong>
                  <span>{[n.finish, e.wear].filter(Boolean).join(" · ")}</span>
                </div>
                <PriceTag price={e.currentPrice} missing="No price yet, use Update prices" />
                <label className="wish__target">
                  <span className="label">Target (USD)</span>
                  <input type="number" min={0} value={e.targetPrice} onChange={(ev) => patch(e.id, { targetPrice: Number(ev.target.value) || 0 })} />
                </label>
                <div className={`wish__gap ${hit ? "is-up" : ""}`}>
                  {diff === null ? "—" : hit ? "At target" : `${formatMoney(diff)} above target`}
                </div>
                <button className={`chip ${e.alert ? "is-on" : ""}`} onClick={() => patch(e.id, { alert: !e.alert })} title="Highlights the item when the price reaches your target">
                  <Icon name="bell" size={14} />{e.alert ? "Alert on" : "Alert off"}
                </button>
                <button className="icon-btn" aria-label="Remove" onClick={() => remove(e.id)}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
