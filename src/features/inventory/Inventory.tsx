import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { inventoryService, priceService, uiSettingsService } from "../../services";
import { BackendError, isTauri } from "../../services/backend";
import type { InventoryItem, InventorySnapshot, Wear } from "../../services/types";
import { WEARS } from "../../services/types";
import { formatMoney, splitName, timeAgo } from "../../services/format";
import { Empty, FloatBar, ItemArt, Loading, Modal, PageHeader, PriceTag, RarityTag, SampleBadge, SearchInput, Segmented, StickerRow, Tag, floatSourceLabel } from "../../components/ui";
import { ItemCard } from "../../components/ItemCard";
import { Icon } from "../../components/Icon";
import { ItemDetailPanel } from "./ItemDetailPanel";
import { CATEGORIES, DEFAULT_FILTERS, MAX_COMPARE, applyFilters, raritiesIn, restoreFilters, toggleCompare, type InventoryFilters, type Sort } from "./filters";
import { MAX_AGE_MS, bestPrice, itemValue } from "../../services/prices";
import { clearChanges, describeDiff, lastChanges, onInventorySync, syncInventory, type ChangeLog } from "../../services/inventorySync";
import { onPricesUpdated } from "../../services/launch";

/** Friendly text for inventory errors from Rust. */
function describe(e: unknown): { title: string; text: string } {
  const code = e instanceof BackendError ? e.code : "unknown";
  const message = e instanceof Error ? e.message : String(e);
  switch (code) {
    case "inventory_private":
      return {
        title: "Steam says your inventory is private",
        text: "Your profile can be public while the inventory is not. In Steam open Profile → Edit Profile → Privacy Settings and set Inventory to Public (it is a separate setting). Steam can take a few minutes to apply it; then press Refresh.",
      };
    case "rate_limited":
      return { title: "Steam is limiting requests", text: message };
    case "too_soon":
      return { title: "Please wait a moment", text: message };
    case "network":
    case "timeout":
    case "steam_unavailable":
      return { title: "Could not reach Steam", text: `${message} Check your connection and try again.` };
    default:
      return { title: "Could not load the inventory", text: message };
  }
}


const isStale = (i: InventoryItem) => {
  if (!i.marketable) return false;
  const p = bestPrice(i.prices);
  return !p || Date.now() - new Date(p.fetchedAt).getTime() > MAX_AGE_MS;
};

