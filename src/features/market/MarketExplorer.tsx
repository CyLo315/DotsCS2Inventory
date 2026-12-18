import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { catalogService, feeService, priceService, wishlistService } from "../../services";
import { useService } from "../../services/useService";
import type { CatalogSkin, ItemPrices, Wear } from "../../services/types";
import { WEAR_SHORT } from "../../services/types";
import { BackendError, isTauri } from "../../services/backend";
import { bestPrice, marketName, wearsFor, type CsfListing, type CsfQuery } from "../../services/prices";
import { DEFAULT_FEES, csfloatReceive, steamReceive, type Fees } from "../../services/fees";
import { formatMoney, splitName, timeAgo } from "../../services/format";
import { openExternal } from "../../services/external";
import { WEAR_RANGES } from "../../mocks/catalog";
import { Empty, ItemArt, Loading, PageHeader, PriceTag, SearchInput, Segmented, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";

type Filters = {
  wear: Wear | "any";
  floatMin: string;
  floatMax: string;
  paintSeed: string;
  category: "0" | "1" | "2" | "3";
  priceMin: string;
  priceMax: string;
  sortBy: NonNullable<CsfQuery["sortBy"]>;
};

const DEFAULT_FILTERS: Filters = { wear: "any", floatMin: "", floatMax: "", paintSeed: "", category: "0", priceMin: "", priceMax: "", sortBy: "lowest_price" };

type Problem = { code: string; message: string };
const problemOf = (e: unknown): Problem => ({ code: e instanceof BackendError ? e.code : "unknown", message: e instanceof Error ? e.message : String(e) });

export function MarketExplorer() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const cat = useService(() => catalogService.getSkins(), []);
  const skins = useMemo(() => (cat.data ?? []).filter((s) => s.category !== "Other"), [cat.data]);
  const [query, setQuery] = useState("");
  const [skinId, setSkinId] = useState<string | null>(params.get("skin"));
  const skin = skins.find((s) => s.id === skinId) ?? skins.find((s) => s.name === "AK-47 | Redline") ?? skins[0];
  const [fees, setFees] = useState<Fees>(DEFAULT_FEES);

  useEffect(() => {
    feeService.get().then(setFees).catch(() => {});
  }, []);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return skins.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 12);
  }, [query, skins]);

  if (cat.loading || !skin) return <div className="page"><PageHeader title="Market Explorer" /><Loading /></div>;

  return (
    <div className="page">
      <PageHeader
        title="Market Explorer"
        sample={!isTauri()}
        subtitle="Real Steam Community Market and CSFloat prices. Read-only: Dots never buys, sells or lists items."
      />

      <div className="mx-pick">
        <div className="mx-pick__search">
          <SearchInput value={query} onChange={setQuery} placeholder="Find a skin, e.g. AK-47 Redline" />
          {suggestions.length > 0 && (
            <ul className="mx-suggest">
              {suggestions.map((s) => (
                <li key={s.id}>
                  <button onClick={() => { setSkinId(s.id); setQuery(""); }}>
                    <span className="dot" style={{ background: s.rarity.color }} />
                    {s.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mx-pick__skin" style={{ ["--rarity" as string]: skin.rarity.color }}>
          <ItemArt src={skin.image} alt={skin.name} rarity={skin.rarity} size="sm" />
          <div>
            <strong>{skin.name}</strong>
            <span className="muted">{skin.rarity.name} · float {skin.minFloat.toFixed(2)}–{skin.maxFloat.toFixed(2)}</span>
          </div>
        </div>
      </div>

      <SteamVsCsfloat key={skin.id} skin={skin} fees={fees} onNeedKey={() => navigate("/settings")} />
      <CsfloatListings key={`l-${skin.id}`} skin={skin} onNeedKey={() => navigate("/settings")} />
    </div>
  );
}

function SteamVsCsfloat({ skin, fees, onNeedKey }: { skin: CatalogSkin; fees: Fees; onNeedKey: () => void }) {
  const [stattrak, setStattrak] = useState(false);
  const wears = wearsFor(skin);
  const names = wears.map((w) => marketName(skin, w, stattrak));
  const [book, setBook] = useState<Map<string, ItemPrices>>(new Map());
  const [progress, setProgress] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [added, setAdded] = useState<Set<string>>(new Set());

  useEffect(() => {
    priceService.cached(names).then(setBook).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skin.id, stattrak]);

  const load = async () => {
    setProblems([]);
    setProgress(`Asking Steam and CSFloat 0 / ${names.length}`);
    const r = await priceService.refreshMany(names, { onProgress: (d, t) => setProgress(`Asking Steam and CSFloat ${d} / ${t}`) });
    setBook(await priceService.cached(names));
    setProblems(r.errors.map((e) => ({ code: e.code, message: `${e.source}: ${e.message}` })));
    setProgress(null);
  };

  const addWish = async (wear: Wear, p: ItemPrices) => {
    const cur = bestPrice(p);
    await wishlistService.add({
      id: `wish-${skin.id}-${wear}`,
      skin,
      wear,
      targetPrice: cur ? Math.round(cur.amount * 90) / 100 : 0,
      currentPrice: cur,
      alert: true,
      addedAt: new Date().toISOString(),
    });
    setAdded(new Set(added).add(wear));
  };

  const loaded = names.filter((n) => book.get(n)).length;

  return (
    <section className="panel mx-compare">
      <div className="panel__head">
        <h2>Steam vs CSFloat by exterior</h2>
        <div className="mx-compare__actions">
          {skin.stattrak && (
            <Segmented value={stattrak ? "st" : "normal"} onChange={(v) => setStattrak(v === "st")} options={[{ value: "normal", label: "Normal" }, { value: "st", label: "StatTrak™" }]} />
          )}
          <button className="btn btn--primary" onClick={load} disabled={!!progress || !isTauri()}>
            {progress ? <span className="spinner" /> : <Icon name="refresh" size={15} />}
            {progress ?? (loaded ? "Update prices" : "Load prices")}
          </button>
        </div>
      </div>
      {problems.map((p) => (
        <p key={p.message} className={p.code === "csfloat_key_missing" ? "muted" : "form-error"}>
          {p.message} {p.code.startsWith("csfloat_key") && <button className="link-btn" onClick={onNeedKey}>Open Settings</button>}
        </p>
      ))}
      <table className="mx-table">
        <thead>
          <tr>
            <th>Exterior</th>
            <th>Steam lowest listing</th>
            <th>Steam median sale · 24 h volume</th>
            <th>CSFloat lowest listing</th>
            <th>Difference</th>
            <th>You'd receive (estimate)</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {wears.map((w, i) => {
            const p = book.get(names[i]) ?? { steam: null, steamMedian: null, csfloat: null };
            const diff = p.steam && p.csfloat && p.steam.currency === "USD" ? p.csfloat.amount - p.steam.amount : null;
            return (
              <tr key={w}>
                <td><strong>{w}</strong></td>
                <td><PriceTag price={p.steam} compact missing="—" /></td>
                <td>
                  <PriceTag price={p.steamMedian} compact missing="—" />
                  {p.steamMedian?.volume != null && <small className="muted"> {p.steamMedian.volume} sold</small>}
                </td>
                <td><PriceTag price={p.csfloat} compact missing="—" /></td>
                <td className={diff === null ? "muted" : diff < 0 ? "delta is-up" : "delta is-down"}>
                  {diff === null ? "—" : `${diff < 0 ? "CSFloat " : "Steam "}${formatMoney(Math.abs(diff))} cheaper`}
                </td>
                <td className="mx-receive">
                  {p.steam && <span>Steam {formatMoney(steamReceive(Math.round(p.steam.amount * 100), fees) / 100, p.steam.currency)}</span>}
                  {p.csfloat && <span>CSFloat {formatMoney(csfloatReceive(Math.round(p.csfloat.amount * 100), fees) / 100)}</span>}
                </td>
                <td>
                  <button className="icon-btn" title="Add to wishlist" onClick={() => addWish(w, p)} disabled={added.has(w)}>
                    <Icon name={added.has(w) ? "check" : "wishlist"} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <small className="muted">
        Steam prices in your currency setting, CSFloat in USD; the difference is shown when both are in USD. Estimates use Steam {fees.steamPct}% + CS2 {fees.gamePct}% and CSFloat {fees.csfloatPct}% (change in Settings).
        Steam price history needs a logged-in session, which this app never uses.
      </small>
    </section>
  );
}

function CsfloatListings({ skin, onNeedKey }: { skin: CatalogSkin; onNeedKey: () => void }) {
  const [f, setF] = useState<Filters>(DEFAULT_FILTERS);
  const [listings, setListings] = useState<CsfListing[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [retrievedAt, setRetrievedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const set = (p: Partial<Filters>) => setF({ ...f, ...p });

  const query = (more: boolean): CsfQuery => {
    const range = f.wear !== "any" ? WEAR_RANGES[f.wear] : null;
    const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
    const q: CsfQuery = {
      sortBy: f.sortBy,
      category: Number(f.category),
      minFloat: num(f.floatMin) ?? (range ? Math.max(range[0], skin.minFloat) : undefined),
      maxFloat: num(f.floatMax) ?? (range ? Math.min(range[1], skin.maxFloat) : undefined),
      paintSeed: num(f.paintSeed),
      minPriceCents: num(f.priceMin) !== undefined ? Math.round(num(f.priceMin)! * 100) : undefined,
      maxPriceCents: num(f.priceMax) !== undefined ? Math.round(num(f.priceMax)! * 100) : undefined,
      limit: 40,
      cursor: more ? cursor ?? undefined : undefined,
    };
    if (skin.defIndex != null && skin.paintIndex != null) {
      q.defIndex = skin.defIndex;
      q.paintIndex = skin.paintIndex;
    } else {
      // Older catalogue copy without indices: search one exterior by exact name.
      q.marketHashName = marketName(skin, f.wear === "any" ? wearsFor(skin)[0] ?? null : f.wear);
    }
    return q;
  };

  const search = async (more = false) => {
    setLoading(true);
    setProblem(null);
    try {
      const page = await priceService.csfloatListings(query(more));
      setListings(more ? [...listings, ...page.listings] : page.listings);
      setCursor(page.cursor);
      setRetrievedAt(page.retrievedAt);
    } catch (e) {
      setProblem(problemOf(e));
      if (!more) setListings([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="market">
      <aside className="filters">
        <div className="filters__group">
          <span className="label">Exterior</span>
          <div className="chips chips--wrap">
            <button className={`chip ${f.wear === "any" ? "is-on" : ""}`} onClick={() => set({ wear: "any" })}>Any</button>
            {wearsFor(skin).map((w) => (
              <button key={w} className={`chip ${f.wear === w ? "is-on" : ""}`} onClick={() => set({ wear: w })} title={w}>{WEAR_SHORT[w]}</button>
            ))}
          </div>
        </div>
        <div className="filters__group">
          <span className="label">Float range</span>
          <div className="range-pair">
            <input type="number" step={0.001} min={0} max={1} placeholder="Min" value={f.floatMin} onChange={(e) => set({ floatMin: e.target.value })} aria-label="Minimum float" />
            <span>to</span>
            <input type="number" step={0.001} min={0} max={1} placeholder="Max" value={f.floatMax} onChange={(e) => set({ floatMax: e.target.value })} aria-label="Maximum float" />
          </div>
        </div>
        <div className="filters__group">
          <span className="label">Paint seed</span>
          <input type="number" min={0} max={1000} placeholder="Any" value={f.paintSeed} onChange={(e) => set({ paintSeed: e.target.value })} />
        </div>
        <div className="filters__group">
          <span className="label">Category</span>
          <select value={f.category} onChange={(e) => set({ category: e.target.value as Filters["category"] })}>
            <option value="0">Any</option>
            <option value="1">Normal</option>
            <option value="2">StatTrak™</option>
            <option value="3">Souvenir</option>
          </select>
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
          <select value={f.sortBy} onChange={(e) => set({ sortBy: e.target.value as Filters["sortBy"] })}>
            <option value="lowest_price">Price: low to high</option>
            <option value="highest_price">Price: high to low</option>
            <option value="lowest_float">Float: lowest first</option>
            <option value="highest_float">Float: highest first</option>
            <option value="most_recent">Newest listings</option>
          </select>
        </div>
        <button className="btn btn--primary" onClick={() => search(false)} disabled={loading}>
          {loading ? <span className="spinner" /> : <Icon name="search" size={15} />}Search CSFloat
        </button>
        <button className="btn btn--ghost" onClick={() => setF(DEFAULT_FILTERS)}><Icon name="refresh" size={15} />Reset filters</button>
      </aside>

      <section className="listings">
        <div className="listings__head">
          <span>CSFloat buy-now listings{listings.length ? ` · ${listings.length} shown` : ""}</span>
          <span className="muted">{retrievedAt ? `Live from CSFloat · ${timeAgo(retrievedAt)} · USD` : "Choose filters and press Search CSFloat."}</span>
        </div>
        {problem && (
          <div className={`notice ${problem.code === "csfloat_key_missing" ? "" : "notice--error"}`}>
            <Icon name="info" size={16} />
            <div>
              <strong>{problem.code === "csfloat_key_missing" ? "CSFloat listings need your API key" : "CSFloat search failed"}</strong>
              <span>{problem.message}</span>
            </div>
            {problem.code.startsWith("csfloat_key") && <button className="btn" onClick={onNeedKey}>Open Settings</button>}
          </div>
        )}
        {loading && !listings.length ? (
          <Loading label="Searching CSFloat…" />
        ) : !listings.length ? (
          !problem && retrievedAt ? <Empty title="No listings match" hint="Widen the float or price range." /> : null
        ) : (
          <div className="listing-list">
            {listings.map((l) => {
              const n = splitName(l.marketHashName);
              return (
                <div key={l.id} className="listing" style={{ ["--rarity" as string]: skin.rarity.color }}>
                  <ItemArt src={l.image ?? skin.image} alt={l.marketHashName} rarity={skin.rarity} size="sm" />
                  <div className="listing__name">
                    <strong>{l.stattrak && <span className="st">StatTrak™ </span>}{l.souvenir && <span className="st">Souvenir </span>}{n.weapon.replace(/^(StatTrak™ |Souvenir )/, "")}</strong>
                    <span>{n.finish}</span>
                    {l.stickers.length > 0 && (
                      <span className="listing__stickers">
                        {l.stickers.map((s, i) => (s.image ? <img key={i} src={s.image} alt={s.name} title={s.name} width={20} height={20} /> : <Tag key={i}>{s.name}</Tag>))}
                      </span>
                    )}
                  </div>
                  <div className="listing__float">
                    {l.float !== null ? <span className="mono">{l.float.toFixed(6)}</span> : <small className="muted">Float n/a</small>}
                    <small>{l.paintSeed !== null ? `Seed ${l.paintSeed}` : ""}</small>
                  </div>
                  <div className="price">
                    <div className="price__amount">{formatMoney(l.priceCents / 100)} USD</div>
                    <div className="price__meta"><span className="price__source">CSFloat</span><span>listing</span><span className="fresh fresh--live">live</span></div>
                  </div>
                  <div className="listing__actions">
                    <button className="btn btn--ghost" onClick={() => openExternal(`https://csfloat.com/item/${l.id}`)} title="Opens the listing on csfloat.com">
                      <Icon name="external" size={14} />View
                    </button>
                  </div>
                </div>
              );
            })}
            {cursor && (
              <button className="btn" onClick={() => search(true)} disabled={loading}>{loading ? <span className="spinner" /> : null}Load more</button>
            )}
          </div>
        )}
      </section>
    </section>
  );
}
