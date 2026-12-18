import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { catalogService, feeService, inventoryService, loadoutService, priceService, wishlistService } from "../../services";
import type { CatalogSkin, InventoryItem, ItemPrices, LoadoutState, LoadoutSummary, Price, WishlistEntry } from "../../services/types";
import { bestPrice, ideaWear, marketName } from "../../services/prices";
import { DEFAULT_FEES, csfloatReceive, steamReceive, type Fees } from "../../services/fees";
import { formatMoney, timeAgo } from "../../services/format";
import { Loading, PageHeader, PriceTag, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { ALL_SLOTS } from "../loadout/slots";
import { CATEGORIES } from "../inventory/filters";

type LoadoutValue = { summary: LoadoutSummary; owned: number; toBuy: number; unpriced: number; budget: number };

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const latest = (prices: (Price | null)[]) => prices.filter((p): p is Price => !!p).map((p) => p.fetchedAt).sort().pop() ?? null;

/** Totals for a list of items from one kind of price (missing prices are counted, not guessed). */
export function totals(items: InventoryItem[], pick: (p: ItemPrices) => Price | null) {
  const priced = items.map((i) => pick(i.prices)).filter((p): p is Price => !!p);
  return { value: sum(priced.map((p) => p.amount)), priced: priced.length, missing: items.length - priced.length, updated: latest(priced) };
}

export function Valuation() {
  const navigate = useNavigate();
  const [items, setItems] = useState<InventoryItem[] | null>(null);
  const [loadouts, setLoadouts] = useState<LoadoutValue[]>([]);
  const [wish, setWish] = useState<WishlistEntry[]>([]);
  const [fees, setFees] = useState<Fees>(DEFAULT_FEES);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"best" | "steam" | "csfloat" | "name">("best");

  useEffect(() => {
    (async () => {
      const snap = await inventoryService.snapshot();
      setItems(snap.items);
      setFees(await feeService.get());
      setWish((await wishlistService.getWishlist()).data);
      const catalog: CatalogSkin[] = (await catalogService.getSkins()).data;
      const summaries = await loadoutService.list();
      const values: LoadoutValue[] = [];
      for (const s of summaries) {
        const l: LoadoutState = await loadoutService.get(s.id);
        const market = Object.values(l.picks).filter((p) => p.kind === "market").map((p) => catalog.find((c) => c.id === (p as { skinId: string }).skinId)).filter((c): c is CatalogSkin => !!c);
        const book = await priceService.cached(market.map((c) => marketName(c, ideaWear(c))));
        const marketPrices = market.map((c) => (book.get(marketName(c, ideaWear(c))) ? bestPrice(book.get(marketName(c, ideaWear(c)))!) : null));
        const owned = Object.values(l.picks)
          .filter((p) => p.kind === "owned")
          .map((p) => snap.items.find((i) => i.assetId === (p as { assetId: string }).assetId))
          .filter((i): i is InventoryItem => !!i);
        values.push({
          summary: s,
          owned: sum(owned.map((i) => bestPrice(i.prices)?.amount ?? 0)),
          toBuy: sum(marketPrices.map((p) => p?.amount ?? 0)),
          unpriced: marketPrices.filter((p) => !p).length,
          budget: l.budgetCents / 100,
        });
      }
      setLoadouts(values);
    })().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const stats = useMemo(() => {
    if (!items) return null;
    const best = totals(items, bestPrice);
    const steam = totals(items, (p) => p.steam);
    const median = totals(items, (p) => p.steamMedian);
    const csf = totals(items, (p) => p.csfloat);
    const receiveSteam = sum(items.map((i) => (i.prices.steam ? steamReceive(Math.round(i.prices.steam.amount * 100), fees) / 100 : 0)));
    const receiveCsf = sum(items.map((i) => (i.prices.csfloat ? csfloatReceive(Math.round(i.prices.csfloat.amount * 100), fees) / 100 : 0)));
    const knivesGloves = items.filter((i) => i.skin.category === "Knives" || i.skin.category === "Gloves");
    const byCategory = CATEGORIES.filter((c) => c !== "All").map((c) => {
      const list = items.filter((i) => i.skin.category === c);
      return { category: c, count: list.length, ...totals(list, bestPrice) };
    }).filter((c) => c.count);
    return { best, steam, median, csf, receiveSteam, receiveCsf, kg: totals(knivesGloves, bestPrice), kgCount: knivesGloves.length, byCategory };
  }, [items, fees]);

  const sorted = useMemo(() => {
    if (!items) return [];
    const v = (i: InventoryItem) =>
      sortBy === "steam" ? i.prices.steam?.amount ?? -1 : sortBy === "csfloat" ? i.prices.csfloat?.amount ?? -1 : bestPrice(i.prices)?.amount ?? -1;
    return [...items].sort((a, b) => (sortBy === "name" ? a.skin.name.localeCompare(b.skin.name) : v(b) - v(a)));
  }, [items, sortBy]);

  if (error) return <div className="page"><PageHeader title="Valuation" /><p className="form-error">{error}</p></div>;
  if (!items || !stats) return <div className="page"><PageHeader title="Valuation" /><Loading label="Adding up your inventory…" /></div>;

  const wishPriced = wish.filter((w) => w.currentPrice);
  const wishCost = sum(wishPriced.map((w) => w.currentPrice!.amount));

  return (
    <div className="page">
      <PageHeader
        title="Valuation"
        subtitle="What your inventory and plans are worth at current market prices. Every number says where it comes from."
        actions={<button className="btn" onClick={() => navigate("/inventory")}><Icon name="refresh" size={15} />Update prices in Inventory</button>}
      />

      <section className="val-cards">
        <ValueCard label="Inventory value" value={stats.best.value} note={`CSFloat lowest listing, else Steam lowest listing · ${stats.best.priced} of ${items.length} items priced`} updated={stats.best.updated} />
        <ValueCard label="Steam lowest listings" value={stats.steam.value} note={`${stats.steam.priced} items · what buyers would pay now on Steam`} updated={stats.steam.updated} />
        <ValueCard label="Steam median sales (24 h)" value={stats.median.value} note={`${stats.median.priced} items with recent sales`} updated={stats.median.updated} />
        <ValueCard label="CSFloat lowest listings" value={stats.csf.value} note={stats.csf.priced ? `${stats.csf.priced} items · USD` : "No CSFloat prices (no API key saved)"} updated={stats.csf.updated} />
        <ValueCard label="You'd receive selling on Steam" value={stats.receiveSteam} note={`Estimate after ${fees.steamPct}% Steam + ${fees.gamePct}% CS2 fee, at the lowest listing`} estimate />
        {stats.csf.priced > 0 && <ValueCard label="You'd receive selling on CSFloat" value={stats.receiveCsf} note={`Estimate after ${fees.csfloatPct}% seller fee`} estimate />}
      </section>

      <div className="val-grid">
        <section className="panel">
          <div className="panel__head"><h2>By category</h2></div>
          <table className="val-table">
            <thead><tr><th>Category</th><th>Items</th><th>Priced</th><th>Value (USD)</th></tr></thead>
            <tbody>
              {stats.byCategory.map((c) => (
                <tr key={c.category}><td>{c.category}</td><td>{c.count}</td><td>{c.priced}</td><td className="mono">{formatMoney(c.value)}</td></tr>
              ))}
              <tr className="val-table__total"><td>Knives and gloves</td><td>{stats.kgCount}</td><td>{stats.kg.priced}</td><td className="mono">{formatMoney(stats.kg.value)}</td></tr>
            </tbody>
          </table>
        </section>

        <section className="panel">
          <div className="panel__head"><h2>Loadouts</h2><button className="link-btn" onClick={() => navigate("/loadout")}>Open Loadout Studio</button></div>
          <table className="val-table">
            <thead><tr><th>Loadout</th><th>You own</th><th>To buy</th><th>Budget</th><th>Left</th></tr></thead>
            <tbody>
              {loadouts.map((l) => (
                <tr key={l.summary.id}>
                  <td>{l.summary.name}<small className="muted"> · {l.summary.slotCount} of {ALL_SLOTS.length} slots</small></td>
                  <td className="mono">{formatMoney(l.owned)}</td>
                  <td className="mono">{formatMoney(l.toBuy)}{l.unpriced ? <small className="muted"> +{l.unpriced} unpriced</small> : null}</td>
                  <td className="mono">{formatMoney(l.budget)}</td>
                  <td className={`mono ${l.budget - l.toBuy < 0 ? "delta is-down" : ""}`}>{formatMoney(l.budget - l.toBuy)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <small className="muted">USD · CSFloat lowest listing, else Steam lowest listing · market ideas priced in Field-Tested where possible</small>
        </section>

        <section className="panel">
          <div className="panel__head"><h2>Planned purchases</h2><button className="link-btn" onClick={() => navigate("/wishlist")}>Open Wishlist</button></div>
          <ul className="rarity-legend">
            <li>Wishlist at current prices<b>{formatMoney(wishCost)} USD</b></li>
            <li>Wishlist at your targets<b>{formatMoney(sum(wish.map((w) => w.targetPrice)))} USD</b></li>
            <li>Wishlist items without a price<b>{wish.length - wishPriced.length}</b></li>
            <li>Loadout purchases (all loadouts)<b>{formatMoney(sum(loadouts.map((l) => l.toBuy)))} USD</b></li>
          </ul>
        </section>
      </div>

      <section className="panel val-items">
        <div className="panel__head">
          <h2>Every item</h2>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} aria-label="Sort">
            <option value="best">Sort by value</option>
            <option value="steam">Sort by Steam lowest</option>
            <option value="csfloat">Sort by CSFloat lowest</option>
            <option value="name">Sort by name</option>
          </select>
        </div>
        <table className="val-table">
          <thead><tr><th>Item</th><th>Steam lowest</th><th>Steam median (24 h)</th><th>CSFloat lowest</th><th>Steam vs CSFloat</th></tr></thead>
          <tbody>
            {sorted.map((i) => {
              const s = i.prices.steam;
              const c = i.prices.csfloat;
              const diff = s && c && s.currency === c.currency ? c.amount - s.amount : null;
              return (
                <tr key={i.assetId} onClick={() => navigate(`/inspect/${i.assetId}`)} className="val-table__row">
                  <td>{i.marketHashName || i.skin.name}{!i.marketable && <> <Tag>Not marketable</Tag></>}</td>
                  <td><PriceTag price={s} compact missing="—" /></td>
                  <td><PriceTag price={i.prices.steamMedian} compact missing="—" />{i.prices.steamMedian?.volume != null && <small className="muted"> {i.prices.steamMedian.volume} sold</small>}</td>
                  <td><PriceTag price={c} compact missing="—" /></td>
                  <td className="muted">{diff === null ? "—" : `${diff < 0 ? "CSFloat" : "Steam"} ${formatMoney(Math.abs(diff))} cheaper`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function ValueCard({ label, value, note, updated, estimate }: { label: string; value: number; note: string; updated?: string | null; estimate?: boolean }) {
  return (
    <div className="val-card">
      <span className="label">{label}{estimate && <Tag tone="warn">Estimate</Tag>}</span>
      <strong>{formatMoney(value)} USD</strong>
      <small className="muted">{note}{updated ? ` · updated ${timeAgo(updated)}` : ""}</small>
    </div>
  );
}
