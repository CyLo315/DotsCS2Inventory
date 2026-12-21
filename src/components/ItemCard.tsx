import type { InventoryItem } from "../services/types";
import { WEAR_SHORT } from "../services/types";
import { splitName } from "../services/format";
import { ItemArt, PriceTag, StickerRow, Tag } from "./ui";
import { Icon } from "./Icon";
import { bestPrice } from "../services/prices";

export function ItemCard({ item, selected, checkable, isNew, onClick }: { item: InventoryItem; selected?: boolean; checkable?: boolean; isNew?: boolean; onClick?: () => void }) {
  const { weapon, finish } = splitName(item.skin.name);
  return (
    <button className={`item-card ${selected ? "is-selected" : ""}`} onClick={onClick} style={{ ["--rarity" as string]: item.skin.rarity.color }}>
      <div className="item-card__top">
        {checkable && <span className={`item-card__check ${selected ? "is-on" : ""}`}>{selected && <Icon name="check" size={12} />}</span>}
        {isNew && <span className="item-card__new">New</span>}
        <span className="item-card__wear">{item.wear ? WEAR_SHORT[item.wear] : item.skin.category === "Other" ? item.skin.weaponName : ""}</span>
        {item.stattrak && <Tag tone="st">ST™</Tag>}
        {!item.tradable && <Tag tone="warn">Trade hold</Tag>}
      </div>
      <ItemArt src={item.skin.image} alt={item.skin.name} rarity={item.skin.rarity} />
      <StickerRow stickers={item.stickers} size={22} />
      <div className="item-card__name">
        <span className="item-card__weapon">{weapon}</span>
        <span className="item-card__finish">{finish}</span>
      </div>
      <div className="item-card__foot">
        <span className="item-card__float">{item.float !== null ? item.float.toFixed(4) : ""}</span>
        <PriceTag price={bestPrice(item.prices)} compact missing={item.marketable ? "No price yet" : "Not marketable"} />
      </div>
      <span className="item-card__rarity" />
    </button>
  );
}
