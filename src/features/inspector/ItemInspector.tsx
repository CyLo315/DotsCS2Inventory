import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { inventoryService, priceService } from "../../services";
import { useService } from "../../services/useService";
import { formatDate, formatMoney, splitName } from "../../services/format";
import { Empty, FloatBar, ItemArt, Loading, PageHeader, RarityTag, SampleBadge, Sparkline, Tag, floatSourceLabel } from "../../components/ui";
import { ItemPrices } from "../../components/ItemPrices";
import { BackendError } from "../../services/backend";
import type { CsfPage } from "../../services/prices";
import type { ItemPrices as Prices } from "../../services/types";
import { Icon } from "../../components/Icon";
import { openExternal } from "../../services/external";
import { itemValue } from "../../services/prices";

export function ItemInspector() {
  const { assetId } = useParams();
  const navigate = useNavigate();
  const inv = useService(() => inventoryService.getInventory(), []);
  const item = inv.data?.find((i) => i.assetId === assetId) ?? [...(inv.data ?? [])].sort((a, b) => itemValue(b) - itemValue(a))[0];
  const live = inv.origin === "live";
  const [prices, setPrices] = useState<Prices | null>(null);
  const [sales, setSales] = useState<{ page: CsfPage | null; error: { code: string; message: string } | null; loading: boolean }>({ page: null, error: null, loading: false });

  useEffect(() => {
    setPrices(item?.prices ?? null);
    if (!item || !live) return;
    setSales({ page: null, error: null, loading: true });
    priceService
      .csfloatSales(item.marketHashName)
      .then((page) => setSales({ page, error: null, loading: false }))
      .catch((e) => setSales({ page: null, error: { code: e instanceof BackendError ? e.code : "unknown", message: (e as Error).message }, loading: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.assetId, live]);

  if (inv.loading) return <div className="page"><PageHeader title="Item Inspector" /><Loading /></div>;
  if (!item) return <div className="page"><PageHeader title="Item Inspector" sample={false} /><Empty title="No items to inspect" hint={inv.error ?? "Your inventory is empty or not loaded yet."} /></div>;

  const n = splitName(item.skin.name);
  const samplePts = live ? [] : priceService.sampleHistory(item.assetId, itemValue(item)).map((p) => p.amount);
  const sold = [...(sales.page?.listings ?? [])].filter((l) => l.soldAt).sort((a, b) => (a.soldAt ?? "").localeCompare(b.soldAt ?? ""));
  const salePts = sold.map((l) => l.priceCents / 100);
  const isSkin = item.wear !== null;

  return (
    <div className="page">
      <PageHeader
        title="Item Inspector"
        sample={!live}
        subtitle="Full detail for one item: float, pattern, stickers and price history."
        actions={
          <>
            {live && <SampleBadge label="Sample prices" />}
            <select value={item.assetId} onChange={(e) => navigate(`/inspect/${e.target.value}`)} aria-label="Choose item">
              {inv.data?.map((i) => <option key={i.assetId} value={i.assetId}>{i.marketHashName || i.skin.name}</option>)}
            </select>
          </>
        }
      />

      <div className="inspector" style={{ ["--rarity" as string]: item.skin.rarity.color }}>
        <section className="inspector__stage">
          <small className="inspector__note">Official 2D artwork. In-game look depends on float, pattern seed and lighting; use Inspect in CS2 for the 3D view.</small>
          <ItemArt src={item.skin.image} alt={item.skin.name} rarity={item.skin.rarity} size="xl" />
          <div className="inspector__title">
            <RarityTag rarity={item.skin.rarity} />
            <h2>
              {item.stattrak && <span className="st">StatTrak™ </span>}
              {item.souvenir && <span className="st">Souvenir </span>}
              {n.weapon} {n.finish && <span>| {n.finish}</span>}
            </h2>
            {item.nameTag && <p className="muted">Name tag: “{item.nameTag}”</p>}
            <div className="detail__tags">
              {item.wear && <Tag>{item.wear}</Tag>}
              <Tag>{item.itemType || item.skin.category}</Tag>
              {item.skin.pattern && <Tag>Pattern {item.skin.pattern}</Tag>}
              {item.tradable ? <Tag tone="ok">Tradable</Tag> : <Tag tone="warn">Not tradable yet</Tag>}
            </div>
          </div>
        </section>

        <section className="inspector__facts panel">
          {isSkin && (
            <div className="fact">
              <span className="label">Float value</span>
              {item.float !== null ? <FloatBar value={item.float} min={item.skin.minFloat} max={item.skin.maxFloat} /> : <span className="float-na">Not available</span>}
              <span className="float-src">{floatSourceLabel(item.floatSource)}</span>
            </div>
          )}
          <div className="fact-grid">
            <div className="fact"><span className="label">Paint seed</span><strong className="mono">{item.paintSeed ?? "—"}</strong></div>
            <div className="fact"><span className="label">Float cap</span><strong className="mono">{isSkin ? `${item.skin.minFloat.toFixed(2)}–${item.skin.maxFloat.toFixed(2)}` : "—"}</strong></div>
            <div className="fact"><span className="label">StatTrak™</span><strong>{item.stattrakKills !== null ? `${item.stattrakKills.toLocaleString()} kills` : item.stattrak ? "Yes" : "No"}</strong></div>
            <div className="fact"><span className="label">Paint index</span><strong className="mono">{item.paintIndex ?? item.skin.paintIndex ?? "—"}</strong></div>
            <div className="fact"><span className="label">Collection</span><strong>{item.collection ?? "—"}</strong></div>
            <div className="fact"><span className="label">Asset ID</span><strong className="mono">{item.assetId}</strong></div>
          </div>
          <button className="btn" disabled={!item.inspectLink} onClick={() => item.inspectLink && openExternal(item.inspectLink)} title={item.inspectLink ? "Opens CS2 and inspects this item" : "This item has no inspect link"}>
            <Icon name="external" />Inspect in CS2
          </button>
        </section>

        <section className="panel inspector__prices">
          <div className="panel__head"><h2>Prices</h2>{!live && <SampleBadge />}</div>
          <ItemPrices name={item.marketHashName} prices={prices ?? item.prices} onUpdated={(p) => { setPrices(p); inventoryService.reloadPrices().catch(() => {}); }} />
        </section>

        <section className="panel inspector__history">
          <div className="panel__head">
            <h2>{live ? "Recent CSFloat sales" : "30-day price history"}</h2>
            {live ? <span className="muted">USD · source CSFloat</span> : <SampleBadge />}
          </div>
          {!live ? (
            <Sparkline points={samplePts} height={140} width={720} />
          ) : sales.loading ? (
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
              <Sparkline points={salePts} height={120} width={720} />
              <div className="history-range">
                <span>{sold.length} sales · {formatDate(sold[0].soldAt!)} to {formatDate(sold[sold.length - 1].soldAt!)}</span>
                <span>Low {formatMoney(Math.min(...salePts))} · High {formatMoney(Math.max(...salePts))} USD</span>
              </div>
              <ul className="sales-list">
                {[...sold].reverse().slice(0, 8).map((s) => (
                  <li key={s.id}>
                    <span className="mono">{formatMoney(s.priceCents / 100)} USD</span>
                    <span className="muted">{s.float !== null ? `Float ${s.float.toFixed(5)}` : ""}</span>
                    <span className="muted">{formatDate(s.soldAt!)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <small className="muted">Steam price history needs a logged-in Steam session, which this app never uses, so only CSFloat sales are shown.</small>
        </section>

        <section className="panel inspector__stickers">
          <div className="panel__head"><h2>Stickers and charms</h2><span className="muted">{item.stickers.length} applied</span></div>
          {item.stickers.length === 0 ? (
            <p className="muted">None on this item.</p>
          ) : (
            <ul className="detail__stickers">
              {item.stickers.map((s) => (
                <li key={s.slot}>
                  {s.sticker.image && <img src={s.sticker.image} alt="" width={44} height={44} />}
                  <span>{s.sticker.name.replace(/^(Sticker|Patch|Charm) \| /, "")}</span>
                  <small>{s.wear > 0 ? `${Math.round(s.wear * 100)}% scraped` : "No scrape recorded"}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
