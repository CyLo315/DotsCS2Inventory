import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { catalogService, craftService, wishlistService } from "../../services";
import { useService } from "../../services/useService";
import type { CatalogSkin, Sticker, StickerCraft } from "../../services/types";
import { formatMoney } from "../../services/format";
import { sampleStickerPrice } from "../../mocks/sampleData";
import { priceService } from "../../services";
import { bestPrice } from "../../services/prices";
import { isTauri } from "../../services/backend";
import type { ItemPrices } from "../../services/types";
import { ItemArt, Loading, Modal, PageHeader, RarityTag, SearchInput } from "../../components/ui";
import { Icon } from "../../components/Icon";

// Approximate 2D sticker positions (percent of the art box) per weapon shape. CS2 places stickers on the
// 3D model, so these only show order and rough placement.
type Pos = { left: number; top: number };
const POSITIONS: Record<string, Pos[]> = {
  rifle: [{ left: 22, top: 50 }, { left: 36, top: 46 }, { left: 50, top: 44 }, { left: 64, top: 46 }, { left: 76, top: 52 }],
  sniper: [{ left: 16, top: 50 }, { left: 30, top: 47 }, { left: 46, top: 42 }, { left: 62, top: 46 }, { left: 80, top: 50 }],
  pistol: [{ left: 30, top: 40 }, { left: 42, top: 38 }, { left: 54, top: 38 }, { left: 66, top: 40 }, { left: 48, top: 60 }],
  smg: [{ left: 26, top: 46 }, { left: 38, top: 42 }, { left: 50, top: 42 }, { left: 62, top: 46 }, { left: 74, top: 50 }],
  heavy: [{ left: 20, top: 48 }, { left: 34, top: 46 }, { left: 48, top: 46 }, { left: 62, top: 48 }, { left: 76, top: 52 }],
};
const SNIPERS = ["weapon_awp", "weapon_ssg08", "weapon_scar20", "weapon_g3sg1"];
export function slotPositions(skin: Pick<CatalogSkin, "category" | "weaponId">): Pos[] {
  if (SNIPERS.includes(skin.weaponId)) return POSITIONS.sniper;
  if (skin.category === "Pistols") return POSITIONS.pistol;
  if (skin.category === "SMGs") return POSITIONS.smg;
  if (skin.category === "Heavy") return POSITIONS.heavy;
  return POSITIONS.rifle;
}
export const MAX_STICKERS = 5;

