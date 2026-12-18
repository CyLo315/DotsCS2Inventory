import { useNavigate, useParams } from "react-router-dom";
import { inventoryService } from "../../services";
import { useService } from "../../services/useService";
import { formatDate, formatMoney, splitName } from "../../services/format";
import { FloatBar, ItemArt, Loading, PageHeader, PriceTag, RarityTag, Sparkline, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";

export function ItemInspector() {
  const { assetId } = useParams();
  const navigate = useNavigate();
  const inv = useService(() => inventoryService.getInventory(), []);
  const item = inv.data?.find((i) => i.assetId === assetId) ?? [...(inv.data ?? [])].sort((a, b) => b.prices.csfloat.amount - a.prices.csfloat.amount)[0];
  const history = useService(
    () => inventoryService.getPriceHistory(item?.assetId ?? "none", item?.prices.csfloat.amount ?? 0),
    [item?.assetId],
  );

  if (inv.loading || !item) return <div className="page"><PageHeader title="Item Inspector" /><Loading /></div>;

  const n = splitName(item.skin.name);
  const pts = history.data?.map((p) => p.amount) ?? [];
  const change = pts.length > 1 ? (pts[pts.length - 1] - pts[0]) / pts[0] : 0;
  const stickerTotal = item.stickers.length;

  return (
    <div className="page">
      <PageHeader
        title="Item Inspector"
        subtitle="Full detail for one item: float, pattern, stickers and price history."
        actions={
          <select value={item.assetId} onChange={(e) => navigate(`/inspect/${e.target.value}`)} aria-label="Choose item">
            {inv.data?.map((i) => <option key={i.assetId} value={i.assetId}>{i.skin.name} ({i.wear})</option>)}
          </select>
        }
      />

      <div className="inspector" style={{ ["--rarity" as string]: item.skin.rarity.color }}>
        <section className="inspector__stage">
          <ItemArt src={item.skin.image} alt={item.skin.name} rarity={item.skin.rarity} size="xl" />
          <div className="inspector__title">
            <RarityTag rarity={item.skin.rarity} />
            <h2>{item.stattrak && <span className="st">StatTrak™ </span>}{n.weapon} <span>| {n.finish}</span></h2>
            <div className="detail__tags">
              <Tag>{item.wear}</Tag>
              <Tag>{item.skin.category}</Tag>
              <Tag>Pattern {item.skin.pattern}</Tag>
              {item.tradableAfter ? <Tag tone="warn">Trade hold until {formatDate(item.tradableAfter)}</Tag> : <Tag tone="ok">Tradable</Tag>}
            </div>
          </div>
        </section>

        <section className="inspector__facts panel">
          <div className="fact"><span className="label">Float value</span><FloatBar value={item.float} min={item.skin.minFloat} max={item.skin.maxFloat} /></div>
          <div className="fact-grid">
            <div className="fact"><span className="label">Paint seed</span><strong className="mono">{item.paintSeed}</strong></div>
            <div className="fact"><span className="label">Float cap</span><strong className="mono">{item.skin.minFloat.toFixed(2)}–{item.skin.maxFloat.toFixed(2)}</strong></div>
            <div className="fact"><span className="label">StatTrak™</span><strong>{item.stattrakKills !== null ? `${item.stattrakKills.toLocaleString()} kills` : "No"}</strong></div>
            <div className="fact"><span className="label">Acquired</span><strong>{formatDate(item.acquiredAt)}</strong></div>
          </div>
          <button className="btn" disabled title="Opening CS2 inspect links arrives with the live Steam data phase">
            <Icon name="external" />Inspect in game
          </button>
        </section>

        <section className="panel inspector__prices">
          <div className="panel__head"><h2>Prices</h2></div>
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
          <div className="panel__head"><h2>Stickers</h2><span className="muted">{stickerTotal} applied</span></div>
          {stickerTotal === 0 ? (
            <p className="muted">No stickers on this item.</p>
          ) : (
            <ul className="detail__stickers">
              {item.stickers.map((s) => (
                <li key={s.slot}>
                  <img src={s.sticker.image} alt="" width={44} height={44} />
                  <span>Slot {s.slot + 1}: {s.sticker.name.replace("Sticker | ", "")}</span>
                  <small>{s.wear > 0 ? `${Math.round(s.wear * 100)}% scraped` : "Pristine"}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
