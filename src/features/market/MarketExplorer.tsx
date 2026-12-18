import { useState } from "react";
import { marketService, wishlistService } from "../../services";
import { useService } from "../../services/useService";
import type { MarketFilters, MarketListing, PriceSource, Wear } from "../../services/types";
import { WEARS, WEAR_SHORT } from "../../services/types";
import { splitName } from "../../services/format";
import { Empty, ItemArt, Loading, PageHeader, PriceTag, SearchInput, Segmented, StickerRow, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";

const DEFAULTS: MarketFilters = {
  query: "",
  wears: [],
  floatMin: 0,
  floatMax: 1,
  paintSeed: "",
  stattrak: "any",
  priceMin: "",
  priceMax: "",
  sort: "price-asc",
};

export function MarketExplorer() {
  const [source, setSource] = useState<PriceSource>("CSFloat");
  const [f, setF] = useState<MarketFilters>(DEFAULTS);
  const { data, loading } = useService(() => marketService.search(source, f), [source, f]);
  const [wished, setWished] = useState<Set<string>>(new Set());
  const set = (patch: Partial<MarketFilters>) => setF({ ...f, ...patch });
  const isSteam = source === "Steam Market";

  const toggleWear = (w: Wear) => set({ wears: f.wears.includes(w) ? f.wears.filter((x) => x !== w) : [...f.wears, w] });

  const addWish = async (l: MarketListing) => {
    await wishlistService.add({
      id: `wish-${l.skin.id}-${l.wear}`,
      skin: l.skin,
      wear: l.wear,
      targetPrice: Math.round(l.price.amount * 0.9),
      currentPrice: l.price,
      alert: true,
      addedAt: new Date().toISOString(),
    });
    setWished(new Set(wished).add(l.id));
  };

  return (
    <div className="page page--market">
      <PageHeader
        title="Market Explorer"
        subtitle="Browse listings. Read-only: Dots never buys, sells or lists items."
        actions={
          <Segmented
            value={source}
            onChange={(s) => setSource(s)}
            options={[
              { value: "CSFloat", label: "CSFloat" },
              { value: "Steam Market", label: "Steam Market" },
            ]}
          />
        }
      />

      <div className="market">
        <aside className="filters">
          <SearchInput value={f.query} onChange={(query) => set({ query })} placeholder="Search item name" />

          <div className="filters__group">
            <span className="label">Exterior</span>
            <div className="chips chips--wrap">
              {WEARS.map((w) => (
                <button key={w} className={`chip ${f.wears.includes(w) ? "is-on" : ""}`} onClick={() => toggleWear(w)} title={w}>
                  {WEAR_SHORT[w]}
                </button>
              ))}
            </div>
          </div>

          <div className={`filters__group ${isSteam ? "is-disabled" : ""}`}>
            <span className="label">Float range</span>
            <div className="range-pair">
              <input type="number" step={0.01} min={0} max={1} value={f.floatMin} disabled={isSteam} onChange={(e) => set({ floatMin: Number(e.target.value) })} aria-label="Minimum float" />
              <span>to</span>
              <input type="number" step={0.01} min={0} max={1} value={f.floatMax} disabled={isSteam} onChange={(e) => set({ floatMax: Number(e.target.value) })} aria-label="Maximum float" />
            </div>
            {isSteam && <small className="muted">Steam's price data has no float. Use CSFloat.</small>}
          </div>

          <div className={`filters__group ${isSteam ? "is-disabled" : ""}`}>
            <span className="label">Paint seed</span>
            <input type="number" min={0} max={1000} placeholder="Any" value={f.paintSeed} disabled={isSteam} onChange={(e) => set({ paintSeed: e.target.value })} />
          </div>

          <div className="filters__group">
            <span className="label">StatTrak™</span>
            <Segmented
              value={f.stattrak}
              onChange={(stattrak) => set({ stattrak })}
              options={[
                { value: "any", label: "Any" },
                { value: "only", label: "Only" },
                { value: "none", label: "None" },
              ]}
            />
          </div>

          <div className="filters__group">
            <span className="label">Price (USD)</span>
            <div className="range-pair">
              <input type="number" min={0} placeholder="Min" value={f.priceMin} onChange={(e) => set({ priceMin: e.target.value })} aria-label="Minimum price" />
              <span>to</span>
              <input type="number" min={0} placeholder="Max" value={f.priceMax} onChange={(e) => set({ priceMax: e.target.value })} aria-label="Maximum price" />
            </div>
          </div>

          <div className="filters__group">
            <span className="label">Sort</span>
            <select value={f.sort} onChange={(e) => set({ sort: e.target.value as MarketFilters["sort"] })}>
              <option value="price-asc">Price: low to high</option>
              <option value="price-desc">Price: high to low</option>
              <option value="float-asc" disabled={isSteam}>Float: lowest first</option>
              <option value="float-desc" disabled={isSteam}>Float: highest first</option>
            </select>
          </div>

          <button className="btn btn--ghost" onClick={() => setF(DEFAULTS)}><Icon name="refresh" size={15} />Reset filters</button>
        </aside>

        <section className="listings">
          <div className="listings__head">
            <span>{data ? `${data.length} sample listings` : ""}</span>
            <span className="muted">Every price shows its source, type, currency, age and whether it is live or cached.</span>
          </div>
          {loading ? (
            <Loading />
          ) : !data?.length ? (
            <Empty title="No listings match" hint="Widen the float or price range." />
          ) : (
            <div className="listing-list">
              {data.slice(0, 80).map((l) => {
                const n = splitName(l.skin.name);
                return (
                  <div key={l.id} className="listing" style={{ ["--rarity" as string]: l.skin.rarity.color }}>
                    <ItemArt src={l.skin.image} alt={l.skin.name} rarity={l.skin.rarity} size="sm" />
                    <div className="listing__name">
                      <strong>{l.stattrak && <span className="st">StatTrak™ </span>}{n.weapon}</strong>
                      <span>{n.finish} · {l.wear}</span>
                      <StickerRow stickers={l.stickers} size={20} />
                    </div>
                    <div className="listing__float">
                      {l.float !== null ? (
                        <>
                          <span className="mono">{l.float.toFixed(6)}</span>
                          <small>Seed {l.paintSeed}</small>
                        </>
                      ) : (
                        <small className="muted">Float n/a on Steam</small>
                      )}
                    </div>
                    <PriceTag price={l.price} />
                    <div className="listing__actions">
                      <button className="icon-btn" title="Add to wishlist" onClick={() => addWish(l)} disabled={wished.has(l.id)}>
                        <Icon name={wished.has(l.id) ? "check" : "wishlist"} />
                      </button>
                      <Tag>View only</Tag>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
