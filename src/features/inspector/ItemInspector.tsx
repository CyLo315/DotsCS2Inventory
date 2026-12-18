import { useNavigate, useParams } from "react-router-dom";
import { inventoryService, priceService } from "../../services";
import { useService } from "../../services/useService";
import { formatMoney, splitName } from "../../services/format";
import { Empty, FloatBar, ItemArt, Loading, PageHeader, PriceTag, RarityTag, SampleBadge, Sparkline, Tag, floatSourceLabel } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { openExternal } from "../../services/external";

export function ItemInspector() {
  const { assetId } = useParams();
  const navigate = useNavigate();
  const inv = useService(() => inventoryService.getInventory(), []);
  const item = inv.data?.find((i) => i.assetId === assetId) ?? [...(inv.data ?? [])].sort((a, b) => b.prices.csfloat.amount - a.prices.csfloat.amount)[0];
  const history = useService(
    () => priceService.getPriceHistory(item?.assetId ?? "none", item?.prices.csfloat.amount ?? 0),
    [item?.assetId],
  );
  const live = inv.origin === "live";

  if (inv.loading) return <div className="page"><PageHeader title="Item Inspector" /><Loading /></div>;
  if (!item) return <div className="page"><PageHeader title="Item Inspector" sample={false} /><Empty title="No items to inspect" hint={inv.error ?? "Your inventory is empty or not loaded yet."} /></div>;

  const n = splitName(item.skin.name);
  const pts = history.data?.map((p) => p.amount) ?? [];
  const change = pts.length > 1 ? (pts[pts.length - 1] - pts[0]) / pts[0] : 0;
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
            <div className="fact"><span className="label">Asset ID</span><strong className="mono">{item.assetId}</strong></div>
          </div>
          <button className="btn" disabled={!item.inspectLink} onClick={() => item.inspectLink && openExternal(item.inspectLink)} title={item.inspectLink ? "Opens CS2 and inspects this item" : "This item has no inspect link"}>
            <Icon name="external" />Inspect in game
          </button>
        </section>

        <section className="panel inspector__prices">
          <div className="panel__head"><h2>Prices</h2><SampleBadge /></div>
          <PriceTag price={item.prices.csfloat} />
          <PriceTag price={item.prices.steam} />
        </section>

        <section className="panel inspector__history">
          <div className="panel__head">
            <h2>30-day price history</h2>
            <span className={`delta ${change >= 0 ? "is-up" : "is-down"}`}>{change >= 0 ? "+" : ""}{(change * 100).toFixed(1)}%</span>
          </div>
          {history.loading ? <Loading /> : <Sparkline points={pts} height={140} width={720} />}
          <div className="history-axis">
            <span>{history.data?.[0]?.date}</span>
            <span className="muted">CSFloat lowest listing · USD · sample history</span>
            <span>{history.data?.[history.data.length - 1]?.date}</span>
          </div>
          <div className="history-range">
            <span>Low {formatMoney(Math.min(...(pts.length ? pts : [0])))}</span>
            <span>High {formatMoney(Math.max(...(pts.length ? pts : [0])))}</span>
          </div>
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
                  {s.wear > 0 && <small>{Math.round(s.wear * 100)}% scraped</small>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
