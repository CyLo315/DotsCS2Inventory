import { useNavigate } from "react-router-dom";
import type { InventoryItem } from "../../services/types";
import { formatDate, splitName } from "../../services/format";
import { FloatBar, ItemArt, PriceTag, RarityTag, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { wishlistService } from "../../services";
import { useState } from "react";

export function ItemDetailPanel({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const navigate = useNavigate();
  const [wished, setWished] = useState(false);
  const n = splitName(item.skin.name);

  const addWish = async () => {
    await wishlistService.add({
      id: `wish-${item.skin.id}-${item.wear}`,
      skin: item.skin,
      wear: item.wear,
      targetPrice: Math.round(item.prices.csfloat.amount * 0.9),
      currentPrice: item.prices.csfloat,
      alert: true,
      addedAt: new Date().toISOString(),
    });
    setWished(true);
  };

  return (
    <aside className="detail" style={{ ["--rarity" as string]: item.skin.rarity.color }}>
      <div className="detail__head">
        <RarityTag rarity={item.skin.rarity} />
        <button className="icon-btn" onClick={onClose} aria-label="Close details"><Icon name="close" /></button>
      </div>
      <ItemArt src={item.skin.image} alt={item.skin.name} rarity={item.skin.rarity} size="lg" />
      <h2 className="detail__title">
        {item.stattrak && <span className="st">StatTrak™ </span>}
        {n.weapon}
        <span>{n.finish}</span>
      </h2>
      <div className="detail__tags">
        <Tag>{item.wear}</Tag>
        <Tag>Seed {item.paintSeed}</Tag>
        {item.stattrakKills !== null && <Tag tone="st">{item.stattrakKills.toLocaleString()} kills</Tag>}
        {item.tradableAfter ? <Tag tone="warn">Tradable {formatDate(item.tradableAfter)}</Tag> : <Tag tone="ok">Tradable</Tag>}
      </div>

      <div className="detail__section">
        <span className="label">Float</span>
        <FloatBar value={item.float} min={item.skin.minFloat} max={item.skin.maxFloat} />
      </div>

      {item.stickers.length > 0 && (
        <div className="detail__section">
          <span className="label">Stickers</span>
          <ul className="detail__stickers">
            {item.stickers.map((s) => (
              <li key={s.slot}>
                <img src={s.sticker.image} alt="" width={36} height={36} />
                <span>{s.sticker.name.replace("Sticker | ", "")}</span>
                {s.wear > 0 && <small>{Math.round(s.wear * 100)}% scraped</small>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="detail__section">
        <span className="label">Prices</span>
        <div className="detail__prices">
          <PriceTag price={item.prices.csfloat} />
          <PriceTag price={item.prices.steam} />
        </div>
      </div>

      <div className="detail__actions">
        <button className="btn btn--primary" onClick={() => navigate(`/inspect/${item.assetId}`)}><Icon name="inspect" />Inspect</button>
        <button className="btn" onClick={() => navigate(`/workshop?skin=${item.skin.id}`)}><Icon name="workshop" />Workshop</button>
        <button className="btn btn--ghost" onClick={addWish} disabled={wished}><Icon name={wished ? "check" : "wishlist"} />{wished ? "On wishlist" : "Wishlist"}</button>
      </div>
      <p className="detail__foot">Acquired {formatDate(item.acquiredAt)} · Asset {item.assetId}</p>
    </aside>
  );
}