export function Inventory() {
  const navigate = useNavigate();
  const [priceProgress, setPriceProgress] = useState<string | null>(null);
  const [priceErrors, setPriceErrors] = useState<{ source: string; code: string; message: string }[]>([]);
  const priceRun = useRef<{ cancelled: boolean } | null>(null);
  const [snap, setSnap] = useState<InventorySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{ title: string; text: string } | null>(null);
  const [f, setF] = useState<InventoryFilters>(DEFAULT_FILTERS);
  const [filtersLoaded, setFiltersLoaded] = useState(false);
  const [params, setParams] = useSearchParams();
  const [changes, setChanges] = useState<ChangeLog | null>(lastChanges());
  const newIds = useMemo(() => new Set(changes?.added ?? []), [changes]);
  const [selectedId, setSelectedIdState] = useState<string | null>(params.get("item"));
  // Keep the open item in the URL so other pages can link to it (/inventory?item=<assetId>).
  const setSelectedId = (id: string | null) => {
    setSelectedIdState(id);
    setParams(id ? { item: id } : {}, { replace: true });
  };
  const [compareMode, setCompareMode] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const saveTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    inventoryService
      .snapshot()
      .then(setSnap)
      .catch((e) => setError(describe(e)))
      .finally(() => setLoading(false));
    uiSettingsService
      .getInventoryFilters<InventoryFilters>()
      .then((saved) => setF(restoreFilters(saved)))
      .finally(() => setFiltersLoaded(true));
  }, []);

  // Remember filters (debounced) so they survive a restart.
  useEffect(() => {
    if (!filtersLoaded) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => uiSettingsService.setInventoryFilters(f).catch(() => {}), 400);
  }, [f, filtersLoaded]);

  const set = (patch: Partial<InventoryFilters>) => setF((prev) => ({ ...prev, ...patch }));

  const updatePrices = async (items: InventoryItem[]) => {
    // Most valuable first, so the prices that matter most arrive first; unpriced items go last.
    const byValue = [...items.filter(isStale)].sort((a, b) => itemValue(b) - itemValue(a));
    const names = [...new Set(byValue.map((i) => i.marketHashName))];
    if (!names.length || priceRun.current) return;
    const run = { cancelled: false };
    priceRun.current = run;
    setPriceErrors([]);
    setPriceProgress(`Fast prices for ${names.length} items…`);
    const r = await priceService.refreshMany(names, {
      signal: run,
      // Skinport answers for every item at once; show those before Steam's one-by-one updates.
      onFastPrices: async () => setSnap(await inventoryService.reloadPrices()),
      onProgress: async (done, total) => {
        setPriceProgress(`Steam prices ${done} / ${total}`);
        // Show prices as they arrive, every few items.
        if (done % 3 === 0 || done === total) setSnap(await inventoryService.reloadPrices());
      },
    });
    setSnap(await inventoryService.reloadPrices());
    setPriceErrors(r.errors);
    setPriceProgress(null);
    priceRun.current = null;
  };

  // Prices are refreshed at launch in the background (services/launch.ts); follow that and the inventory sync here.
  useEffect(() => {
    const offPrices = onPricesUpdated(() => inventoryService.snapshot().then(setSnap).catch(() => {}));
    const offSync = onInventorySync((r) => {
      if (r.snapshot) setSnap(r.snapshot);
      setChanges(lastChanges());
    });
    return () => {
      offPrices();
      offSync();
    };
  }, []);

  useEffect(() => () => {
    if (priceRun.current) priceRun.current.cancelled = true;
  }, []);

  // Manual refresh goes through the same sync as launch, so added and removed items are detected here too.
  const refresh = async () => {
    setRefreshing(true);
    setError(null);
    const r = await syncInventory("manual");
    if (r.skipped) setError(describe(new BackendError(r.skipped.code, r.skipped.message)));
    else if (r.added.length) await updatePrices((r.snapshot?.items ?? []).filter((i) => r.added.includes(i.assetId)));
    setRefreshing(false);
  };

  const data = useMemo(() => snap?.items ?? [], [snap]);
  const items = useMemo(() => applyFilters(data, f), [data, f]);
  const rarities = useMemo(() => raritiesIn(data), [data]);
  const activeFilters = (Object.keys(DEFAULT_FILTERS) as (keyof InventoryFilters)[]).filter((k) => k !== "view" && k !== "sort" && f[k] !== DEFAULT_FILTERS[k]).length;

  const selected = data.find((i) => i.assetId === selectedId) ?? null;
  const selIndex = selected ? items.findIndex((i) => i.assetId === selected.assetId) : -1;
  const total = items.reduce((s, i) => s + itemValue(i), 0);
  const live = snap?.origin === "live";
  const desktop = isTauri();

  const onItem = (i: InventoryItem) => {
    if (compareMode) setCompareIds((ids) => toggleCompare(ids, i.assetId));
    else setSelectedId(i.assetId);
  };

  return (
    <div className={`page page--split ${selected && !compareMode ? "has-detail" : ""}`}>
      <div className="page__main">
        <PageHeader
          title="Inventory"
          sample={!desktop}
          subtitle={snap ? `${items.length} of ${data.length} items · ${formatMoney(total)} USD market value (CSFloat lowest, else Steam lowest, else Skinport lowest) · ${data.filter((i) => bestPrice(i.prices)).length} priced${data.some((i) => !i.marketable) ? ` · ${data.filter((i) => !i.marketable).length} not marketable` : ""} · all owned` : undefined}
          actions={
            <>
              {desktop && (
                <span className="inv-status">
                  {!live && <SampleBadge label="Sample prices" />}
                  <small className="muted">{snap?.fetchedAt ? `Items from Steam · loaded ${timeAgo(snap.fetchedAt)}` : "Not loaded from Steam yet"}</small>
                  <button className="btn" onClick={() => updatePrices(data)} disabled={!!priceProgress || !live} title="Fills every item from Skinport in one request, then asks Steam (most valuable first) and CSFloat for prices older than 6 hours">
                    {priceProgress ? <span className="spinner" /> : <Icon name="market" size={15} />}
                    {priceProgress ?? "Update prices"}
                  </button>
                  <button className="btn" onClick={refresh} disabled={refreshing}>
                    {refreshing ? <span className="spinner" /> : <Icon name="refresh" size={15} />}
                    {refreshing ? "Loading…" : "Refresh"}
                  </button>
                </span>
              )}
              <Segmented
                value={f.view}
                onChange={(view) => set({ view })}
                options={[
                  { value: "grid", label: <><Icon name="grid" size={15} />Grid</> },
                  { value: "list", label: <><Icon name="list" size={15} />List</> },
                ]}
              />
            </>
          }
        />

        {changes && (changes.added.length > 0 || changes.removed.length > 0) && (
          <div className="notice notice--sync">
            <Icon name="refresh" size={16} />
            <div>
              <strong>Steam inventory changed {timeAgo(changes.at)}: {describeDiff(changes)}</strong>
              <span>
                {changes.added.length > 0 && "New items are marked New. "}
                {changes.removed.length > 0 && `Gone: ${changes.removed.slice(0, 4).map((r) => r.name).join(", ")}${changes.removed.length > 4 ? "…" : ""}. `}
                {changes.loadoutSlotsChanged > 0 && `${changes.loadoutSlotsChanged} loadout slot${changes.loadoutSlotsChanged === 1 ? " now shows that skin as" : "s now show those skins as"} Not owned.`}
              </span>
            </div>
            <button className="btn btn--ghost" onClick={() => { clearChanges(); setChanges(null); }}>Got it</button>
          </div>
        )}

        {error && (
          <div className={`notice ${error.title.startsWith("Please wait") ? "" : "notice--error"}`}>
            <Icon name="info" size={16} />
            <div>
              <strong>{error.title}</strong>
              <span>{error.text}</span>
            </div>
          </div>
        )}

        {priceErrors.map((e) => (
          <div key={e.source + e.code} className={`notice ${e.code === "csfloat_key_missing" ? "" : "notice--error"}`}>
            <Icon name="info" size={16} />
            <div>
              <strong>{e.code === "csfloat_key_missing" ? "CSFloat prices need your API key" : `${e.source} prices paused`}</strong>
              <span>{e.message}</span>
            </div>
            {e.code.startsWith("csfloat_key") && <button className="btn" onClick={() => navigate("/settings")}>Open Settings</button>}
          </div>
        ))}

        <div className="toolbar">
          <SearchInput value={f.query} onChange={(query) => set({ query })} placeholder="Search items, stickers or collections" />
          <select value={f.wear} onChange={(e) => set({ wear: e.target.value as "All" | Wear })} aria-label="Exterior">
            <option value="All">All exteriors</option>
            {WEARS.map((w) => <option key={w}>{w}</option>)}
          </select>
          <select value={f.rarity} onChange={(e) => set({ rarity: e.target.value })} aria-label="Rarity">
            <option value="All">All rarities</option>
            {rarities.map((r) => <option key={r}>{r}</option>)}
          </select>
          <select value={f.tradable} onChange={(e) => set({ tradable: e.target.value as InventoryFilters["tradable"] })} aria-label="Tradable">
            <option value="all">Tradable or not</option>
            <option value="tradable">Tradable now</option>
            <option value="hold">On trade hold</option>
          </select>
          <select value={f.sort} onChange={(e) => set({ sort: e.target.value as Sort })} aria-label="Sort">
            <option value="value-desc">Price: high to low</option>
            <option value="value-asc">Price: low to high</option>
            <option value="float-asc">Float: lowest first</option>
            <option value="float-desc">Float: highest first</option>
            <option value="category">Category</option>
            <option value="rarity">Rarity</option>
            <option value="name">Name</option>
          </select>
        </div>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button key={c} className={`chip ${f.category === c ? "is-on" : ""}`} onClick={() => set({ category: c })}>
              {c}
              <small>{c === "All" ? data.length : data.filter((i) => i.skin.category === c).length}</small>
            </button>
          ))}
          <span className="chips__sep" />
          <button className={`chip ${f.stattrak ? "is-on" : ""}`} onClick={() => set({ stattrak: !f.stattrak })}>StatTrak™</button>
          <button className={`chip ${f.souvenir ? "is-on" : ""}`} onClick={() => set({ souvenir: !f.souvenir })}>Souvenir</button>
          <button className={`chip ${f.stickers ? "is-on" : ""}`} onClick={() => set({ stickers: !f.stickers })}>Has stickers</button>
          {activeFilters > 0 && (
            <button className="link-btn" onClick={() => setF({ ...DEFAULT_FILTERS, view: f.view, sort: f.sort })}>Clear filters ({activeFilters})</button>
          )}
          <span className="chips__spacer" />
          <button
            className={`chip ${compareMode ? "is-on" : ""}`}
            onClick={() => {
              setCompareMode(!compareMode);
              setCompareIds([]);
              setSelectedId(null);
            }}
          >
            <Icon name="list" size={14} />Compare
          </button>
        </div>

        {compareMode && (
          <div className="compare-bar">
            <span>
              {compareIds.length === 0 ? `Select 2 to ${MAX_COMPARE} items to compare.` : `${compareIds.length} of ${MAX_COMPARE} selected`}
            </span>
            <button className="btn btn--primary" disabled={compareIds.length < 2} onClick={() => setShowCompare(true)}>Compare side by side</button>
            {compareIds.length > 0 && <button className="btn btn--ghost" onClick={() => setCompareIds([])}>Clear</button>}
          </div>
        )}

        {loading ? (
          <Loading label={desktop ? "Loading your inventory…" : "Loading…"} />
        ) : !snap ? (
          <Empty title="No inventory loaded" hint="Use Refresh to load it from Steam." />
        ) : data.length === 0 ? (
          <Empty title="Your CS2 inventory is empty" hint="Items you get in CS2 appear here after a refresh." />
        ) : items.length === 0 ? (
          <Empty title="No items match" hint="Try clearing a filter or the search." />
        ) : f.view === "grid" ? (
          <div className="item-grid">
            {items.map((i) => (
              <ItemCard
                key={i.assetId}
                item={i}
                isNew={newIds.has(i.assetId)}
                selected={compareMode ? compareIds.includes(i.assetId) : i.assetId === selectedId}
                checkable={compareMode}
                onClick={() => onItem(i)}
              />
            ))}
          </div>
        ) : (
          <table className="item-table">
            <thead>
              <tr><th /><th>Item</th><th>Exterior</th><th>Float</th><th>Seed</th><th>Stickers</th><th>Price</th></tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const n = splitName(i.skin.name);
                const on = compareMode ? compareIds.includes(i.assetId) : i.assetId === selectedId;
                return (
                  <tr key={i.assetId} className={on ? "is-selected" : ""} onClick={() => onItem(i)} style={{ ["--rarity" as string]: i.skin.rarity.color }}>
                    <td className="item-table__art"><ItemArt src={i.skin.image} alt={i.skin.name} rarity={i.skin.rarity} size="sm" /></td>
                    <td>
                      <strong>{i.stattrak && <span className="st">ST™ </span>}{i.souvenir && <span className="st">Souvenir </span>}{n.weapon}</strong>
                      <small>{n.finish || i.itemType}</small>
                    </td>
                    <td>{i.wear ?? "—"}{!i.tradable && <> <Tag tone="warn">Hold</Tag></>}</td>
                    <td className="mono">{i.float !== null ? i.float.toFixed(6) : "—"}</td>
                    <td className="mono">{i.paintSeed ?? "—"}</td>
                    <td><StickerRow stickers={i.stickers} size={22} /></td>
                    <td><PriceTag price={bestPrice(i.prices)} compact /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {selected && !compareMode && (
        <ItemDetailPanel
          item={selected}
          live={live}
          onClose={() => setSelectedId(null)}
          onPrev={selIndex > 0 ? () => setSelectedId(items[selIndex - 1].assetId) : undefined}
          onNext={selIndex >= 0 && selIndex < items.length - 1 ? () => setSelectedId(items[selIndex + 1].assetId) : undefined}
          onPrices={async () => setSnap(await inventoryService.reloadPrices())}
        />
      )}
      {showCompare && (
        <CompareModal items={compareIds.map((id) => data.find((i) => i.assetId === id)).filter((i): i is InventoryItem => !!i)} onClose={() => setShowCompare(false)} />
      )}
    </div>
  );
}

function CompareModal({ items, onClose }: { items: InventoryItem[]; onClose: () => void }) {
  const rows: { label: string; render: (i: InventoryItem) => React.ReactNode }[] = [
    { label: "Rarity", render: (i) => <RarityTag rarity={i.skin.rarity} /> },
    { label: "Type", render: (i) => i.itemType || i.skin.category },
    { label: "Exterior", render: (i) => i.wear ?? "—" },
    {
      label: "Float",
      render: (i) =>
        i.float !== null ? (
          <div className="cmpi__float"><FloatBar value={i.float} min={i.skin.minFloat} max={i.skin.maxFloat} /><small className="muted">{floatSourceLabel(i.floatSource)}</small></div>
        ) : (
          <span className="muted">Not available</span>
        ),
    },
    { label: "Paint seed", render: (i) => <span className="mono">{i.paintSeed ?? "—"}</span> },
    { label: "Collection", render: (i) => i.collection ?? "—" },
    {
      label: "Stickers",
      render: (i) =>
        i.stickers.length ? (
          <ul className="cmpi__stickers">{i.stickers.map((s) => <li key={s.slot}>{s.sticker.name.replace(/^(Sticker|Patch|Charm) \| /, "")}</li>)}</ul>
        ) : (
          <span className="muted">None</span>
        ),
    },
    { label: "StatTrak™ / Souvenir", render: (i) => [i.stattrak && "StatTrak™", i.souvenir && "Souvenir"].filter(Boolean).join(", ") || "No" },
    { label: "Tradable", render: (i) => (i.tradable ? "Yes" : "Trade hold") },
    { label: "Price", render: (i) => <PriceTag price={bestPrice(i.prices)} /> },
  ];
  return (
    <Modal title={`Compare ${items.length} items`} onClose={onClose} wide>
      <div className="cmpi" style={{ ["--cols" as string]: items.length }}>
        <div className="cmpi__head" />
        {items.map((i) => (
          <div key={i.assetId} className="cmpi__item" style={{ ["--rarity" as string]: i.skin.rarity.color }}>
            <ItemArt src={i.skin.image} alt={i.skin.name} rarity={i.skin.rarity} size="sm" />
            <strong>{i.skin.name}</strong>
            <Tag tone="ok">Owned</Tag>
          </div>
        ))}
        {rows.map((r) => (
          <div key={r.label} className="cmpi__row">
            <div className="cmpi__label">{r.label}</div>
            {items.map((i) => <div key={i.assetId} className="cmpi__cell">{r.render(i)}</div>)}
          </div>
        ))}
      </div>
    </Modal>
  );
}
