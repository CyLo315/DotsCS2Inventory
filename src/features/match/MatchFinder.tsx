import { useEffect, useMemo, useRef, useState } from "react";
import { catalogService, inventoryService, loadoutService, priceService } from "../../services";
import { paletteService } from "../../services/palettes";
import { useService } from "../../services/useService";
import type { CatalogSkin, InventoryItem, ItemPrices, LoadoutState } from "../../services/types";
import { bestPrice, ideaWear, marketName } from "../../services/prices";
import { formatMoney, splitName } from "../../services/format";
import { Empty, ItemArt, Loading, PageHeader, PriceTag, SearchInput, Segmented, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { SLOTS, type Side } from "../loadout/slots";
import { WEIGHTS, colorName, finishOf, rank, themesOf, type Base, type ColorFamily, type Mode, type PaletteColor, type Ranked, type Theme } from "./engine";

const TARGETS: { group: string; weapons: { id: string; label: string }[] }[] = [
  { group: "Rifles", weapons: [{ id: "weapon_ak47", label: "AK-47" }, { id: "weapon_m4a1_silencer", label: "M4A1-S" }, { id: "weapon_m4a1", label: "M4A4" }, { id: "weapon_awp", label: "AWP" }, { id: "weapon_galilar", label: "Galil AR" }, { id: "weapon_famas", label: "FAMAS" }] },
  { group: "Pistols", weapons: [{ id: "weapon_glock", label: "Glock-18" }, { id: "weapon_usp_silencer", label: "USP-S" }, { id: "weapon_deagle", label: "Desert Eagle" }, { id: "weapon_p250", label: "P250" }] },
  { group: "SMGs", weapons: [{ id: "weapon_mac10", label: "MAC-10" }, { id: "weapon_mp9", label: "MP9" }, { id: "weapon_ump45", label: "UMP-45" }] },
  { group: "Others", weapons: [{ id: "weapon_ssg08", label: "SSG 08" }, { id: "weapon_aug", label: "AUG" }, { id: "weapon_sg556", label: "SG 553" }] },
];
const TARGET_IDS = new Set(TARGETS.flatMap((g) => g.weapons.map((w) => w.id)));
const COLORS: ColorFamily[] = ["red", "orange", "gold", "green", "teal", "blue", "purple", "pink", "black", "grey", "white"];
const THEMES: Theme[] = ["luxury", "neon", "futuristic", "clean", "nature", "military", "anime"];
const SWATCH: Record<ColorFamily, string> = { red: "#d33", orange: "#e8862e", gold: "#d9b234", green: "#3c9a4b", teal: "#2aa6a6", blue: "#3967d6", purple: "#8b4fd6", pink: "#e46aa8", black: "#111", grey: "#888", white: "#eee" };

function Swatches({ palette }: { palette: PaletteColor[] }) {
  return (
    <span className="swatches">
      {palette.map((c, i) => (
        <span key={i} style={{ background: c.hex, flex: c.share }} title={`${colorName(c)} · ${Math.round(c.share * 100)}%`} />
      ))}
    </span>
  );
}

function BasePicker({ label, options, owned, value, onChange }: { label: string; options: CatalogSkin[]; owned: InventoryItem[]; value: CatalogSkin | null; onChange: (s: CatalogSkin) => void }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter((s) => s.name.toLowerCase().includes(t)).slice(0, 12) : [];
  }, [q, options]);
  return (
    <div className="base-picker">
      <span className="label">{label}</span>
      <div className="mx-pick__search">
        <SearchInput value={q} onChange={setQ} placeholder={`Search ${label.toLowerCase()}`} />
        {list.length > 0 && (
          <ul className="mx-suggest">
            {list.map((s) => (
              <li key={s.id}><button onClick={() => { onChange(s); setQ(""); }}><span className="dot" style={{ background: s.rarity.color }} />{s.name}</button></li>
            ))}
          </ul>
        )}
      </div>
      {owned.length > 0 && (
        <div className="chips chips--wrap">
          {owned.map((i) => i.skin.id.startsWith("steam-") ? null : (
            <button key={i.assetId} className={`chip ${value?.id === i.skin.id ? "is-on" : ""}`} onClick={() => onChange(i.skin)}>
              <Tag tone="ok">Owned</Tag>{splitName(i.skin.name).finish || i.skin.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function MatchFinder() {
  const cat = useService(() => catalogService.getSkins(), []);
  const inv = useService(() => inventoryService.getInventory(), []);
  const skins = useMemo(() => cat.data ?? [], [cat.data]);
  const items = useMemo(() => inv.data ?? [], [inv.data]);
  const knives = useMemo(() => skins.filter((s) => s.category === "Knives"), [skins]);
  const gloves = useMemo(() => skins.filter((s) => s.category === "Gloves"), [skins]);
  const candidates = useMemo(() => skins.filter((s) => TARGET_IDS.has(s.weaponId)), [skins]);

  const [knife, setKnife] = useState<CatalogSkin | null>(null);
  const [glove, setGlove] = useState<CatalogSkin | null>(null);
  const [mode, setMode] = useState<Mode>("match");
  const [colors, setColors] = useState<ColorFamily[]>([]);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [perWeapon, setPerWeapon] = useState("");
  const [total, setTotal] = useState("");
  const [palettes, setPalettes] = useState<Map<string, PaletteColor[]>>(new Map());
  const [progress, setProgress] = useState<string | null>(null);
  const [book, setBook] = useState<Map<string, ItemPrices>>(new Map());
  const [loadout, setLoadout] = useState<LoadoutState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = useRef<{ cancelled: boolean } | null>(null);

  // Defaults: knife and gloves from the current loadout, else owned ones, else a well-known pair.
  useEffect(() => {
    if (!skins.length || knife) return;
    loadoutService.get().then((l) => {
      setLoadout(l);
      const fromPick = (slotId: string) => {
        const p = l.picks[slotId];
        if (!p) return null;
        if (p.kind === "market") return skins.find((s) => s.id === p.skinId) ?? null;
        return items.find((i) => i.assetId === p.assetId)?.skin ?? null;
      };
      setKnife(fromPick("t-knife") ?? items.find((i) => i.skin.category === "Knives" && !i.skin.id.startsWith("steam-"))?.skin ?? knives.find((s) => s.name === "★ Karambit | Doppler") ?? knives[0] ?? null);
      setGlove(fromPick("t-gloves") ?? items.find((i) => i.skin.category === "Gloves" && !i.skin.id.startsWith("steam-"))?.skin ?? gloves.find((s) => s.name === "★ Sport Gloves | Vice") ?? gloves[0] ?? null);
    }).catch(() => {});
  }, [skins, items, knife, knives, gloves]);

  // Cached palettes for the base and every candidate.
  useEffect(() => {
    if (!candidates.length) return;
    const ids = [...candidates.map((c) => c.id), ...(knife ? [knife.id] : []), ...(glove ? [glove.id] : [])];
    paletteService.get(ids).then((r) => setPalettes((p) => new Map([...p, ...r.palettes]))).catch(() => {});
  }, [candidates, knife, glove]);

  const analysedCount = candidates.filter((c) => palettes.has(c.id)).length;

  const analyse = async () => {
    const ids = [...(knife ? [knife.id] : []), ...(glove ? [glove.id] : []), ...candidates.map((c) => c.id)];
    const signal = { cancelled: false };
    run.current = signal;
    setProgress("Analysing colours…");
    const r = await paletteService.analyse(ids, {
      signal,
      onBatch: (done, t, found) => {
        setPalettes((p) => new Map([...p, ...found]));
        setProgress(`Analysing skin colours ${done} / ${t}`);
      },
    });
    setNotice(r.failed.length ? `${r.failed.length} images could not be analysed (${r.failed[0][1]}).` : null);
    setProgress(null);
    run.current = null;
  };

  useEffect(() => () => {
    if (run.current) run.current.cancelled = true;
  }, []);

  const base: Base = {
    knife: knife ? { skin: knife, palette: palettes.get(knife.id) ?? [] } : null,
    gloves: glove ? { skin: glove, palette: palettes.get(glove.id) ?? [] } : null,
  };
  const baseReady = !!(base.knife?.palette.length || base.gloves?.palette.length);

  const limit = perWeapon.trim() ? Number(perWeapon) : null;
  const ranked = useMemo(() => {
    if (!baseReady) return new Map<string, Ranked[]>();
    const out = new Map<string, Ranked[]>();
    for (const g of TARGETS) {
      for (const w of g.weapons) {
        const list = candidates.filter((c) => c.weaponId === w.id).map((skin) => ({ skin, palette: palettes.get(skin.id) ?? [] }));
        out.set(w.id, rank(list, base, mode, { colors, themes }));
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseReady, candidates, palettes, mode, colors, themes, knife, glove]);

  const priceOf = (s: CatalogSkin) => {
    const p = book.get(marketName(s, ideaWear(s)));
    return p ? bestPrice(p) : null;
  };
  const withinBudget = (r: Ranked) => {
    const p = priceOf(r.skin);
    return limit === null || !p || p.amount <= limit;
  };
  const top = (weaponId: string) => (ranked.get(weaponId) ?? []).filter(withinBudget).slice(0, 3);

  // Stored prices for the shown picks (no network).
  const shownNames = TARGETS.flatMap((g) => g.weapons.flatMap((w) => (ranked.get(w.id) ?? []).slice(0, 6).map((r) => marketName(r.skin, ideaWear(r.skin)))));
  useEffect(() => {
    if (shownNames.length) priceService.cached(shownNames).then((m) => setBook((b) => new Map([...b, ...m]))).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownNames.join("|")]);

  const loadPrices = async (weaponId: string) => {
    const names = top(weaponId).map((r) => marketName(r.skin, ideaWear(r.skin)));
    setNotice(`Loading prices for ${names.length} skins…`);
    const r = await priceService.refreshMany(names);
    setBook(new Map([...book, ...(await priceService.cached(names))]));
    setNotice(r.errors.length ? r.errors.map((e) => `${e.source}: ${e.message}`).join(" ") : null);
  };

  const ownedItem = (s: CatalogSkin) => items.find((i) => i.skin.id === s.id);
  const addToLoadout = async (s: CatalogSkin, side: Side) => {
    const slot = SLOTS[side].find((x) => x.weapons?.includes(s.weaponId));
    if (!slot) return;
    const l = loadout ?? (await loadoutService.get());
    const own = ownedItem(s);
    const next = await loadoutService.setSlot(l.id, slot.id, own ? { kind: "owned", assetId: own.assetId } : { kind: "market", skinId: s.id });
    setLoadout(next);
    setNotice(`${s.name} added to "${next.name}" (${side} · ${slot.label})${own ? "" : " as Not owned"}.`);
  };

  const totalTop = TARGETS.flatMap((g) => g.weapons).map((w) => top(w.id)[0]).filter((r): r is Ranked => !!r && !ownedItem(r.skin));
  const totalKnown = totalTop.reduce((s, r) => s + (priceOf(r.skin)?.amount ?? 0), 0);
  const totalUnknown = totalTop.filter((r) => !priceOf(r.skin)).length;
  const totalLimit = total.trim() ? Number(total) : null;

  if (cat.loading || inv.loading) return <div className="page"><PageHeader title="Match Finder" /><Loading /></div>;
  if (!paletteService.available()) return <div className="page"><PageHeader title="Match Finder" /><Empty title="Colour matching runs in the desktop app" hint="It analyses skin images on this PC." /></div>;

  return (
    <div className="page">
      <PageHeader
        title="Match Finder"
        subtitle="Skins that go with your knife and gloves, scored from measured colours and fixed rules."
        actions={
          <Segmented value={mode} onChange={setMode} options={[{ value: "match", label: "Match" }, { value: "contrast", label: "Contrast" }]} />
        }
      />

      <section className="match-base">
        <div className="match-base__item">
          <BasePicker label="Knife" options={knives} owned={items.filter((i) => i.skin.category === "Knives")} value={knife} onChange={setKnife} />
          {knife && (
            <div className="match-base__card" style={{ ["--rarity" as string]: knife.rarity.color }}>
              <ItemArt src={knife.image} alt={knife.name} rarity={knife.rarity} size="sm" />
              <div><strong>{knife.name}</strong><Swatches palette={base.knife?.palette ?? []} /><small className="muted">{finishOf(knife)} finish · {themesOf(knife).join(", ") || "no theme"}</small></div>
            </div>
          )}
        </div>
        <div className="match-base__item">
          <BasePicker label="Gloves" options={gloves} owned={items.filter((i) => i.skin.category === "Gloves")} value={glove} onChange={setGlove} />
          {glove && (
            <div className="match-base__card" style={{ ["--rarity" as string]: glove.rarity.color }}>
              <ItemArt src={glove.image} alt={glove.name} rarity={glove.rarity} size="sm" />
              <div><strong>{glove.name}</strong><Swatches palette={base.gloves?.palette ?? []} /><small className="muted">{finishOf(glove)} finish · {themesOf(glove).join(", ") || "no theme"}</small></div>
            </div>
          )}
        </div>
      </section>

      <section className="match-controls panel">
        <div className="filters__group">
          <span className="label">Colours (any of)</span>
          <div className="chips chips--wrap">
            {COLORS.map((c) => (
              <button key={c} className={`chip ${colors.includes(c) ? "is-on" : ""}`} onClick={() => setColors(colors.includes(c) ? colors.filter((x) => x !== c) : [...colors, c])}>
                <span className="dot" style={{ background: SWATCH[c] }} />{c}
              </button>
            ))}
          </div>
        </div>
        <div className="filters__group">
          <span className="label">Themes (any of)</span>
          <div className="chips chips--wrap">
            {THEMES.map((t) => (
              <button key={t} className={`chip ${themes.includes(t) ? "is-on" : ""}`} onClick={() => setThemes(themes.includes(t) ? themes.filter((x) => x !== t) : [...themes, t])}>{t}</button>
            ))}
          </div>
        </div>
        <div className="match-controls__row">
          <label className="fee-field"><span className="label">Max per weapon (USD)</span><input type="number" min={0} placeholder="No limit" value={perWeapon} onChange={(e) => setPerWeapon(e.target.value)} /></label>
          <label className="fee-field"><span className="label">Total budget (USD)</span><input type="number" min={0} placeholder="No limit" value={total} onChange={(e) => setTotal(e.target.value)} /></label>
          <div className="match-controls__analyse">
            <span className="muted">{analysedCount} of {candidates.length} skins analysed</span>
            {progress ? (
              <button className="btn" onClick={() => run.current && (run.current.cancelled = true)}><span className="spinner" />{progress} · Stop</button>
            ) : (
              <button className="btn btn--primary" onClick={analyse} disabled={analysedCount === candidates.length && baseReady}>
                <Icon name="refresh" size={15} />{analysedCount ? "Analyse remaining" : "Analyse colours"}
              </button>
            )}
          </div>
        </div>
        <small className="muted">
          Score = colour harmony {WEIGHTS.harmony * 100}% + shared colours {WEIGHTS.shared * 100}% + finish fit {WEIGHTS.finish * 100}% + theme {WEIGHTS.theme * 100}%. Colours come from the official images (first run downloads about 30 KB per skin and is cached).
        </small>
        {totalTop.length > 0 && (
          <small className={totalLimit !== null && totalKnown > totalLimit ? "form-error" : "muted"}>
            Best pick per weapon you don't own: {formatMoney(totalKnown)} USD{totalUnknown ? ` + ${totalUnknown} without a price yet` : ""}
            {totalLimit !== null ? ` · budget ${formatMoney(totalLimit)} USD` : ""}
          </small>
        )}
      </section>
      {notice && <p className="muted">{notice}</p>}

      {!baseReady ? (
        <Empty title="Analyse colours to get recommendations" hint="The knife and gloves are analysed first, then the candidate skins." />
      ) : (
        TARGETS.map((g) => (
          <section key={g.group} className="match-group">
            <h3>{g.group}</h3>
            {g.weapons.map((w) => {
              const list = top(w.id);
              return (
                <div key={w.id} className="match-row">
                  <div className="match-row__head">
                    <strong>{w.label}</strong>
                    <button className="link-btn" onClick={() => loadPrices(w.id)} disabled={!list.length}>Load prices</button>
                  </div>
                  {list.length === 0 ? (
                    <p className="muted">{(ranked.get(w.id) ?? []).length ? "Nothing within the per-weapon budget." : "Not analysed yet, or no skin passes the filters."}</p>
                  ) : (
                    <div className="match-cards">
                      {list.map((r) => {
                        const owned = ownedItem(r.skin);
                        const sides = (["T", "CT"] as Side[]).filter((s) => SLOTS[s].some((x) => x.weapons?.includes(r.skin.weaponId)));
                        return (
                          <div key={r.skin.id} className="match-card" style={{ ["--rarity" as string]: r.skin.rarity.color }}>
                            <div className="match-card__top">
                              <ItemArt src={r.skin.image} alt={r.skin.name} rarity={r.skin.rarity} size="sm" />
                              <div className="match-card__score"><strong>{r.result.score}</strong><small>/ 100</small></div>
                            </div>
                            <strong className="match-card__name">{splitName(r.skin.name).finish}</strong>
                            <Swatches palette={r.palette} />
                            <p className="match-card__why">{r.result.explanation}</p>
                            <ul className="match-card__parts">
                              {r.result.details.map((d) => (
                                <li key={d.part} title={d.text}>
                                  <span>{d.part}</span>
                                  <span className="match-bar"><span style={{ width: `${(d.points / d.max) * 100}%` }} /></span>
                                  <small>{d.points}/{d.max}</small>
                                </li>
                              ))}
                            </ul>
                            <div className="match-card__foot">
                              {owned ? <Tag tone="ok">Owned</Tag> : <Tag tone="accent">Not owned</Tag>}
                              <PriceTag price={priceOf(r.skin)} compact missing="price not loaded" />
                            </div>
                            <div className="match-card__actions">
                              {sides.map((s) => (
                                <button key={s} className="btn btn--ghost" onClick={() => addToLoadout(r.skin, s)}><Icon name="plus" size={13} />{s}</button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ))
      )}
    </div>
  );
}