/** Moves the sticker in slot `from` one place left or right (swapping with the neighbour). */
export function moveSlot<T>(slots: T[], from: number, dir: -1 | 1): T[] {
  const to = from + dir;
  if (to < 0 || to >= slots.length) return slots;
  const next = [...slots];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

type Placed = { sticker: Sticker; scrape: number } | null;

export function SkinWorkshop() {
  const [params] = useSearchParams();
  const skins = useService(() => catalogService.getSkins(), []);
  const stickers = useService(() => catalogService.getStickers(), []);
  const weapons = useMemo(() => (skins.data ?? []).filter((s) => s.category !== "Gloves" && s.category !== "Knives"), [skins.data]);
  const [skinId, setSkinId] = useState<string | null>(params.get("skin"));
  const skin: CatalogSkin | undefined = weapons.find((s) => s.id === skinId) ?? weapons.find((s) => s.name === "AK-47 | Redline") ?? weapons[0];
  const [placed, setPlaced] = useState<Placed[]>([null, null, null, null, null]);
  const [pickingSlot, setPickingSlot] = useState<number | null>(null);
  const [active, setActive] = useState<number>(0);

  // Start with a sample craft so the preview is not empty.
  useEffect(() => {
    const s = stickers.data;
    if (!s?.length) return;
    const byName = (n: string, i: number) => s.find((x) => x.name === n) ?? s[i];
    setPlaced((prev) =>
      prev.some(Boolean)
        ? prev
        : [{ sticker: byName("Sticker | Crown (Foil)", 0), scrape: 0 }, null, { sticker: byName("Sticker | Titan (Holo) | Katowice 2014", 3), scrape: 0 }, null, null],
    );
  }, [stickers.data]);

  const [crafts, setCrafts] = useState<StickerCraft[]>([]);
  const [craftName, setCraftName] = useState("");
  const [craftMsg, setCraftMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    craftService.list().then(setCrafts).catch((e) => setCraftMsg({ ok: false, text: String(e.message ?? e) }));
  }, []);

  const saveCraft = async () => {
    if (!skin) return;
    try {
      const slots = placed.flatMap((p, slot) => (p ? [{ slot, stickerId: p.sticker.id, scrape: p.scrape }] : []));
      await craftService.save({ name: craftName.trim() || skin.name, catalogId: skin.id, slots });
      setCrafts(await craftService.list());
      setCraftName("");
      setCraftMsg({ ok: true, text: "Craft saved." });
    } catch (e) {
      setCraftMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };

  const loadCraft = (c: StickerCraft) => {
    const all = stickers.data ?? [];
    setSkinId(c.catalogId);
    const next: Placed[] = [null, null, null, null, null];
    for (const s of c.slots) {
      const st = all.find((x) => x.id === s.stickerId);
      if (st && s.slot < 5) next[s.slot] = { sticker: st, scrape: s.scrape };
    }
    setPlaced(next);
  };

  const deleteCraft = async (id: string) => {
    await craftService.remove(id);
    setCrafts(await craftService.list());
  };

  // Real sticker prices in the desktop app (Steam / CSFloat by exact sticker name); sample prices in the browser preview.
  const live = isTauri();
  const [book, setBook] = useState<Map<string, ItemPrices>>(new Map());
  const [pricing, setPricing] = useState(false);
  const placedNames = placed.filter((p): p is NonNullable<Placed> => !!p).map((p) => p.sticker.name);
  useEffect(() => {
    if (!live || !placedNames.length) return;
    let cancelled = false;
    (async () => {
      const cached = await priceService.cached(placedNames);
      if (cancelled) return;
      setBook((b) => new Map([...b, ...cached]));
      const missing = placedNames.filter((n) => !cached.get(n) || !bestPrice(cached.get(n)!));
      if (!missing.length) return;
      setPricing(true);
      await priceService.refreshMany(missing);
      const fresh = await priceService.cached(placedNames);
      if (!cancelled) setBook((b) => new Map([...b, ...fresh]));
      setPricing(false);
    })().catch(() => setPricing(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, placedNames.join("|")]);
  const stickerPrice = (st: { name: string } & Parameters<typeof sampleStickerPrice>[0]): number | null => {
    if (!live) return sampleStickerPrice(st);
    const p = book.get(st.name);
    return p ? bestPrice(p)?.amount ?? null : null;
  };
  const unknown = placed.filter((p) => p && stickerPrice(p.sticker) === null).length;
  const total = placed.reduce((s, p) => s + (p ? stickerPrice(p.sticker) ?? 0 : 0), 0);
  const slotCount = MAX_STICKERS;
  const positions = skin ? slotPositions(skin) : POSITIONS.rifle;
  const [comparing, setComparing] = useState(false);
  const [wishMsg, setWishMsg] = useState<string | null>(null);

  const addStickersToWishlist = async () => {
    let added = 0;
    for (const p of placed) {
      if (!p) continue;
      const price = stickerPrice(p.sticker);
      const ok = await wishlistService.add({
        id: `wish-${p.sticker.id}`,
        skin: { id: p.sticker.id, name: p.sticker.name, weaponId: "", weaponName: "Sticker", category: "Other", pattern: "", rarity: p.sticker.rarity, minFloat: 0, maxFloat: 1, stattrak: false, team: "both", image: p.sticker.image },
        wear: null,
        targetPrice: price !== null ? Math.round(price * 90) / 100 : 0,
        currentPrice: null,
        alert: true,
        addedAt: new Date().toISOString(),
      });
      if (ok) added++;
    }
    setWishMsg(added ? `${added} sticker${added === 1 ? "" : "s"} added to the wishlist.` : "Those stickers are already on the wishlist.");
  };

  const place = (st: Sticker) => {
    if (pickingSlot === null) return;
    const next = [...placed];
    next[pickingSlot] = { sticker: st, scrape: 0 };
    setPlaced(next);
    setActive(pickingSlot);
    setPickingSlot(null);
  };

  if (skins.loading || !skin) return <div className="page"><PageHeader title="Skin Workshop" /><Loading /></div>;

  return (
    <div className="page">
      <PageHeader
        title="Skin Workshop"
        sample={!live}
        subtitle="Preview sticker crafts before you buy. Up to five stickers; positions are approximate 2D previews, not the in-game 3D placement."
        actions={
          <select value={skin.id} onChange={(e) => setSkinId(e.target.value)} aria-label="Weapon skin">
            {weapons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        }
      />

      <div className="workshop">
        <section className="workshop__stage" style={{ ["--rarity" as string]: skin.rarity.color }}>
          <div className="workshop__art">
            <ItemArt src={skin.image} alt={skin.name} rarity={skin.rarity} size="xl" />
            {positions.slice(0, slotCount).map((pos, i) => {
              const p = placed[i];
              return (
                <button
                  key={i}
                  className={`sticker-slot ${p ? "is-filled" : ""} ${active === i ? "is-active" : ""}`}
                  style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
                  onClick={() => (p ? setActive(i) : setPickingSlot(i))}
                  title={p ? p.sticker.name : `Slot ${i + 1}: add sticker`}
                >
                  {p ? <img src={p.sticker.image} alt="" style={{ opacity: 1 - p.scrape * 0.8 }} /> : <Icon name="plus" size={16} />}
                  <span className="sticker-slot__n">{i + 1}</span>
                </button>
              );
            })}
          </div>
          <div className="workshop__caption">
            <RarityTag rarity={skin.rarity} />
            <h2>{skin.name}</h2>
          </div>
        </section>

        <aside className="workshop__side panel">
          <div className="panel__head"><h2>Sticker slots</h2></div>
          <ol className="slot-list">
            {Array.from({ length: slotCount }, (_, i) => {
              const p = placed[i];
              return (
                <li key={i} className={active === i ? "is-active" : ""} onClick={() => setActive(i)}>
                  <span className="slot-list__n">{i + 1}</span>
                  {p ? (
                    <>
                      <img src={p.sticker.image} alt="" width={40} height={40} />
                      <div className="slot-list__info">
                        <span>{p.sticker.name.replace("Sticker | ", "")}</span>
                        <small>{stickerPrice(p.sticker) !== null ? `${formatMoney(stickerPrice(p.sticker)!)} USD${live ? "" : " · sample"}` : pricing ? "Loading price…" : "No price"}</small>
                        {active === i && (
                          <label className="scrape">
                            Scrape {Math.round(p.scrape * 100)}%
                            <input type="range" min={0} max={1} step={0.05} value={p.scrape} onChange={(e) => {
                              const next = [...placed];
                              next[i] = { ...p, scrape: Number(e.target.value) };
                              setPlaced(next);
                            }} />
                          </label>
                        )}
                      </div>
                      <span className="slot-list__tools">
                        <button className="icon-btn" title="Move left" aria-label="Move left" disabled={i === 0} onClick={(e) => { e.stopPropagation(); setPlaced(moveSlot(placed, i, -1)); setActive(i - 1); }}>‹</button>
                        <button className="icon-btn" title="Move right" aria-label="Move right" disabled={i === slotCount - 1} onClick={(e) => { e.stopPropagation(); setPlaced(moveSlot(placed, i, 1)); setActive(i + 1); }}>›</button>
                        <button className="icon-btn" title="Replace" aria-label="Replace sticker" onClick={(e) => { e.stopPropagation(); setPickingSlot(i); }}><Icon name="refresh" size={14} /></button>
                        <button className="icon-btn" title="Remove" aria-label="Remove sticker" onClick={(e) => { e.stopPropagation(); const next = [...placed]; next[i] = null; setPlaced(next); }}>
                          <Icon name="trash" size={15} />
                        </button>
                      </span>
                    </>
                  ) : (
                    <button className="link-btn" onClick={() => setPickingSlot(i)}><Icon name="plus" size={14} />Add sticker</button>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="crafts">
            <span className="label">Saved crafts</span>
            <div className="craft-save">
              <input placeholder="Craft name" value={craftName} maxLength={60} onChange={(e) => setCraftName(e.target.value)} />
              <button className="btn btn--primary" onClick={saveCraft}>Save</button>
            </div>
            {craftMsg && <span className={craftMsg.ok ? "form-ok" : "form-error"}>{craftMsg.text}</span>}
            <div className="craft-tools">
              {crafts.length >= 2 && <button className="btn btn--ghost" onClick={() => setComparing(true)}>Compare two crafts</button>}
              <button className="btn btn--ghost" onClick={addStickersToWishlist} disabled={!placed.some(Boolean)}><Icon name="wishlist" size={14} />Stickers to wishlist</button>
            </div>
            {wishMsg && <span className="form-ok">{wishMsg}</span>}
            {crafts.length > 0 && (
              <ul className="craft-list">
                {crafts.map((c) => (
                  <li key={c.id}>
                    <button className="link-btn" onClick={() => loadCraft(c)}>{c.name}</button>
                    <small className="muted">{c.slots.length} stickers</small>
                    <button className="icon-btn" aria-label="Delete craft" onClick={() => deleteCraft(c.id)}><Icon name="trash" size={14} /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="workshop__total">
            <span className="label">Sticker cost</span>
            <strong>{formatMoney(total)}</strong>
            <small className="muted">{live ? `CSFloat lowest listing, else Steam lowest listing${unknown ? ` · ${unknown} without a price` : ""}` : "Sample prices, USD, not real market data"}</small>
          </div>
        </aside>
      </div>

      {comparing && (
        <CompareCrafts crafts={crafts} skins={weapons} stickers={stickers.data ?? []} onClose={() => setComparing(false)} />
      )}

      {pickingSlot !== null && (
        <StickerPicker stickers={stickers.data ?? []} onPick={place} onClose={() => setPickingSlot(null)} slot={pickingSlot} />
      )}
    </div>
  );
}

function StickerPicker({ stickers, slot, onPick, onClose }: { stickers: Sticker[]; slot: number; onPick: (s: Sticker) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const PAGE = 120;
  const matches = stickers.filter((s) => s.name.toLowerCase().includes(q.toLowerCase()));
  const list = matches.slice(0, PAGE);
  return (
    <Modal title={`Sticker for slot ${slot + 1}`} onClose={onClose} wide>
      <SearchInput value={q} onChange={setQ} placeholder="Search stickers, teams, events" />
      {matches.length > PAGE && <span className="picker-note">Showing {PAGE} of {matches.length.toLocaleString()} stickers. Search to narrow down.</span>}
      <div className="sticker-grid">
        {list.map((s) => (
          <button key={s.id} className="sticker-tile" onClick={() => onPick(s)} style={{ ["--rarity" as string]: s.rarity.color }}>
            <img src={s.image} alt="" loading="lazy" />
            <span>{s.name.replace("Sticker | ", "")}</span>
            {!isTauri() && <small>{formatMoney(sampleStickerPrice(s))}</small>}
          </button>
        ))}
      </div>
    </Modal>
  );
}

function CompareCrafts({ crafts, skins, stickers, onClose }: { crafts: StickerCraft[]; skins: CatalogSkin[]; stickers: Sticker[]; onClose: () => void }) {
  const [ids, setIds] = useState<[string, string]>([crafts[0].id, crafts[1].id]);
  const [book, setBook] = useState<Map<string, ItemPrices>>(new Map());
  const picked = ids.map((id) => crafts.find((c) => c.id === id)!).filter(Boolean);
  const names = picked.flatMap((c) => c.slots.map((s) => stickers.find((x) => x.id === s.stickerId)?.name).filter((n): n is string => !!n));
  useEffect(() => {
    if (isTauri() && names.length) priceService.cached(names).then(setBook).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names.join("|")]);
  const price = (st: Sticker) => (isTauri() ? (book.get(st.name) ? bestPrice(book.get(st.name)!)?.amount ?? null : null) : sampleStickerPrice(st));
  return (
    <Modal title="Compare crafts" onClose={onClose} wide>
      <div className="craft-compare">
        {picked.map((c, col) => {
          const skin = skins.find((s) => s.id === c.catalogId);
          const sts = c.slots.map((s) => ({ ...s, sticker: stickers.find((x) => x.id === s.stickerId) })).filter((s): s is typeof s & { sticker: Sticker } => !!s.sticker);
          const known = sts.map((s) => price(s.sticker)).filter((p): p is number => p !== null);
          return (
            <div key={col} className="craft-compare__col">
              <select value={ids[col]} onChange={(e) => setIds(col === 0 ? [e.target.value, ids[1]] : [ids[0], e.target.value])}>
                {crafts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              {skin && <ItemArt src={skin.image} alt={skin.name} rarity={skin.rarity} size="md" />}
              <strong>{skin?.name ?? "Unknown skin"}</strong>
              <ol className="slot-list">
                {sts.map((s) => (
                  <li key={s.slot}>
                    <span className="slot-list__n">{s.slot + 1}</span>
                    <img src={s.sticker.image} alt="" width={36} height={36} />
                    <div className="slot-list__info">
                      <span>{s.sticker.name.replace("Sticker | ", "")}</span>
                      <small>{price(s.sticker) !== null ? `${formatMoney(price(s.sticker)!)} USD` : "No price loaded"}{s.scrape ? ` · ${Math.round(s.scrape * 100)}% scraped` : ""}</small>
                    </div>
                  </li>
                ))}
              </ol>
              <span className="label">Sticker cost</span>
              <strong>{formatMoney(known.reduce((a, b) => a + b, 0))} USD{known.length < sts.length ? ` + ${sts.length - known.length} without a price` : ""}</strong>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
