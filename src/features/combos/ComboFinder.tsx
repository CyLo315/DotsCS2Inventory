import { useEffect, useMemo, useState } from "react";
import { catalogService, inventoryService, loadoutService, priceService, wishlistService } from "../../services";
import { useService } from "../../services/useService";
import type { CatalogSkin, InventoryItem, ItemPrices } from "../../services/types";
import { WEARS } from "../../services/types";
import { EMPTY_PRICES, bestPrice, marketName, wearsFor } from "../../services/prices";
import { BackendError } from "../../services/backend";
import { paletteService } from "../../services/palettes";
import { comboService, type Combo } from "../../services/combos";
import { previewLink } from "../../services/inspectGen";
import { openExternal } from "../../services/external";
import { colorFamily, colorName, scoreCandidate, type ColorFamily, type PaletteColor } from "../match/engine";
import { Empty, FloatBar, ItemArt, Loading, PageHeader, PriceTag, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { ComboMatches } from "./ComboMatches";
import { WEAR_SHORT, clampFloat, defaultFloat, finishLabel, floatForWear, patternNote, pickRandom, typeOf, typesIn, wearOf, type Piece } from "./combos";

const FAMILIES: ColorFamily[] = ["red", "orange", "gold", "green", "teal", "blue", "purple", "pink", "black", "grey", "white"];

function Swatches({ palette }: { palette: PaletteColor[] }) {
  if (!palette.length) return null;
  return (
    <span className="swatches">
      {palette.map((c, i) => <span key={i} className="swatch" style={{ background: c.hex, flex: c.share }} title={`${colorName(c)} · ${Math.round(c.share * 100)}%`} />)}
    </span>
  );
}

/** One side of the combo: type, finish, wear/float and pattern seed. */
function PieceEditor({
  label,
  options,
  piece,
  onChange,
  owned,
  palettes,
}: {
  label: "Knife" | "Gloves";
  options: CatalogSkin[];
  piece: Piece;
  onChange: (p: Piece) => void;
  owned: InventoryItem | undefined;
  palettes: Map<string, PaletteColor[]>;
}) {
  const types = useMemo(() => typesIn(options), [options]);
  const [type, setType] = useState(typeOf(piece.skin));
  const [color, setColor] = useState<ColorFamily | "">("");
  const [prices, setPrices] = useState<ItemPrices | null>(null);
  const [priceState, setPriceState] = useState<"idle" | "loading">("idle");
  const [priceError, setPriceError] = useState<string | null>(null);
  const [wished, setWished] = useState(false);

  useEffect(() => setType(typeOf(piece.skin)), [piece.skin]);

  const finishes = useMemo(() => {
    const list = options.filter((s) => typeOf(s) === type);
    return color ? list.filter((s) => palettes.get(s.id)?.some((c) => c.share >= 0.15 && colorFamily(c) === color)) : list;
  }, [options, type, color, palettes]);

  const wear = wearOf(piece.float);
  const wears = wearsFor(piece.skin);
  const hasWear = piece.skin.name.includes(" | ");
  const name = marketName(piece.skin, hasWear ? wear : null);

  // Price for the chosen exterior: stored prices, Skinport's instant list, then Steam (queued in Rust, 6 h reuse).
  useEffect(() => {
    let gone = false;
    setPrices(null);
    setWished(false);
    setPriceError(null);
    setPriceState("loading");
    const t = window.setTimeout(async () => {
      let p: ItemPrices = (await priceService.cached([name]).catch(() => null))?.get(name) ?? { ...EMPTY_PRICES };
      const fast = (await priceService.skinport([name]).catch(() => null))?.get(name);
      if (fast?.skinport) p = { ...p, skinport: fast.skinport };
      if (!gone) setPrices(p);
      if (!p.steam) {
        try {
          const s = await priceService.steam(name);
          p = { ...p, steam: s.steam, steamMedian: s.steamMedian };
        } catch (e) {
          // "not_found" just means nobody lists this exterior on Steam right now.
          const code = e instanceof BackendError ? e.code : "unknown";
          if (code !== "not_found" && !gone) setPriceError((e as Error).message);
        }
      }
      if (!gone) {
        setPrices(p);
        setPriceState("idle");
      }
    }, 700);
    return () => {
      gone = true;
      window.clearTimeout(t);
    };
  }, [name]);

  const pick = (s: CatalogSkin) => onChange({ skin: s, float: clampFloat(piece.float, s), seed: piece.seed });
  const link = piece.skin.defIndex && piece.skin.paintIndex !== undefined && piece.skin.paintIndex !== null
    ? previewLink({ defIndex: piece.skin.defIndex, paintIndex: piece.skin.paintIndex, float: piece.float, seed: piece.seed })
    : null;

  const addWish = async () => {
    await wishlistService.add({
      id: `wish-${piece.skin.id}-${wear}`,
      skin: piece.skin,
      wear: hasWear ? wear : null,
      targetPrice: prices && bestPrice(prices) ? Math.round(bestPrice(prices)!.amount * 90) / 100 : 0,
      currentPrice: prices ? bestPrice(prices) : null,
      alert: true,
      addedAt: new Date().toISOString(),
    });
    setWished(true);
  };

  return (
    <section className="panel combo-piece" style={{ ["--rarity" as string]: piece.skin.rarity.color }}>
      <div className="combo-piece__pickers">
        <label className="field">
          <span className="label">{label} type</span>
          <select value={type} onChange={(e) => {
            const t = e.target.value;
            setType(t);
            const first = options.find((s) => typeOf(s) === t);
            if (first) pick(first);
          }}>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">Finish</span>
          <select value={piece.skin.id} onChange={(e) => { const s = options.find((x) => x.id === e.target.value); if (s) pick(s); }}>
            {!finishes.some((s) => s.id === piece.skin.id) && <option value={piece.skin.id}>{finishLabel(piece.skin)}</option>}
            {finishes.map((s) => <option key={s.id} value={s.id}>{finishLabel(s)}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">Colour</span>
          <select value={color} onChange={(e) => setColor(e.target.value as ColorFamily | "")} title="Uses measured colours; only analysed skins are filtered">
            <option value="">Any</option>
            {FAMILIES.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
      </div>

      <div className="combo-piece__stage">
        <ItemArt src={piece.skin.image} alt={piece.skin.name} rarity={piece.skin.rarity} size="xl" />
        <div className="combo-piece__tags">
          {owned ? <Tag tone="ok">Owned</Tag> : <Tag>Not owned</Tag>}
          {hasWear && <Tag>{wear}</Tag>}
          {piece.skin.phase && <Tag>{piece.skin.phase}</Tag>}
          <Tag>Seed {piece.seed}</Tag>
        </div>
        <h2 className="combo-piece__name">{piece.skin.name.replace(/^★ /, "")}</h2>
        <Swatches palette={palettes.get(piece.skin.id) ?? []} />
      </div>

      {hasWear && (
        <div className="combo-piece__control">
          <div className="combo-piece__row">
            <span className="label">Wear</span>
            <span className="combo-wears">
              {WEARS.map((w) => (
                <button key={w} className={`chip ${w === wear ? "is-on" : ""}`} disabled={!wears.includes(w)} onClick={() => onChange({ ...piece, float: floatForWear(w, piece.skin) })} title={wears.includes(w) ? w : `${piece.skin.name} does not come in ${w}`}>
                  {WEAR_SHORT[w]}
                </button>
              ))}
            </span>
          </div>
          <input type="range" min={piece.skin.minFloat} max={piece.skin.maxFloat} step={0.0001} value={piece.float} onChange={(e) => onChange({ ...piece, float: Number(e.target.value) })} aria-label="Float" />
          <div className="combo-piece__row">
            <FloatBar value={piece.float} min={piece.skin.minFloat} max={piece.skin.maxFloat} />
          </div>
          <label className="combo-piece__row">
            <span className="label">Float</span>
            <input className="mono combo-num" type="number" min={piece.skin.minFloat} max={piece.skin.maxFloat} step={0.0001} value={piece.float}
              onChange={(e) => onChange({ ...piece, float: clampFloat(Number(e.target.value) || 0, piece.skin) })} />
            <small className="muted">range {piece.skin.minFloat.toFixed(2)}–{piece.skin.maxFloat.toFixed(2)}</small>
          </label>
        </div>
      )}

      <div className="combo-piece__control">
        <label className="combo-piece__row">
          <span className="label">Pattern seed</span>
          <input className="mono combo-num" type="number" min={0} max={1000} step={1} value={piece.seed}
            onChange={(e) => onChange({ ...piece, seed: Math.min(1000, Math.max(0, Math.round(Number(e.target.value) || 0))) })} />
          <button className="btn btn--ghost" onClick={() => onChange({ ...piece, seed: Math.floor(Math.random() * 1001) })} title="Random seed"><Icon name="refresh" size={14} />Random</button>
        </label>
        <input type="range" min={0} max={1000} step={1} value={piece.seed} onChange={(e) => onChange({ ...piece, seed: Number(e.target.value) })} aria-label="Pattern seed" />
        <small className="muted">{patternNote(piece.skin)}</small>
      </div>

      <div className="combo-piece__control">
        <span className="label">Price · {hasWear ? wear : "no exterior"}</span>
        {priceState === "loading" && !prices ? (
          <span className="spinner" />
        ) : (
          <span className="combo-prices">
            <PriceTag price={prices?.steam ?? null} missing="No Steam listing right now" />
            {prices?.skinport && <PriceTag price={prices.skinport} />}
            {priceState === "loading" && <span className="spinner" />}
          </span>
        )}
        {priceError && <small className="form-error">Steam: {priceError}</small>}
        {piece.skin.phase && <small className="muted">Markets list every Doppler phase under one name, so these prices are for any phase.</small>}
      </div>

      <div className="detail__actions">
        <button className="btn btn--primary" disabled={!link} onClick={() => link && openExternal(link)} title={link ? "Opens CS2 and previews this exact float and pattern" : "This item has no paint index in the catalogue"}>
          <Icon name="external" />Preview in CS2
        </button>
        <button className="btn btn--ghost" onClick={addWish} disabled={wished}><Icon name={wished ? "check" : "wishlist"} />{wished ? "On wishlist" : "Wishlist"}</button>
      </div>
    </section>
  );
}

export function ComboFinder() {
  const cat = useService(() => catalogService.getSkins(), []);
  const inv = useService(() => inventoryService.getInventory(), []);
  const knives = useMemo(() => (cat.data ?? []).filter((s) => s.category === "Knives"), [cat.data]);
  const gloves = useMemo(() => (cat.data ?? []).filter((s) => s.category === "Gloves"), [cat.data]);
  const items = inv.data ?? [];
  const [knife, setKnife] = useState<Piece | null>(null);
  const [glove, setGlove] = useState<Piece | null>(null);
  const [palettes, setPalettes] = useState<Map<string, PaletteColor[]>>(new Map());
  const [analysing, setAnalysing] = useState(false);
  const [saved, setSaved] = useState<Combo[]>([]);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  // Start from an owned knife and gloves, else a well-known pair.
  useEffect(() => {
    if (knife || !knives.length || !gloves.length || inv.loading) return;
    const own = (c: string) => items.find((i) => i.skin.category === c && (cat.data ?? []).some((s) => s.id === i.skin.id));
    const k = (own("Knives")?.skin ?? knives.find((s) => s.name === "★ Karambit | Doppler") ?? knives[0])!;
    const g = (own("Gloves")?.skin ?? gloves.find((s) => s.name === "★ Sport Gloves | Vice") ?? gloves[0])!;
    setKnife({ skin: k, float: defaultFloat(k), seed: 1 });
    setGlove({ skin: g, float: defaultFloat(g), seed: 1 });
  }, [knives, gloves, items, inv.loading, knife, cat.data]);

  useEffect(() => {
    comboService.list().then(setSaved).catch(() => {});
    const ids = [...knives, ...gloves].map((s) => s.id);
    paletteService.get(ids).then((r) => setPalettes(r.palettes)).catch(() => {});
  }, [knives, gloves]);

  const ownedOf = (s: CatalogSkin) => items.find((i) => i.skin.id === s.id);

  const match = useMemo(() => {
    if (!knife || !glove) return null;
    const kp = palettes.get(knife.skin.id) ?? [];
    const gp = palettes.get(glove.skin.id) ?? [];
    if (!kp.length || !gp.length) return null;
    return scoreCandidate(glove.skin, gp, { knife: { skin: knife.skin, palette: kp }, gloves: null }, "match");
  }, [knife, glove, palettes]);

  const analyseThese = async () => {
    if (!knife || !glove) return;
    setAnalysing(true);
    await paletteService.analyse([knife.skin.id, glove.skin.id], {
      onBatch: (_d, _t, found) => setPalettes((p) => new Map([...p, ...found])),
    }).catch(() => {});
    setAnalysing(false);
  };

  const random = () => {
    const k = pickRandom(knives);
    const g = pickRandom(gloves);
    if (k) setKnife({ skin: k, float: defaultFloat(k), seed: Math.floor(Math.random() * 1001) });
    if (g) setGlove({ skin: g, float: defaultFloat(g), seed: Math.floor(Math.random() * 1001) });
  };

  const save = async () => {
    if (!knife || !glove) return;
    const label = name.trim() || `${finishLabel(knife.skin)} + ${finishLabel(glove.skin)}`.slice(0, 60);
    await comboService.save({ name: label, knifeId: knife.skin.id, knifeFloat: knife.float, knifeSeed: knife.seed, gloveId: glove.skin.id, gloveFloat: glove.float, gloveSeed: glove.seed });
    setSaved(await comboService.list());
    setName("");
    setNotice(`Saved “${label}”.`);
  };

  const load = (c: Combo) => {
    const k = knives.find((s) => s.id === c.knifeId);
    const g = gloves.find((s) => s.id === c.gloveId);
    if (k) setKnife({ skin: k, float: c.knifeFloat, seed: c.knifeSeed });
    if (g) setGlove({ skin: g, float: c.gloveFloat, seed: c.gloveSeed });
    if (!k || !g) setNotice("Part of this combo is no longer in the item catalogue.");
  };

  const useInLoadout = async (side: "t" | "ct") => {
    if (!knife || !glove) return;
    const l = await loadoutService.get();
    const pickFor = (s: CatalogSkin) => {
      const own = ownedOf(s);
      return own ? { kind: "owned" as const, assetId: own.assetId } : { kind: "market" as const, skinId: s.id };
    };
    await loadoutService.setSlot(l.id, `${side}-knife`, pickFor(knife.skin));
    const next = await loadoutService.setSlot(l.id, `${side}-gloves`, pickFor(glove.skin));
    setNotice(`Knife and gloves set for ${side === "t" ? "Terrorist" : "Counter-Terrorist"} in “${next.name}”${ownedOf(knife.skin) && ownedOf(glove.skin) ? "" : " (not owned items are marked Not owned)"}.`);
  };

  if (cat.loading || inv.loading) return <div className="page"><PageHeader title="Combo Finder" /><Loading /></div>;
  if (!knives.length || !gloves.length) return <div className="page"><PageHeader title="Combo Finder" /><Empty title="The item catalogue is not loaded yet" hint="It downloads on first start; check Settings → Item catalogue." /></div>;
  if (!knife || !glove) return <div className="page"><PageHeader title="Combo Finder" /><Loading /></div>;

  return (
    <div className="page">
      <PageHeader
        title="Combo Finder"
        subtitle={`Try any knife with any gloves: ${typesIn(knives).length} knife types and ${typesIn(gloves).length} glove types, with the wear and pattern you choose.`}
        actions={<button className="btn" onClick={random}><Icon name="refresh" size={15} />Random combo</button>}
      />
      {notice && <div className="notice"><Icon name="info" size={16} /><div><span>{notice}</span></div><button className="icon-btn" onClick={() => setNotice(null)} aria-label="Dismiss"><Icon name="close" size={14} /></button></div>}

      <div className="combo-grid">
        <PieceEditor label="Knife" options={knives} piece={knife} onChange={setKnife} owned={ownedOf(knife.skin)} palettes={palettes} />
        <PieceEditor label="Gloves" options={gloves} piece={glove} onChange={setGlove} owned={ownedOf(glove.skin)} palettes={palettes} />
      </div>

      <section className="panel combo-summary">
        <div className="combo-summary__match">
          <span className="label">How they match</span>
          {match ? (
            <>
              <strong className="combo-score">{match.score}<small>/100</small></strong>
              <small className="muted">{match.explanation}</small>
            </>
          ) : paletteService.available() ? (
            <button className="btn" onClick={analyseThese} disabled={analysing}>{analysing ? <span className="spinner" /> : <Icon name="trend" size={15} />}Measure colours</button>
          ) : (
            <small className="muted">Colour matching runs in the desktop app.</small>
          )}
        </div>
        <div className="combo-summary__actions">
          <span className="label">Use in Loadout Studio</span>
          <span className="detail__actions">
            <button className="btn" onClick={() => useInLoadout("t")}>Terrorist</button>
            <button className="btn" onClick={() => useInLoadout("ct")}>Counter-Terrorist</button>
          </span>
        </div>
        <div className="combo-summary__save">
          <span className="label">Save this combo</span>
          <span className="detail__actions">
            <input value={name} maxLength={60} placeholder={`${finishLabel(knife.skin)} + ${finishLabel(glove.skin)}`} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn--primary" onClick={save}><Icon name="check" size={15} />Save</button>
          </span>
        </div>
        <small className="muted combo-summary__note">
          Images are the official 2D artwork with a standard pattern; float and seed do not change them. Preview in CS2 opens the game with your exact float and seed.
        </small>
      </section>

      <ComboMatches
        knife={knife.skin}
        glove={glove.skin}
        skins={cat.data ?? []}
        items={items}
        palettes={palettes}
        onPalettes={(found) => setPalettes((p) => new Map([...p, ...found]))}
      />

      <section className="panel">
        <div className="panel__head"><h2>Saved combos</h2><span className="muted">{saved.length}</span></div>
        {saved.length === 0 ? (
          <p className="muted">Nothing saved yet. Save a combo to come back to it.</p>
        ) : (
          <ul className="combo-saved">
            {saved.map((c) => {
              const k = knives.find((s) => s.id === c.knifeId);
              const g = gloves.find((s) => s.id === c.gloveId);
              return (
                <li key={c.id} className="combo-saved__item">
                  <span className="combo-saved__art">
                    {k && <ItemArt src={k.image} alt={k.name} rarity={k.rarity} size="sm" />}
                    {g && <ItemArt src={g.image} alt={g.name} rarity={g.rarity} size="sm" />}
                  </span>
                  <span className="combo-saved__text">
                    <strong>{c.name}</strong>
                    <small className="muted">
                      {k ? `${typeOf(k)} ${WEAR_SHORT[wearOf(c.knifeFloat)]} ${c.knifeFloat.toFixed(4)} #${c.knifeSeed}` : "knife missing"} · {g ? `${typeOf(g)} ${WEAR_SHORT[wearOf(c.gloveFloat)]} ${c.gloveFloat.toFixed(4)} #${c.gloveSeed}` : "gloves missing"}
                    </small>
                  </span>
                  <button className="btn" onClick={() => load(c)}>Open</button>
                  <button className="icon-btn" aria-label="Delete combo" onClick={async () => { await comboService.remove(c.id); setSaved(await comboService.list()); }}><Icon name="trash" size={16} /></button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
