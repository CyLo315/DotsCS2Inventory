import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { InventoryItem, ItemPrices as ItemPricesT } from "../../services/types";
import { ItemPrices } from "../../components/ItemPrices";
import { splitName } from "../../services/format";
import { FloatBar, ItemArt, RarityTag, Tag, floatSourceLabel } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { wishlistService } from "../../services";
import { openExternal } from "../../services/external";
import { bestPrice, itemValue } from "../../services/prices";

export function ItemDetailPanel({ item, onClose, onPrices }: { item: InventoryItem; onClose: () => void; onPrices?: (p: ItemPricesT) => void }) {
  const navigate = useNavigate();
  const [wished, setWished] = useState(false);
  const n = splitName(item.skin.name);
  const isSkin = item.wear !== null;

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

  return (
    <aside className="detail" style={{ ["--rarity" as string]: item.skin.rarity.color }}>
      <div className="detail__head">
        <RarityTag rarity={item.skin.rarity} />
        <button className="icon-btn" onClick={onClose} aria-label="Close details"><Icon name="close" /></button>
      </div>
      <ItemArt src={item.skin.image} alt={item.skin.name} rarity={item.skin.rarity} size="lg" />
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
        {item.itemType && <Tag>{item.itemType}</Tag>}
        {item.paintSeed !== null && <Tag>Seed {item.paintSeed}</Tag>}
        {item.stattrakKills !== null && <Tag tone="st">{item.stattrakKills.toLocaleString()} kills</Tag>}
        {item.tradable ? <Tag tone="ok">Tradable</Tag> : <Tag tone="warn">Not tradable yet</Tag>}
      </div>

      {isSkin && (
        <div className="detail__section">
          <span className="label">Float</span>
          {item.float !== null ? (
            <FloatBar value={item.float} min={item.skin.minFloat} max={item.skin.maxFloat} />
          ) : (
            <span className="float-na">Not available</span>
          )}
          <span className="float-src">{floatSourceLabel(item.floatSource)}</span>
        </div>
      )}

      {item.stickers.length > 0 && (
        <div className="detail__section">
          <span className="label">Stickers and charms</span>
          <ul className="detail__stickers">
            {item.stickers.map((s) => (
              <li key={s.slot}>
                {s.sticker.image && <img src={s.sticker.image} alt="" width={36} height={36} />}
                <span>{s.sticker.name.replace(/^(Sticker|Patch|Charm) \| /, "")}</span>
                {s.wear > 0 && <small>{Math.round(s.wear * 100)}% scraped</small>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="detail__section">
        <span className="label">Market prices</span>
        <div className="detail__prices">
          <ItemPrices key={item.assetId} name={item.marketHashName} prices={item.prices} onUpdated={onPrices} />
        </div>
      </div>

      <div className="detail__actions">
        <button className="btn btn--primary" onClick={() => navigate(`/inspect/${item.assetId}`)}><Icon name="inspect" />Details</button>
        {item.inspectLink && (
          <button className="btn" onClick={() => openExternal(item.inspectLink!)}><Icon name="external" />Inspect in game</button>
        )}
        {isSkin && (
          <button className="btn btn--ghost" onClick={addWish} disabled={wished}><Icon name={wished ? "check" : "wishlist"} />{wished ? "On wishlist" : "Wishlist"}</button>
        )}
      </div>
      <p className="detail__foot">Asset {item.assetId}</p>
    </aside>
  );
}
