// "Guns that go with this combo": the best weapon skins for the chosen knife + gloves, scored by the colour engine.
import { useEffect, useMemo, useRef, useState } from "react";
import { loadoutService, priceService, wishlistService } from "../../services";
import { paletteService } from "../../services/palettes";
import type { CatalogSkin, InventoryItem, ItemPrices } from "../../services/types";
import { bestPrice, ideaWear, marketName } from "../../services/prices";
import { formatMoney, splitName } from "../../services/format";
import { Empty, ItemArt, PriceTag, Segmented, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { SLOTS, type Side } from "../loadout/slots";
import { WEIGHTS, colorName, rank, type Base, type ColorFamily, type Mode, type PaletteColor, type Ranked } from "../match/engine";

export const TARGETS: { group: string; weapons: { id: string; label: string }[] }[] = [
  { group: "Rifles", weapons: [{ id: "weapon_ak47", label: "AK-47" }, { id: "weapon_m4a1_silencer", label: "M4A1-S" }, { id: "weapon_m4a1", label: "M4A4" }, { id: "weapon_awp", label: "AWP" }, { id: "weapon_galilar", label: "Galil AR" }, { id: "weapon_famas", label: "FAMAS" }] },
  { group: "Pistols", weapons: [{ id: "weapon_glock", label: "Glock-18" }, { id: "weapon_usp_silencer", label: "USP-S" }, { id: "weapon_deagle", label: "Desert Eagle" }, { id: "weapon_p250", label: "P250" }] },
  { group: "SMGs", weapons: [{ id: "weapon_mac10", label: "MAC-10" }, { id: "weapon_mp9", label: "MP9" }, { id: "weapon_ump45", label: "UMP-45" }] },
  { group: "Others", weapons: [{ id: "weapon_ssg08", label: "SSG 08" }, { id: "weapon_aug", label: "AUG" }, { id: "weapon_sg556", label: "SG 553" }] },
];
const TARGET_IDS = new Set(TARGETS.flatMap((g) => g.weapons.map((w) => w.id)));
const COLORS: ColorFamily[] = ["red", "orange", "gold", "green", "teal", "blue", "purple", "pink", "black", "grey", "white"];
const SWATCH: Record<ColorFamily, string> = { red: "#d33", orange: "#e8862e", gold: "#d9b234", green: "#3c9a4b", teal: "#2aa6a6", blue: "#3967d6", purple: "#8b4fd6", pink: "#e46aa8", black: "#111", grey: "#888", white: "#eee" };

function Swatches({ palette }: { palette: PaletteColor[] }) {
  return (
    <span className="swatches">
      {palette.map((c, i) => <span key={i} className="swatch" style={{ background: c.hex, flex: c.share }} title={`${colorName(c)} · ${Math.round(c.share * 100)}%`} />)}
    </span>
  );
}

export function ComboMatches({
  knife,
  glove,
  skins,
  items,
  palettes,
  onPalettes,
}: {
  knife: CatalogSkin;
  glove: CatalogSkin;
  skins: CatalogSkin[];
  items: InventoryItem[];
  palettes: Map<string, PaletteColor[]>;
  onPalettes: (found: Map<string, PaletteColor[]>) => void;
}) {
  const candidates = useMemo(() => skins.filter((s) => TARGET_IDS.has(s.weaponId)), [skins]);
  const [mode, setMode] = useState<Mode>("match");
  const [colors, setColors] = useState<ColorFamily[]>([]);
  const [perWeapon, setPerWeapon] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [book, setBook] = useState<Map<string, ItemPrices>>(new Map());
  const [notice, setNotice] = useState<string | null>(null);
  const [wished, setWished] = useState<Set<string>>(new Set());
  const run = useRef<{ cancelled: boolean } | null>(null);

  useEffect(() => () => {
    if (run.current) run.current.cancelled = true;
  }, []);

  // Colours measured earlier (cached in SQLite) for every gun skin, so picks show without measuring again.
  useEffect(() => {
    if (!candidates.length) return;
    paletteService.get(candidates.map((c) => c.id)).then((r) => onPalettes(r.palettes)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates]);

  const analysedCount = candidates.filter((c) => palettes.has(c.id)).length;
  const base: Base = {
    knife: { skin: knife, palette: palettes.get(knife.id) ?? [] },
    gloves: { skin: glove, palette: palettes.get(glove.id) ?? [] },
  };
  const baseReady = !!(base.knife?.palette.length || base.gloves?.palette.length);

  const analyse = async () => {
    const signal = { cancelled: false };
    run.current = signal;
    setProgress("Measuring colours…");
    const r = await paletteService.analyse([knife.id, glove.id, ...candidates.map((c) => c.id)], {
      signal,
      onBatch: (done, total, found) => {
        onPalettes(found);
        setProgress(`Measuring skin colours ${done} / ${total}`);
      },
    });
    setNotice(r.failed.length ? `${r.failed.length} images could not be measured (${r.failed[0][1]}).` : null);
    setProgress(null);
    run.current = null;
  };

  const ranked = useMemo(() => {
    const out = new Map<string, Ranked[]>();
    if (!baseReady) return out;
    for (const g of TARGETS) {
      for (const w of g.weapons) {
        const list = candidates.filter((c) => c.weaponId === w.id).map((skin) => ({ skin, palette: palettes.get(skin.id) ?? [] }));
        out.set(w.id, rank(list, base, mode, { colors, themes: [] }));
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseReady, candidates, palettes, mode, colors, knife.id, glove.id]);

  const priceOf = (s: CatalogSkin) => {
    const p = book.get(marketName(s, ideaWear(s)));
    return p ? bestPrice(p) : null;
  };
  const limit = perWeapon.trim() ? Number(perWeapon) : null;
  const top = (weaponId: string) => (ranked.get(weaponId) ?? []).filter((r) => {
    const p = priceOf(r.skin);
    return limit === null || !p || p.amount <= limit;
  }).slice(0, 3);

  // Real prices for the shown picks: stored ones, then Skinport's list (one request for all of them).
  const shownNames = TARGETS.flatMap((g) => g.weapons.flatMap((w) => (ranked.get(w.id) ?? []).slice(0, 6).map((r) => marketName(r.skin, ideaWear(r.skin)))));
  const shownKey = shownNames.join("|");
  useEffect(() => {
    if (!shownNames.length) return;
    let gone = false;
    (async () => {
      const cached = await priceService.cached(shownNames).catch(() => new Map<string, ItemPrices>());
      if (!gone) setBook((b) => new Map([...b, ...cached]));
      const fast = await priceService.skinport(shownNames).catch(() => new Map<string, ItemPrices>());
      if (!gone) setBook((b) => {
        const next = new Map(b);
        for (const [n, p] of fast) next.set(n, { ...(next.get(n) ?? p), skinport: p.skinport });
        return next;
      });
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey]);

  const loadSteamPrices = async (weaponId: string) => {
    const names = top(weaponId).map((r) => marketName(r.skin, ideaWear(r.skin)));
    setNotice(`Asking Steam for ${names.length} prices (one every 3 seconds)…`);
    const r = await priceService.refreshMany(names);
    setBook(new Map([...book, ...(await priceService.cached(names))]));
    setNotice(r.errors.filter((e) => e.source !== "Skinport").map((e) => `${e.source}: ${e.message}`).join(" ") || null);
  };

  const ownedItem = (s: CatalogSkin) => items.find((i) => i.skin.id === s.id);
  const addToLoadout = async (s: CatalogSkin, side: Side) => {
    const slot = SLOTS[side].find((x) => x.weapons?.includes(s.weaponId));
    if (!slot) return;
    const l = await loadoutService.get();
    const own = ownedItem(s);
    const next = await loadoutService.setSlot(l.id, slot.id, own ? { kind: "owned", assetId: own.assetId } : { kind: "market", skinId: s.id });
    setNotice(`${s.name} added to “${next.name}” (${side} · ${slot.label})${own ? "" : " as Not owned"}.`);
  };
  const addToWishlist = async (s: CatalogSkin) => {
    const wear = ideaWear(s);
    const p = priceOf(s);
    await wishlistService.add({
      id: `wish-${s.id}-${wear ?? "none"}`,
      skin: s,
      wear,
      targetPrice: p ? Math.round(p.amount * 90) / 100 : 0,
      currentPrice: p,
      alert: true,
      addedAt: new Date().toISOString(),
    });
    setWished((w) => new Set(w).add(s.id));
  };

  const bestUnowned = TARGETS.flatMap((g) => g.weapons).map((w) => top(w.id)[0]).filter((r): r is Ranked => !!r && !ownedItem(r.skin));
  const bestTotal = bestUnowned.reduce((sum, r) => sum + (priceOf(r.skin)?.amount ?? 0), 0);
  const unpriced = bestUnowned.filter((r) => !priceOf(r.skin)).length;

  return (
    <section className="panel combo-matches">
      <div className="panel__head">
        <h2>Guns that go with this combo</h2>
        <Segmented value={mode} onChange={setMode} options={[{ value: "match", label: "Match" }, { value: "contrast", label: "Contrast" }]} />
      </div>
      <p className="muted">
        The best skins for each main gun next to your {splitName(knife.name).weapon.replace(/^★ /, "")} and {splitName(glove.name).weapon.replace(/^★ /, "")}.
        {mode === "match" ? " Match finds colours that sit with the combo." : " Contrast finds colours that stand out against it."}
      </p>

      <div className="match-controls">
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
        <div className="match-controls__row">
          <label className="fee-field"><span className="label">Max per gun (USD)</span><input type="number" min={0} placeholder="No limit" value={perWeapon} onChange={(e) => setPerWeapon(e.target.value)} /></label>
          <div className="match-controls__analyse">
            <span className="muted">{analysedCount} of {candidates.length} gun skins measured</span>
            {!paletteService.available() ? (
              <small className="muted">Colour matching runs in the desktop app.</small>
            ) : progress ? (
              <button className="btn" onClick={() => run.current && (run.current.cancelled = true)}><span className="spinner" />{progress} · Stop</button>
            ) : (
              <button className="btn btn--primary" onClick={analyse} disabled={analysedCount === candidates.length && baseReady}>
                <Icon name="refresh" size={15} />{analysedCount ? "Measure remaining" : "Measure colours"}
              </button>
            )}
          </div>
        </div>
        <small className="muted">
          Score = colour harmony {WEIGHTS.harmony * 100}% + shared colours {WEIGHTS.shared * 100}% + finish fit {WEIGHTS.finish * 100}% + theme {WEIGHTS.theme * 100}%. Colours are measured once from the official images and cached.
        </small>
        {bestUnowned.length > 0 && (
          <small className="muted">
            Top pick for every gun you don't own: {formatMoney(bestTotal)} USD{unpriced ? ` + ${unpriced} without a price yet` : ""} (CSFloat, else Steam, else Skinport, mid exterior)
          </small>
        )}
      </div>
      {notice && <p className="muted">{notice}</p>}

      {!baseReady ? (
        <Empty title="Measure colours to see matching guns" hint="The knife and gloves are measured first, then the gun skins (about 30 KB per image, once)." />
      ) : (
        TARGETS.map((g) => (
          <div key={g.group} className="match-group">
            <h3>{g.group}</h3>
            {g.weapons.map((w) => {
              const list = top(w.id);
              return (
                <div key={w.id} className="match-row">
                  <div className="match-row__head">
                    <strong>{w.label}</strong>
                    <button className="link-btn" onClick={() => loadSteamPrices(w.id)} disabled={!list.length}>Load Steam prices</button>
                  </div>
                  {list.length === 0 ? (
                    <p className="muted">{(ranked.get(w.id) ?? []).length ? "Nothing within the per-gun budget." : "Not measured yet, or nothing passes the colour filter."}</p>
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
                            <div className="match-card__foot">
                              {owned ? <Tag tone="ok">Owned</Tag> : <Tag tone="accent">Not owned</Tag>}
                              <PriceTag price={priceOf(r.skin)} compact missing="no price yet" />
                            </div>
                            <div className="match-card__actions">
                              {sides.map((s) => (
                                <button key={s} className="btn btn--ghost" onClick={() => addToLoadout(r.skin, s)} title={`Put in the ${s} loadout`}><Icon name="plus" size={13} />{s}</button>
                              ))}
                              {!owned && (
                                <button className="btn btn--ghost" onClick={() => addToWishlist(r.skin)} disabled={wished.has(r.skin.id)} title="Add to wishlist">
                                  <Icon name={wished.has(r.skin.id) ? "check" : "wishlist"} size={13} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))
      )}
    </section>
  );
}
