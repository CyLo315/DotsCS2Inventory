import { useEffect, useMemo, useState } from "react";
import { catalogService, priceService, wishlistService } from "../../services";
import type { CatalogSkin, ItemPrices, Wear } from "../../services/types";
import { bestPrice, ideaWear, marketName, wearsFor } from "../../services/prices";
import { ItemArt, Modal, PriceTag, SearchInput } from "../../components/ui";
import { Icon } from "../../components/Icon";

/** Search the item catalogue and add a skin (any exterior) to the wishlist. */
export function AddWishModal({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [skins, setSkins] = useState<CatalogSkin[]>([]);
  const [query, setQuery] = useState("");
  const [skin, setSkin] = useState<CatalogSkin | null>(null);
  const [wear, setWear] = useState<Wear | null>(null);
  const [prices, setPrices] = useState<ItemPrices | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    catalogService.getSkins().then((r) => setSkins(r.data)).catch(() => {});
  }, []);

  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return skins.filter((s) => words.every((w) => s.name.toLowerCase().includes(w))).slice(0, 40);
  }, [skins, query]);

  // Look up the current price of the chosen skin and exterior (cached first, then Steam).
  useEffect(() => {
    if (!skin) return;
    const name = marketName(skin, wear);
    let gone = false;
    setPrices(null);
    setPriceError(null);
    (async () => {
      const cached = (await priceService.cached([name])).get(name);
      const p = cached && bestPrice(cached) ? cached : await priceService.steam(name);
      if (gone) return;
      setPrices(p);
      const best = bestPrice(p);
      setTarget((t) => t || (best ? (Math.round(best.amount * 90) / 100).toFixed(2) : ""));
    })().catch((e) => !gone && setPriceError((e as Error).message));
    return () => {
      gone = true;
    };
  }, [skin, wear]);

  const pick = (s: CatalogSkin) => {
    setSkin(s);
    setWear(ideaWear(s));
    setTarget("");
  };

  const add = async () => {
    if (!skin) return;
    setSaving(true);
    setError(null);
    try {
      const added = await wishlistService.add({
        id: `wish-${skin.id}-${wear ?? "none"}`,
        skin,
        wear,
        targetPrice: Number(target) || 0,
        currentPrice: prices ? bestPrice(prices) : null,
        alert: true,
        addedAt: new Date().toISOString(),
      });
      if (!added) {
        setError("This skin and exterior is already on your wishlist.");
        return;
      }
      onAdded();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Add to wishlist" onClose={onClose} wide>
      <div className="add-wish">
        <div className="add-wish__search">
          <SearchInput value={query} onChange={setQuery} placeholder="Search skins, e.g. AK-47 Redline or Karambit Doppler" />
          <ul className="add-wish__results">
            {query && matches.length === 0 && <li className="muted">No skins match “{query}”.</li>}
            {matches.map((s) => (
              <li key={s.id}>
                <button className={`add-wish__row ${skin?.id === s.id ? "is-on" : ""}`} onClick={() => pick(s)} style={{ ["--rarity" as string]: s.rarity.color }}>
                  <ItemArt src={s.image} alt="" rarity={s.rarity} size="sm" />
                  <span>{s.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="add-wish__pick">
          {!skin ? (
            <p className="muted">Pick a skin on the left.</p>
          ) : (
            <>
              <ItemArt src={skin.image} alt={skin.name} rarity={skin.rarity} size="md" />
              <strong>{skin.name}</strong>
              {wearsFor(skin).length > 0 && (
                <label className="field">
                  <span className="label">Exterior</span>
                  <select value={wear ?? ""} onChange={(e) => { setWear(e.target.value as Wear); setTarget(""); }}>
                    {wearsFor(skin).map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                </label>
              )}
              <div className="field">
                <span className="label">Current price</span>
                {priceError ? <small className="form-error">{priceError}</small> : prices ? <PriceTag price={bestPrice(prices)} missing="No listings right now" /> : <span className="spinner" />}
              </div>
              <label className="field">
                <span className="label">Target price (USD)</span>
                <input type="number" min={0} step={0.01} value={target} onChange={(e) => setTarget(e.target.value)} />
              </label>
              <button className="btn btn--primary" onClick={add} disabled={saving}><Icon name="wishlist" />Add with price alert</button>
              {error && <small className="form-error">{error}</small>}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
