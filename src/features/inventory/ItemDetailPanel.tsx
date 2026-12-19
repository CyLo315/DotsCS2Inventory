import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { InventoryItem, ItemPrices as ItemPricesT } from "../../services/types";
import { ItemPrices } from "../../components/ItemPrices";
import { formatDate, formatMoney, splitName } from "../../services/format";
import { FloatBar, ItemArt, Loading, RarityTag, Sparkline, Tag, floatSourceLabel } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { priceService, wishlistService } from "../../services";
import { BackendError } from "../../services/backend";
import { openExternal } from "../../services/external";
import { bestPrice, itemValue, type CsfPage } from "../../services/prices";

type Sales = { page: CsfPage | null; error: { code: string; message: string } | null; loading: boolean };

/** Full item inspector shown beside the Inventory grid (replaces the old separate Item Inspector page). */
export function ItemDetailPanel({
  item,
  live,
  onClose,
  onPrev,
  onNext,
  onPrices,
}: {
  item: InventoryItem;
  live: boolean;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onPrices?: (p: ItemPricesT) => void;
}) {
  const navigate = useNavigate();
  const [wished, setWished] = useState(false);
  const [sales, setSales] = useState<Sales>({ page: null, error: null, loading: false });
  const n = splitName(item.skin.name);
  const isSkin = item.wear !== null;

  useEffect(() => {
    setWished(false);
    if (!live || !item.marketable) {
      setSales({ page: null, error: null, loading: false });
      return;
    }
    let gone = false;
    setSales({ page: null, error: null, loading: true });
    priceService
      .csfloatSales(item.marketHashName)
      .then((page) => !gone && setSales({ page, error: null, loading: false }))
      .catch((e) => !gone && setSales({ page: null, error: { code: e instanceof BackendError ? e.code : "unknown", message: (e as Error).message }, loading: false }));
    return () => {
      gone = true;
    };
  }, [item.assetId, item.marketHashName, item.marketable, live]);

  // Arrow keys step through the visible items; Escape closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, select, textarea")) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && onPrev) onPrev();
      else if (e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);

  const addWish = async () => {
    if (!item.wear) return;
    await wishlistService.add({
      id: `wish-${item.skin.id}-${item.wear}`,
      skin: item.skin,
      wear: item.wear,
      targetPrice: Math.round(itemValue(item) * 0.9 * 100) / 100,
      currentPrice: bestPrice(item.prices),
      alert: true,
      addedAt: new Date().toISOString(),
    });
    setWished(true);
  };

  const sold = [...(sales.page?.listings ?? [])].filter((l) => l.soldAt).sort((a, b) => (a.soldAt ?? "").localeCompare(b.soldAt ?? ""));
  const salePts = sold.map((l) => l.priceCents / 100);

  return (
    <aside className="detail detail--inspector" style={{ ["--rarity" as string]: item.skin.rarity.color }} aria-label="Item inspector">
      <div className="detail__head">
        <RarityTag rarity={item.skin.rarity} />
        <span className="detail__nav">
          <button className="icon-btn" onClick={onPrev} disabled={!onPrev} aria-label="Previous item" title="Previous (←)"><Icon name="chevron-left" /></button>
          <button className="icon-btn" onClick={onNext} disabled={!onNext} aria-label="Next item" title="Next (→)"><Icon name="chevron-right" /></button>
          <button className="icon-btn" onClick={onClose} aria-label="Close inspector" title="Close (Esc)"><Icon name="close" /></button>
        </span>
      </div>

      <ItemArt src={item.skin.image} alt={item.skin.name} rarity={item.skin.rarity} size="lg" />
      <small className="inspector__note">Official 2D artwork. The in-game look depends on float, pattern and lighting; use Inspect in CS2 for the 3D view.</small>
      <h2 className="detail__title">
        {item.stattrak && <span className="st">StatTrak™ </span>}
        {item.souvenir && <span className="st">Souvenir </span>}
        {n.weapon}
        {n.finish && <span>{n.finish}</span>}
      </h2>
      {item.nameTag && <p className="muted">Name tag: “{item.nameTag}”</p>}
      <div className="detail__tags">
        <Tag tone="ok">Owned</Tag>
        {item.wear && <Tag>{item.wear}</Tag>}
        <Tag>{item.itemType || item.skin.category}</Tag>
        {item.skin.pattern && <Tag>Pattern {item.skin.pattern}</Tag>}
        {item.tradable ? <Tag tone="ok">Tradable</Tag> : <Tag tone="warn">Not tradable yet</Tag>}
        {!item.marketable && <Tag>Not marketable</Tag>}
      </div>

      <div className="detail__actions">
        <button className="btn btn--primary" disabled={!item.inspectLink} onClick={() => item.inspectLink && openExternal(item.inspectLink)} title={item.inspectLink ? "Opens CS2 and inspects this item" : "This item has no inspect link"}>
          <Icon name="external" />Inspect in CS2
        </button>
        {isSkin && (
          <button className="btn btn--ghost" onClick={addWish} disabled={wished}><Icon name={wished ? "check" : "wishlist"} />{wished ? "On wishlist" : "Wishlist"}</button>
        )}
      </div>

      {isSkin && (
        <div className="detail__section">
          <span className="label">Float value</span>
          {item.float !== null ? <FloatBar value={item.float} min={item.skin.minFloat} max={item.skin.maxFloat} /> : <span className="float-na">Not available</span>}
          <span className="float-src">{floatSourceLabel(item.floatSource)}</span>
        </div>
      )}

      <div className="fact-grid detail__facts">
        <div className="fact"><span className="label">Paint seed</span><strong className="mono">{item.paintSeed ?? "—"}</strong></div>
        <div className="fact"><span className="label">Float cap</span><strong className="mono">{isSkin ? `${item.skin.minFloat.toFixed(2)}–${item.skin.maxFloat.toFixed(2)}` : "—"}</strong></div>
        <div className="fact"><span className="label">StatTrak™</span><strong>{item.stattrakKills !== null ? `${item.stattrakKills.toLocaleString()} kills` : item.stattrak ? "Yes" : "No"}</strong></div>
        <div className="fact"><span className="label">Paint index</span><strong className="mono">{item.paintIndex ?? item.skin.paintIndex ?? "—"}</strong></div>
        <div className="fact"><span className="label">Collection</span><strong>{item.collection ?? "—"}</strong></div>
        <div className="fact"><span className="label">Asset ID</span><strong className="mono">{item.assetId}</strong></div>
      </div>

      <div className="detail__section">
        <span className="label">Stickers and charms · {item.stickers.length} applied</span>
        {item.stickers.length === 0 ? (
          <p className="muted">None on this item.</p>
        ) : (
          <ul className="detail__stickers">
            {item.stickers.map((s) => (
              <li key={s.slot}>
                {s.sticker.image && <img src={s.sticker.image} alt="" width={40} height={40} />}
                <span>{s.sticker.name.replace(/^(Sticker|Patch|Charm) \| /, "")}</span>
                <small>{s.wear > 0 ? `${Math.round(s.wear * 100)}% scraped` : "No scrape"}</small>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="detail__section">
        <span className="label">Market prices</span>
        <div className="detail__prices">
          <ItemPrices key={item.assetId} name={item.marketHashName} prices={item.prices} onUpdated={onPrices} />
        </div>
      </div>

      {live && item.marketable && (
        <div className="detail__section">
          <span className="label">Recent CSFloat sales · USD</span>
          {sales.loading ? (
            <Loading label="Loading CSFloat sales…" />
          ) : sales.error ? (
            <div className="notice">
              <Icon name="info" size={16} />
              <div>
                <strong>{sales.error.code === "csfloat_key_missing" ? "Add your CSFloat API key to see recent sales" : "CSFloat sales are not available"}</strong>
                <span>{sales.error.message}</span>
              </div>
              {sales.error.code === "csfloat_key_missing" && <button className="btn" onClick={() => navigate("/settings")}>Open Settings</button>}
            </div>
          ) : sold.length === 0 ? (
            <p className="muted">No recent CSFloat sales for this exact item.</p>
          ) : (
            <>
              <Sparkline points={salePts} height={80} width={440} />
              <div className="history-range">
                <span>{sold.length} sales · {formatDate(sold[0].soldAt!)} to {formatDate(sold[sold.length - 1].soldAt!)}</span>
                <span>Low {formatMoney(Math.min(...salePts))} · High {formatMoney(Math.max(...salePts))}</span>
              </div>
              <ul className="sales-list">
                {[...sold].reverse().slice(0, 6).map((s) => (
                  <li key={s.id}>
                    <span className="mono">{formatMoney(s.priceCents / 100)} USD</span>
                    <span className="muted">{s.float !== null ? `Float ${s.float.toFixed(5)}` : ""}</span>
                    <span className="muted">{formatDate(s.soldAt!)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <small className="muted">Steam price history needs a logged-in Steam session, which this app never uses.</small>
        </div>
      )}
    </aside>
  );
}
