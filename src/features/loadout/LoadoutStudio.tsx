import { useEffect, useMemo, useState } from "react";
import { catalogService, inventoryService, loadoutService, marketService } from "../../services";
import { useService } from "../../services/useService";
import type { CatalogSkin, InventoryItem, LoadoutState, Pick, Price } from "../../services/types";
import { formatMoney, splitName } from "../../services/format";
import { ItemArt, Loading, Modal, PageHeader, PriceTag, Segmented, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { GROUPS, SLOTS, type Side, type Slot } from "./slots";

type Picks = Record<string, Pick>;

type Resolved = { skin: CatalogSkin; owned: boolean; price: Price | null; item?: InventoryItem; wear?: string };

function fits(slot: Slot, skin: CatalogSkin) {
  if (slot.category) return skin.category === slot.category;
  return !!slot.weapons?.includes(skin.weaponId);
}

export function LoadoutStudio() {
  const inv = useService(() => inventoryService.getInventory(), []);
  const cat = useService(() => catalogService.getSkins(), []);
  const [side, setSide] = useState<Side>("T");
  const [loadout, setLoadout] = useState<LoadoutState | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    loadoutService.get().then(setLoadout).catch((e) => setSaveError(String(e.message ?? e)));
  }, []);

  const picks: Picks | undefined = loadout?.picks;
  const budget = (loadout?.budgetCents ?? 150000) / 100;
  const persist = (p: Promise<LoadoutState>) =>
    p.then((l) => { setLoadout(l); setSaveError(null); }).catch((e) => setSaveError(e instanceof Error ? e.message : String(e)));
  const setBudget = (value: number) => {
    if (loadout) setLoadout({ ...loadout, budgetCents: Math.round(value * 100) });
    loadoutService.setBudget(Math.round(value * 100)).catch((e) => setSaveError(String(e.message ?? e)));
  };
  const [editing, setEditing] = useState<Slot | null>(null);

  // First visit: equip the most valuable owned item per slot, else the cheapest market skin.
  useEffect(() => {
    if (!loadout || loadout.initialized || !inv.data || !cat.data) return;
    const auto: Picks = {};
    for (const s of [...SLOTS.T, ...SLOTS.CT]) {
      const best = inv.data.filter((i) => fits(s, i.skin)).sort((a, b) => b.prices.csfloat.amount - a.prices.csfloat.amount)[0];
      if (best) {
        auto[s.id] = { kind: "owned", assetId: best.assetId };
        continue;
      }
      const cheapest = cat.data
        .filter((k) => fits(s, k))
        .map((k) => ({ k, l: marketService.cheapestFor(k.id) }))
        .filter((x) => x.l && x.l.price.amount < 400)
        .sort((a, b) => a.l!.price.amount - b.l!.price.amount)[0];
      if (cheapest) auto[s.id] = { kind: "market", skinId: cheapest.k.id };
    }
    persist(loadoutService.replace(auto));
  }, [inv.data, cat.data, loadout]); // eslint-disable-line react-hooks/exhaustive-deps

  const resolve = (p: Pick | undefined): Resolved | null => {
    if (!p) return null;
    if (p.kind === "owned") {
      const item = inv.data?.find((i) => i.assetId === p.assetId);
      return item ? { skin: item.skin, owned: true, price: item.prices.csfloat, item, wear: item.wear ?? undefined } : null;
    }
    const skin = cat.data?.find((s) => s.id === p.skinId);
    if (!skin) return null;
    const l = marketService.cheapestFor(skin.id);
    return { skin, owned: false, price: l?.price ?? null, wear: l?.wear };
  };

  const slots = SLOTS[side];
  const resolved = useMemo(() => Object.fromEntries(slots.map((s) => [s.id, resolve(picks?.[s.id])])), [slots, picks, inv.data, cat.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const toBuy = Object.values(resolved).filter((r): r is Resolved => !!r && !r.owned);
  const cost = toBuy.reduce((s, r) => s + (r.price?.amount ?? 0), 0);
  const ownedValue = Object.values(resolved).reduce((s, r) => s + (r && r.owned ? r.price?.amount ?? 0 : 0), 0);
  const pct = Math.min(100, (cost / Math.max(budget, 1)) * 100);

  if (inv.loading || cat.loading || !loadout) return <div className="page"><PageHeader title="Loadout Studio" /><Loading /></div>;

  return (
    <div className="page">
      <PageHeader
        title="Loadout Studio"
        subtitle="Plan your CS2 loadout per side with owned skins and market picks."
        actions={
          <Segmented
            value={side}
            onChange={setSide}
            options={[
              { value: "T", label: <span className="side side--t">Terrorist</span> },
              { value: "CT", label: <span className="side side--ct">Counter-Terrorist</span> },
            ]}
          />
        }
      />

      <section className="budget">
        <div className="budget__nums">
          <div><span className="label">To buy ({toBuy.length})</span><strong>{formatMoney(cost)}</strong></div>
          <div><span className="label">Owned on this side</span><strong>{formatMoney(ownedValue)}</strong></div>
          <label className="budget__input">
            <span className="label">Budget</span>
            <input type="number" min={0} step={50} value={budget} onChange={(e) => setBudget(Number(e.target.value) || 0)} />
          </label>
        </div>
        <div className={`budget__bar ${cost > budget ? "is-over" : ""}`}>
          <span style={{ width: `${pct}%` }} />
        </div>
        <small className="muted">{cost > budget ? `${formatMoney(cost - budget)} over budget` : `${formatMoney(budget - cost)} left`} · cheapest sample listings across Steam and CSFloat</small>
      </section>
      {saveError && <p className="form-error">Could not save the loadout: {saveError}</p>}

      <div className={`loadout loadout--${side.toLowerCase()}`}>
        {GROUPS.map((g) => {
          const groupSlots = slots.filter((s) => s.group === g);
          return (
            <section key={g} className={`loadout__group loadout__group--${g.replace(/\s/g, "-").toLowerCase()}`}>
              <h3>{g}</h3>
              <div className="loadout__slots">
                {groupSlots.map((s) => {
                  const r = resolved[s.id];
                  return (
                    <button key={s.id} className={`slot ${r ? "is-filled" : ""}`} onClick={() => setEditing(s)} style={r ? { ["--rarity" as string]: r.skin.rarity.color } : undefined}>
                      <span className="slot__label">{s.label}</span>
                      {r ? (
                        <>
                          <ItemArt src={r.skin.image} alt={r.skin.name} rarity={r.skin.rarity} size="sm" />
                          <span className="slot__name">{splitName(r.skin.name).finish || r.skin.name}</span>
                          <span className="slot__meta">
                            {r.owned ? <Tag tone="ok">Owned</Tag> : <Tag tone="accent">Not owned</Tag>}
                            {r.price && <PriceTag price={r.price} compact />}
                          </span>
                        </>
                      ) : (
                        <span className="slot__empty"><Icon name="plus" />Default</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {editing && (
        <SlotPicker
          slot={editing}
          owned={(inv.data ?? []).filter((i) => fits(editing, i.skin))}
          market={(cat.data ?? []).filter((s) => fits(editing, s))}
          current={picks?.[editing.id]}
          onPick={(p) => {
            persist(loadoutService.setSlot(editing.id, p ?? null));
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function SlotPicker({
  slot,
  owned,
  market,
  current,
  onPick,
  onClose,
}: {
  slot: Slot;
  owned: InventoryItem[];
  market: CatalogSkin[];
  current?: Pick;
  onPick: (p: Pick | undefined) => void;
  onClose: () => void;
}) {
  const ownedSkinIds = new Set(owned.map((o) => o.skin.id));
  const notOwned = market.filter((s) => !ownedSkinIds.has(s.id));
  return (
    <Modal title={`Choose: ${slot.label}`} onClose={onClose} wide>
      <h4 className="picker__h">In your inventory</h4>
      <div className="picker">
        {owned.length === 0 && <p className="muted">No owned skins for this slot.</p>}
        {owned.map((i) => (
          <button key={i.assetId} className={`picker__item ${current?.kind === "owned" && current.assetId === i.assetId ? "is-on" : ""}`} onClick={() => onPick({ kind: "owned", assetId: i.assetId })}>
            <ItemArt src={i.skin.image} alt={i.skin.name} rarity={i.skin.rarity} size="sm" />
            <span>{i.skin.name}</span>
            <small>{i.wear}</small>
            <PriceTag price={i.prices.csfloat} compact />
          </button>
        ))}
      </div>
      <h4 className="picker__h">From the market <Tag tone="accent">Not owned</Tag></h4>
      <div className="picker">
        {notOwned.length === 0 && <p className="muted">No other skins for this slot in the sample catalog.</p>}
        {notOwned.map((s) => {
          const l = marketService.cheapestFor(s.id);
          return (
            <button key={s.id} className={`picker__item ${current?.kind === "market" && current.skinId === s.id ? "is-on" : ""}`} onClick={() => onPick({ kind: "market", skinId: s.id })}>
              <ItemArt src={s.image} alt={s.name} rarity={s.rarity} size="sm" />
              <span>{s.name}</span>
              <small>{l ? `from ${l.wear}` : "no listing"}</small>
              {l && <PriceTag price={l.price} compact />}
            </button>
          );
        })}
      </div>
      <div className="modal__foot">
        <button className="btn btn--ghost" onClick={() => onPick(undefined)}>Use default weapon</button>
      </div>
    </Modal>
  );
}
