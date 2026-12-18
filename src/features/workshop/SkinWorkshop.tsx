import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { catalogService } from "../../services";
import { useService } from "../../services/useService";
import type { CatalogSkin, Sticker } from "../../services/types";
import { formatMoney } from "../../services/format";
import { sampleStickerPrice } from "../../mocks/sampleData";
import { ItemArt, Loading, Modal, PageHeader, RarityTag, SearchInput } from "../../components/ui";
import { Icon } from "../../components/Icon";

// Approximate sticker positions along a side-on rifle image (percent of the art box).
const SLOT_POS = [
  { left: 22, top: 50 },
  { left: 36, top: 46 },
  { left: 50, top: 44 },
  { left: 64, top: 46 },
  { left: 76, top: 52 },
];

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
    setPlaced((prev) => (prev.some(Boolean) ? prev : [{ sticker: s[0], scrape: 0 }, null, { sticker: s[3], scrape: 0 }, null, null]));
  }, [stickers.data]);

  const total = placed.reduce((s, p) => s + (p ? sampleStickerPrice(p.sticker) : 0), 0);
  const slotCount = skin?.category === "Pistols" ? 4 : 5;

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
        subtitle="Preview sticker crafts before you buy. Positions are approximate in this prototype."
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
            {SLOT_POS.slice(0, slotCount).map((pos, i) => {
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
                        <small>{formatMoney(sampleStickerPrice(p.sticker))} · sample</small>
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
                      <button className="icon-btn" aria-label="Remove sticker" onClick={(e) => { e.stopPropagation(); const next = [...placed]; next[i] = null; setPlaced(next); }}>
                        <Icon name="trash" size={15} />
                      </button>
                    </>
                  ) : (
                    <button className="link-btn" onClick={() => setPickingSlot(i)}><Icon name="plus" size={14} />Add sticker</button>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="workshop__total">
            <span className="label">Sticker cost</span>
            <strong>{formatMoney(total)}</strong>
            <small className="muted">Sample prices, USD, not real market data</small>
          </div>
        </aside>
      </div>

      {pickingSlot !== null && (
        <StickerPicker stickers={stickers.data ?? []} onPick={place} onClose={() => setPickingSlot(null)} slot={pickingSlot} />
      )}
    </div>
  );
}

function StickerPicker({ stickers, slot, onPick, onClose }: { stickers: Sticker[]; slot: number; onPick: (s: Sticker) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const list = stickers.filter((s) => s.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title={`Sticker for slot ${slot + 1}`} onClose={onClose} wide>
      <SearchInput value={q} onChange={setQ} placeholder="Search stickers, teams, events" />
      <div className="sticker-grid">
        {list.map((s) => (
          <button key={s.id} className="sticker-tile" onClick={() => onPick(s)} style={{ ["--rarity" as string]: s.rarity.color }}>
            <img src={s.image} alt="" loading="lazy" />
            <span>{s.name.replace("Sticker | ", "")}</span>
            <small>{formatMoney(sampleStickerPrice(s))}</small>
          </button>
        ))}
      </div>
    </Modal>
  );
}
