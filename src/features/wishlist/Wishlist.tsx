import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { wishlistService } from "../../services";
import { useService } from "../../services/useService";
import type { WishlistEntry } from "../../services/types";
import { formatMoney, splitName } from "../../services/format";
import { Empty, ItemArt, Loading, PageHeader, PriceTag } from "../../components/ui";
import { Icon } from "../../components/Icon";

export function Wishlist() {
  const { data, loading } = useService(() => wishlistService.getWishlist(), []);
  const [entries, setEntries] = useState<WishlistEntry[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    if (data) setEntries(data);
  }, [data]);

  const update = (next: WishlistEntry[]) => {
    setEntries(next);
    wishlistService.save(next);
  };

  const hits = entries.filter((e) => e.currentPrice.amount <= e.targetPrice).length;

  return (
    <div className="page">
      <PageHeader
        title="Wishlist"
        subtitle={`${entries.length} items tracked · ${hits} at or below your target`}
        actions={<button className="btn" onClick={() => navigate("/market")}><Icon name="plus" />Add from market</button>}
      />
      {loading ? (
        <Loading />
      ) : entries.length === 0 ? (
        <Empty title="Your wishlist is empty" hint="Add items from the Market Explorer or an item's detail panel." />
      ) : (
        <div className="wish-list">
          {entries.map((e, idx) => {
            const n = splitName(e.skin.name);
            const diff = e.currentPrice.amount - e.targetPrice;
            const hit = diff <= 0;
            return (
              <div key={e.id} className={`wish ${hit ? "is-hit" : ""}`} style={{ ["--rarity" as string]: e.skin.rarity.color }}>
                <ItemArt src={e.skin.image} alt={e.skin.name} rarity={e.skin.rarity} size="md" />
                <div className="wish__name">
                  <strong>{n.weapon}</strong>
                  <span>{n.finish} · {e.wear}</span>
                </div>
                <PriceTag price={e.currentPrice} />
                <label className="wish__target">
                  <span className="label">Target (USD)</span>
                  <input
                    type="number"
                    min={0}
                    value={e.targetPrice}
                    onChange={(ev) => update(entries.map((x, i) => (i === idx ? { ...x, targetPrice: Number(ev.target.value) || 0 } : x)))}
                  />
                </label>
                <div className={`wish__gap ${hit ? "is-up" : ""}`}>
                  {hit ? "At target" : `${formatMoney(diff)} above target`}
                </div>
                <button
                  className={`chip ${e.alert ? "is-on" : ""}`}
                  onClick={() => update(entries.map((x, i) => (i === idx ? { ...x, alert: !x.alert } : x)))}
                  title="Price alerts arrive with live pricing"
                >
                  <Icon name="bell" size={14} />{e.alert ? "Alert on" : "Alert off"}
                </button>
                <button className="icon-btn" aria-label="Remove" onClick={() => update(entries.filter((_, i) => i !== idx))}>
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
