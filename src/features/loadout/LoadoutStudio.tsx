import { useCallback, useEffect, useMemo, useState } from "react";
import { catalogService, inventoryService, loadoutService, priceService } from "../../services";
import { useService } from "../../services/useService";
import type { CatalogSkin, InventoryItem, ItemPrices, LoadoutState, LoadoutSummary, Pick } from "../../services/types";
import { formatMoney, splitName } from "../../services/format";
import { ItemArt, Loading, Modal, PageHeader, PriceTag, Segmented, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { ALL_SLOTS, GROUPS, SLOTS, itemFits, skinFits, type Side, type Slot } from "./slots";
import { compareLoadouts, resolvePick, summarize, type IdeaPrice, type Resolved } from "./budget";
import { bestPrice, ideaWear, itemValue, marketName } from "../../services/prices";

type NameDialog = { mode: "new" | "rename" | "duplicate"; value: string } | null;

export function LoadoutStudio() {
  const inv = useService(() => inventoryService.getInventory(), []);
  const cat = useService(() => catalogService.getSkins(), []);
  const [list, setList] = useState<LoadoutSummary[]>([]);
  const [loadout, setLoadout] = useState<LoadoutState | null>(null);
  const [mode, setMode] = useState<"edit" | "compare">("edit");
  const [side, setSide] = useState<Side>("T");
  const [editing, setEditing] = useState<Slot | null>(null);
  const [dialog, setDialog] = useState<NameDialog>(null);
  const [error, setError] = useState<string | null>(null);
  // Real prices for market ideas, keyed by market hash name (exterior used for pricing: Field-Tested when possible).
  const [book, setBook] = useState<Map<string, ItemPrices>>(new Map());
  const [pricing, setPricing] = useState<string | null>(null);

  const report = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const reloadList = useCallback(() => loadoutService.list().then(setList).catch(report), []);

  useEffect(() => {
    reloadList();
    loadoutService.get().then(setLoadout).catch(report);
  }, [reloadList]);

  const items = useMemo(() => inv.data ?? [], [inv.data]);
  const catalog = useMemo(() => cat.data ?? [], [cat.data]);

  // First visit: equip the most valuable owned item per slot. Other slots keep the default weapon;
  // market ideas are only added when the user picks them.
  useEffect(() => {
    if (!loadout || loadout.initialized || !inv.data || !cat.data) return;
    const auto: Record<string, Pick> = {};
    for (const s of ALL_SLOTS) {
      const best = inv.data.filter((i) => itemFits(s, i)).sort((a, b) => itemValue(b) - itemValue(a))[0];
      if (best) auto[s.id] = { kind: "owned", assetId: best.assetId };
    }
    loadoutService.replace(loadout.id, auto).then(setLoadout).then(reloadList).catch(report);
  }, [inv.data, cat.data, loadout, reloadList]);

  const priceFor = useCallback<IdeaPrice>(
    (skin) => {
      const wear = ideaWear(skin);
      const p = book.get(marketName(skin, wear));
      return { wear, price: p ? bestPrice(p) : null };
    },
    [book],
  );

  const resolveFor = useCallback(
    (l: LoadoutState) =>
      Object.fromEntries(ALL_SLOTS.map((s) => [s.id, resolvePick(s, l.picks[s.id], items, catalog, priceFor)])) as Record<string, Resolved | null>,
    [items, catalog, priceFor],
  );

  // Load stored prices for market ideas in this loadout, then ask the markets for any that are missing.
  useEffect(() => {
    if (!loadout || !catalog.length) return;
    const names = Object.values(loadout.picks)
      .filter((p): p is Extract<Pick, { kind: "market" }> => p.kind === "market")
      .map((p) => catalog.find((s) => s.id === p.skinId))
      .filter((s): s is CatalogSkin => !!s)
      .map((s) => marketName(s, ideaWear(s)));
    if (!names.length) return;
    let cancelled = false;
    (async () => {
      const cached = await priceService.cached(names);
      if (cancelled) return;
      setBook((b) => new Map([...b, ...cached]));
      const missing = names.filter((n) => !cached.get(n) || !bestPrice(cached.get(n)!));
      if (!missing.length) return;
      setPricing(`Pricing ${missing.length} market ideas…`);
      const run = { cancelled: false };
      const r = await priceService.refreshMany(missing, { signal: run, onProgress: (d, t) => !cancelled && setPricing(`Pricing market ideas ${d} / ${t}`) });
      if (cancelled) return;
      setBook(new Map([...(await priceService.cached(names))]));
      setPricing(r.errors.length ? r.errors.map((e) => `${e.source}: ${e.message}`).join(" ") : null);
    })().catch(() => setPricing(null));
    return () => {
      cancelled = true;
    };
  }, [loadout, catalog]);
  const resolved = useMemo(() => (loadout ? resolveFor(loadout) : {}), [loadout, resolveFor]);
  const summary = useMemo(() => (loadout ? summarize(loadout, resolved) : null), [loadout, resolved]);

  const act = async (p: Promise<LoadoutState | void>) => {
    try {
      setError(null);
      const r = await p;
      if (r) setLoadout(r);
      await reloadList();
    } catch (e) {
      report(e);
    }
  };

  const select = (id: number) => act(loadoutService.get(id));

  const submitName = async () => {
    if (!dialog || !loadout) return;
    const name = dialog.value;
    if (dialog.mode === "new") await act(loadoutService.create(name));
    if (dialog.mode === "duplicate") await act(loadoutService.duplicate(loadout.id, name));
    if (dialog.mode === "rename") await act(loadoutService.rename(loadout.id, name).then(() => loadoutService.get(loadout.id)));
    setDialog(null);
  };

  const remove = async () => {
    if (!loadout || !confirm(`Delete the loadout "${loadout.name}"? This cannot be undone.`)) return;
    try {
      await loadoutService.remove(loadout.id);
      setLoadout(await loadoutService.get());
      await reloadList();
    } catch (e) {
      report(e);
    }
  };

  if (inv.loading || cat.loading || !loadout || !summary) return <div className="page"><PageHeader title="Loadout Studio" /><Loading /></div>;

  return (
    <div className="page">
      <PageHeader
        title="Loadout Studio"
        sample={false}
        subtitle="Plan T and CT loadouts with your own skins and market ideas."
        actions={
          <>
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: "edit", label: "Edit" },
                { value: "compare", label: "Compare" },
              ]}
            />
          </>
        }
      />

      <div className="loadout-bar">
        <select value={loadout.id} onChange={(e) => select(Number(e.target.value))} aria-label="Loadout">
          {list.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <button className="btn btn--ghost" onClick={() => setDialog({ mode: "new", value: "New loadout" })}><Icon name="plus" size={15} />New</button>
        <button className="btn btn--ghost" onClick={() => setDialog({ mode: "rename", value: loadout.name })}>Rename</button>
        <button className="btn btn--ghost" onClick={() => setDialog({ mode: "duplicate", value: `${loadout.name} (copy)` })}>Duplicate</button>
        <button className="btn btn--ghost" onClick={remove} disabled={list.length <= 1}><Icon name="trash" size={15} />Delete</button>
        <span className="loadout-bar__spacer" />
        <Segmented
          value={side}
          onChange={setSide}
          options={[
            { value: "T", label: <span className="side side--t">Terrorist</span> },
            { value: "CT", label: <span className="side side--ct">Counter-Terrorist</span> },
          ]}
        />
      </div>
      {error && <p className="form-error">{error}</p>}
      {pricing && <p className="muted">{pricing}</p>}

      {mode === "compare" ? (
        <LoadoutCompare current={loadout} list={list} side={side} resolveFor={resolveFor} />
      ) : (
        <>
          <div className="loadout-top">
            <BudgetPanel loadout={loadout} summary={summary} onBudget={(usd) => act(loadoutService.setBudget(loadout.id, usd * 100).then(() => loadoutService.get(loadout.id)))} />
            <MissingPanel summary={summary} />
          </div>

          <div className={`loadout loadout--${side.toLowerCase()}`}>
            {GROUPS.map((g) => {
              const groupSlots = SLOTS[side].filter((s) => s.group === g);
              return (
                <section key={g} className={`loadout__group loadout__group--${g.replace(/\s/g, "-").toLowerCase()}`}>
                  <h3>{g}</h3>
                  <div className="loadout__slots">
                    {groupSlots.map((s) => (
                      <SlotCard key={s.id} slot={s} r={resolved[s.id]} over={summary.slotOverBudget[s.id]} limit={loadout.slotBudgets[s.id]} onClick={() => setEditing(s)} />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      {editing && (
        <SlotPicker
          slot={editing}
          owned={items.filter((i) => itemFits(editing, i))}
          market={catalog.filter((s) => skinFits(editing, s))}
          priceBook={book}
          current={loadout.picks[editing.id]}
          slotBudget={loadout.slotBudgets[editing.id]}
          onPick={(p) => {
            act(loadoutService.setSlot(loadout.id, editing.id, p ?? null));
            setEditing(null);
          }}
          onSlotBudget={(usd) => act(loadoutService.setSlotBudget(loadout.id, editing.id, usd === null ? null : usd * 100))}
          onClose={() => setEditing(null)}
        />
      )}

      {dialog && (
        <Modal title={dialog.mode === "new" ? "New loadout" : dialog.mode === "rename" ? "Rename loadout" : "Duplicate loadout"} onClose={() => setDialog(null)}>
          <input autoFocus maxLength={60} value={dialog.value} onChange={(e) => setDialog({ ...dialog, value: e.target.value })} onKeyDown={(e) => e.key === "Enter" && submitName()} />
          <div className="modal__foot">
            <button className="btn btn--ghost" onClick={() => setDialog(null)}>Cancel</button>
            <button className="btn btn--primary" onClick={submitName} disabled={!dialog.value.trim()}>Save</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SlotCard({ slot, r, over, limit, onClick }: { slot: Slot; r: Resolved | null; over?: { limit: number; cost: number }; limit?: number; onClick: () => void }) {
  return (
    <button className={`slot ${r ? "is-filled" : ""} ${over ? "is-over" : ""}`} onClick={onClick} style={r ? { ["--rarity" as string]: r.skin.rarity.color } : undefined}>
      <span className="slot__label">{slot.label}</span>
      {r ? (
        <>
          <ItemArt src={r.skin.image} alt={r.skin.name} rarity={r.skin.rarity} size="sm" />
          <span className="slot__name">{splitName(r.skin.name).finish || r.skin.name}</span>
          <span className="slot__meta">
            {r.owned ? <Tag tone="ok">Owned</Tag> : <Tag tone="accent">Not owned</Tag>}
            {r.price && <PriceTag price={r.price} compact />}
          </span>
          {over && <span className="slot__warn">Over slot budget ({formatMoney(over.limit)} USD)</span>}
        </>
      ) : (
        <span className="slot__empty"><Icon name="plus" />{slot.agent ? "None" : "Default"}</span>
      )}
      {limit !== undefined && !over && <span className="slot__limit">Limit {formatMoney(limit / 100)} USD</span>}
    </button>
  );
}

function BudgetPanel({ loadout, summary, onBudget }: { loadout: LoadoutState; summary: ReturnType<typeof summarize>; onBudget: (usd: number) => void }) {
  const [value, setValue] = useState(String(loadout.budgetCents / 100));
  useEffect(() => setValue(String(loadout.budgetCents / 100)), [loadout.id, loadout.budgetCents]);
  const pct = Math.min(100, (summary.toBuyCost / Math.max(summary.budget, 1)) * 100);
  return (
    <section className="budget">
      <div className="budget__nums">
        <div><span className="label">Total value</span><strong>{formatMoney(summary.totalValue)} USD</strong></div>
        <div><span className="label">You own</span><strong>{formatMoney(summary.ownedValue)} USD</strong></div>
        <div><span className="label">To buy ({summary.missing.length})</span><strong>{formatMoney(summary.toBuyCost)} USD</strong></div>
        <label className="budget__input">
          <span className="label">Total budget (USD)</span>
          <input type="number" min={0} step={50} value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => onBudget(Number(value) || 0)} onKeyDown={(e) => e.key === "Enter" && onBudget(Number(value) || 0)} />
        </label>
      </div>
      <div className={`budget__bar ${summary.overBudget ? "is-over" : ""}`}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <small className="muted">
        {summary.overBudget ? `${formatMoney(-summary.remaining)} USD over budget` : `${formatMoney(summary.remaining)} USD left`} · both sides · CSFloat lowest listing, else Steam lowest listing; ideas priced in Field-Tested where it exists
      </small>
    </section>
  );
}

function MissingPanel({ summary }: { summary: ReturnType<typeof summarize> }) {
  return (
    <section className="panel missing">
      <div className="panel__head"><h2>Missing purchases</h2><span className="muted">{summary.missing.length} items</span></div>
      {summary.missing.length === 0 ? (
        <p className="muted">Everything in this loadout is already in your inventory.</p>
      ) : (
        <ol className="missing__list">
          {summary.missing.map((m) => (
            <li key={m.resolved.slot.id} className={m.withinBudget ? "" : "is-over"}>
              <span className="missing__side">{m.resolved.slot.side}</span>
              <span className="missing__name">{m.resolved.skin.name}</span>
              <span className="mono">{m.resolved.price ? `${formatMoney(m.cost)} USD` : "no price"}</span>
              <small>{m.withinBudget ? `${formatMoney(m.cumulative)} total` : "over budget"}</small>
            </li>
          ))}
        </ol>
      )}
      <small className="muted">Market prices change; check the listing before buying. Ideas without a price show "no price".</small>
    </section>
  );
}

function SlotPicker({
  slot,
  owned,
  market,
  current,
  slotBudget,
  priceBook,
  onPick,
  onSlotBudget,
  onClose,
}: {
  slot: Slot;
  owned: InventoryItem[];
  market: CatalogSkin[];
  current?: Pick;
  slotBudget?: number;
  priceBook: Map<string, ItemPrices>;
  onPick: (p: Pick | undefined) => void;
  onSlotBudget: (usd: number | null) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(slotBudget !== undefined ? String(slotBudget / 100) : "");
  const ownedSkinIds = new Set(owned.map((o) => o.skin.id));
  const match = (name: string) => name.toLowerCase().includes(q.trim().toLowerCase());
  const ownedShown = owned.filter((i) => match(i.marketHashName || i.skin.name));
  const ideas = market.filter((s) => !ownedSkinIds.has(s.id) && match(s.name));
  const shown = ideas.slice(0, 60);
  const saveLimit = () => onSlotBudget(limit.trim() === "" ? null : Math.max(0, Number(limit) || 0));
  return (
    <Modal title={`${slot.side} · ${slot.label}`} onClose={onClose} wide>
      <div className="picker__top">
        <input placeholder="Search skins" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="picker__limit">
          <span className="label">Slot budget (USD)</span>
          <input type="number" min={0} placeholder="No limit" value={limit} onChange={(e) => setLimit(e.target.value)} onBlur={saveLimit} onKeyDown={(e) => e.key === "Enter" && saveLimit()} />
        </label>
      </div>
      <h4 className="picker__h">In your inventory <Tag tone="ok">Owned</Tag></h4>
      <div className="picker">
        {ownedShown.length === 0 && <p className="muted">{slot.agent ? "No agents for this side in your inventory." : "No owned skins for this slot."}</p>}
        {ownedShown.map((i) => (
          <button key={i.assetId} className={`picker__item ${current?.kind === "owned" && current.assetId === i.assetId ? "is-on" : ""}`} onClick={() => onPick({ kind: "owned", assetId: i.assetId })}>
            <ItemArt src={i.skin.image} alt={i.skin.name} rarity={i.skin.rarity} size="sm" />
            <span>{i.marketHashName || i.skin.name}</span>
            <small>{i.float !== null ? `Float ${i.float.toFixed(4)}` : i.wear ?? ""}</small>
            <PriceTag price={bestPrice(i.prices)} compact />
          </button>
        ))}
      </div>
      {!slot.agent && (
        <>
          <h4 className="picker__h">
            Market ideas <Tag tone="accent">Not owned</Tag>
            <span className="muted">{ideas.length > shown.length ? `showing ${shown.length} of ${ideas.length}, search to narrow` : ""}</span>
          </h4>
          <div className="picker">
            {shown.length === 0 && <p className="muted">No other skins for this slot.</p>}
            {shown.map((s) => {
              const wear = ideaWear(s);
              const known = priceBook.get(marketName(s, wear));
              return (
                <button key={s.id} className={`picker__item ${current?.kind === "market" && current.skinId === s.id ? "is-on" : ""}`} onClick={() => onPick({ kind: "market", skinId: s.id })}>
                  <ItemArt src={s.image} alt={s.name} rarity={s.rarity} size="sm" />
                  <span>{s.name}</span>
                  <small>{wear ? `priced in ${wear}` : ""}</small>
                  {known && bestPrice(known) ? <PriceTag price={bestPrice(known)} compact /> : <small className="muted">price loads when added</small>}
                </button>
              );
            })}
          </div>
        </>
      )}
      <div className="modal__foot">
        <button className="btn btn--ghost" onClick={() => onPick(undefined)}>{slot.agent ? "No agent" : "Use default weapon"}</button>
      </div>
    </Modal>
  );
}

function LoadoutCompare({
  current,
  list,
  side,
  resolveFor,
}: {
  current: LoadoutState;
  list: LoadoutSummary[];
  side: Side;
  resolveFor: (l: LoadoutState) => Record<string, Resolved | null>;
}) {
  const [otherId, setOtherId] = useState<number | null>(list.find((l) => l.id !== current.id)?.id ?? null);
  const [other, setOther] = useState<LoadoutState | null>(null);
  useEffect(() => {
    if (otherId !== null) loadoutService.get(otherId).then(setOther).catch(() => setOther(null));
  }, [otherId]);

  if (list.length < 2 || otherId === null) {
    return <div className="empty"><strong>Create a second loadout to compare</strong><span>Use New or Duplicate above.</span></div>;
  }
  if (!other) return <Loading />;

  const left = resolveFor(current);
  const right = resolveFor(other);
  const rows = compareLoadouts(left, right, side);
  const sl = summarize(current, left, [side]);
  const sr = summarize(other, right, [side]);
  const cell = (r: Resolved | null) =>
    r ? (
      <div className="cmp__cell">
        <ItemArt src={r.skin.image} alt={r.skin.name} rarity={r.skin.rarity} size="sm" />
        <div>
          <span>{r.skin.name}</span>
          <span className="cmp__tags">{r.owned ? <Tag tone="ok">Owned</Tag> : <Tag tone="accent">Not owned</Tag>}{r.price && <PriceTag price={r.price} compact />}</span>
        </div>
      </div>
    ) : (
      <span className="muted">Default</span>
    );

  return (
    <div className="cmp">
      <table className="cmp__table">
        <thead>
          <tr>
            <th>Slot</th>
            <th>{current.name}</th>
            <th>
              <select value={otherId} onChange={(e) => setOtherId(Number(e.target.value))} aria-label="Compare with">
                {list.filter((l) => l.id !== current.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.slot.id} className={r.same ? "" : "is-diff"}>
              <td className="cmp__slot">{r.slot.label}</td>
              <td>{cell(r.left)}</td>
              <td>{cell(r.right)}</td>
            </tr>
          ))}
          <tr className="cmp__total">
            <td>{side} side totals (USD, sample)</td>
            <td>Owned {formatMoney(sl.ownedValue)} · to buy {formatMoney(sl.toBuyCost)}</td>
            <td>Owned {formatMoney(sr.ownedValue)} · to buy {formatMoney(sr.toBuyCost)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
