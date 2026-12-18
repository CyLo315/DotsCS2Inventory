import { useMemo, useState } from "react";
import { inventoryService } from "../../services";
import { useService } from "../../services/useService";
import type { Category, InventoryItem, Wear } from "../../services/types";
import { WEARS } from "../../services/types";
import { splitName } from "../../services/format";
import { Empty, ItemArt, Loading, PageHeader, PriceTag, SearchInput, Segmented, StickerRow, Tag } from "../../components/ui";
import { ItemCard } from "../../components/ItemCard";
import { Icon } from "../../components/Icon";
import { ItemDetailPanel } from "./ItemDetailPanel";
import { formatMoney } from "../../services/format";

const CATEGORIES: ("All" | Category)[] = ["All", "Knives", "Gloves", "Rifles", "Pistols", "SMGs", "Heavy"];
const RARITY_ORDER = ["Contraband", "Extraordinary", "Covert", "Classified", "Restricted", "Mil-Spec Grade", "Industrial Grade", "Consumer Grade"];

type Sort = "value-desc" | "value-asc" | "float-asc" | "rarity" | "name" | "newest";

export function Inventory() {
  const { data, loading } = useService(() => inventoryService.getInventory(), []);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"All" | Category>("All");
  const [wear, setWear] = useState<"All" | Wear>("All");
  const [stOnly, setStOnly] = useState(false);
  const [stickersOnly, setStickersOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("value-desc");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const items = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const list = data.filter(
      (i) =>
        (category === "All" || i.skin.category === category) &&
        (wear === "All" || i.wear === wear) &&
        (!stOnly || i.stattrak) &&
        (!stickersOnly || i.stickers.length > 0) &&
        (!q || i.skin.name.toLowerCase().includes(q) || i.stickers.some((s) => s.sticker.name.toLowerCase().includes(q))),
    );
    const cmp: Record<Sort, (a: InventoryItem, b: InventoryItem) => number> = {
      "value-desc": (a, b) => b.prices.csfloat.amount - a.prices.csfloat.amount,
      "value-asc": (a, b) => a.prices.csfloat.amount - b.prices.csfloat.amount,
      "float-asc": (a, b) => a.float - b.float,
      rarity: (a, b) => RARITY_ORDER.indexOf(a.skin.rarity.name) - RARITY_ORDER.indexOf(b.skin.rarity.name),
      name: (a, b) => a.skin.name.localeCompare(b.skin.name),
      newest: (a, b) => b.acquiredAt.localeCompare(a.acquiredAt),
    };
    return [...list].sort(cmp[sort]);
  }, [data, query, category, wear, stOnly, stickersOnly, sort]);

  const selected = data?.find((i) => i.assetId === selectedId) ?? null;
  const total = items.reduce((s, i) => s + i.prices.csfloat.amount, 0);

  return (
    <div className={`page page--split ${selected ? "has-detail" : ""}`}>
      <div className="page__main">
        <PageHeader
          title="Inventory"
          subtitle={data ? `${items.length} of ${data.length} items · ${formatMoney(total)} at CSFloat sample prices` : undefined}
          actions={
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: "grid", label: <><Icon name="grid" size={15} />Grid</> },
                { value: "list", label: <><Icon name="list" size={15} />List</> },
              ]}
            />
          }
        />

        <div className="toolbar">
          <SearchInput value={query} onChange={setQuery} placeholder="Search skins or stickers" />
          <select value={wear} onChange={(e) => setWear(e.target.value as "All" | Wear)} aria-label="Exterior">
            <option value="All">All exteriors</option>
            {WEARS.map((w) => <option key={w}>{w}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
            <option value="value-desc">Value: high to low</option>
            <option value="value-asc">Value: low to high</option>
            <option value="float-asc">Float: lowest first</option>
            <option value="rarity">Rarity</option>
            <option value="name">Name</option>
            <option value="newest">Newest</option>
          </select>
          <button className={`chip ${stOnly ? "is-on" : ""}`} onClick={() => setStOnly(!stOnly)}>StatTrak™</button>
          <button className={`chip ${stickersOnly ? "is-on" : ""}`} onClick={() => setStickersOnly(!stickersOnly)}>Has stickers</button>
        </div>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button key={c} className={`chip ${category === c ? "is-on" : ""}`} onClick={() => setCategory(c)}>
              {c}
              {data && <small>{c === "All" ? data.length : data.filter((i) => i.skin.category === c).length}</small>}
            </button>
          ))}
        </div>

        {loading ? (
          <Loading />
        ) : items.length === 0 ? (
          <Empty title="No items match" hint="Try clearing a filter or the search." />
        ) : view === "grid" ? (
          <div className="item-grid">
            {items.map((i) => (
              <ItemCard key={i.assetId} item={i} selected={i.assetId === selectedId} onClick={() => setSelectedId(i.assetId)} />
            ))}
          </div>
        ) : (
          <table className="item-table">
            <thead>
              <tr><th /><th>Item</th><th>Exterior</th><th>Float</th><th>Seed</th><th>Stickers</th><th>CSFloat</th><th>Steam</th></tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const n = splitName(i.skin.name);
                return (
                  <tr key={i.assetId} className={i.assetId === selectedId ? "is-selected" : ""} onClick={() => setSelectedId(i.assetId)} style={{ ["--rarity" as string]: i.skin.rarity.color }}>
                    <td className="item-table__art"><ItemArt src={i.skin.image} alt={i.skin.name} rarity={i.skin.rarity} size="sm" /></td>
                    <td><strong>{i.stattrak && <span className="st">ST™ </span>}{n.weapon}</strong><small>{n.finish}</small></td>
                    <td>{i.wear}{i.tradableAfter && <> <Tag tone="warn">Hold</Tag></>}</td>
                    <td className="mono">{i.float.toFixed(6)}</td>
                    <td className="mono">{i.paintSeed}</td>
                    <td><StickerRow stickers={i.stickers} size={22} /></td>
                    <td><PriceTag price={i.prices.csfloat} compact /></td>
                    <td><PriceTag price={i.prices.steam} compact /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {selected && <ItemDetailPanel item={selected} onClose={() => setSelectedId(null)} />}
    </div>
  );
}
