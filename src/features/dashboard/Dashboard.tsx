import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { inventoryService } from "../../services";
import { useService } from "../../services/useService";
import { formatMoney, splitName, timeAgo } from "../../services/format";
import { samplePriceHistory } from "../../mocks/sampleData";
import { ItemArt, Loading, PageHeader, PriceTag, Sparkline } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { useSession } from "../../app/session";
import { openExternal } from "../../services/external";
import { DISCORD_INVITE_URL } from "../../config/links";
import { bestPrice, itemValue } from "../../services/prices";

export function Dashboard() {
  const { data: items, origin, loading, error } = useService(() => inventoryService.getInventory(), []);
  const sample = origin === "sample";
  const { profile, discordJoined, discord, setDiscord } = useSession();
  const navigate = useNavigate();

  const stats = useMemo(() => {
    if (!items) return null;
    const total = items.reduce((s, i) => s + itemValue(i), 0);
    const steamTotal = items.reduce((s, i) => s + (i.prices.steam?.amount ?? 0), 0);
    const csfloatTotal = items.reduce((s, i) => s + (i.prices.csfloat?.amount ?? 0), 0);
    const priced = items.filter((i) => bestPrice(i.prices)).length;
    const steamPriced = items.filter((i) => i.prices.steam).length;
    const csfloatPriced = items.filter((i) => i.prices.csfloat).length;
    const times = items.flatMap((i) => [i.prices.steam?.fetchedAt, i.prices.csfloat?.fetchedAt]).filter((x): x is string => !!x).sort();
    const lastUpdate = times[times.length - 1] ?? null;
    const top = [...items].sort((a, b) => itemValue(b) - itemValue(a)).slice(0, 5);
    const byRarity = new Map<string, { color: string; count: number }>();
    for (const i of items) {
      const r = byRarity.get(i.skin.rarity.name) ?? { color: i.skin.rarity.color, count: 0 };
      r.count++;
      byRarity.set(i.skin.rarity.name, r);
    }
    return {
      total,
      steamTotal,
      csfloatTotal,
      priced,
      steamPriced,
      csfloatPriced,
      lastUpdate,
      top,
      byRarity: [...byRarity.entries()].sort((a, b) => b[1].count - a[1].count),
      history: samplePriceHistory("portfolio", total, 30).map((p) => p.amount),
      holds: items.filter((i) => !i.tradable).length,
    };
  }, [items]);

  return (
    <div className="page">
      <PageHeader sample={sample} title={`Welcome back${profile ? `, ${profile.personaName.replace(" (sample)", "")}` : ""}`} subtitle="Overview of your inventory and its market value." />
      {discord === "later" && (
        <section className="discord-banner">
          <div className="discord-card__icon"><Icon name="chat" size={22} /></div>
          <div className="discord-banner__text">
            <strong>Join the Dots Discord</strong>
            <span>Update news, bug reports and loadout sharing.</span>
          </div>
          <button className="btn btn--primary" onClick={async () => { await openExternal(DISCORD_INVITE_URL); await setDiscord("joined"); }}>
            <Icon name="external" />Join Discord
          </button>
          <button className="btn btn--ghost" onClick={() => setDiscord("dismissed")}>Dismiss</button>
        </section>
      )}
      {error ? (
        <div className="notice notice--error">
          <Icon name="info" size={16} />
          <div>
            <strong>Your inventory could not be loaded</strong>
            <span>{error} Open Inventory to retry.</span>
          </div>
        </div>
      ) : loading || !stats || !items ? (
        <Loading />
      ) : (
        <>
          <section className="dash-hero">
            <div className="dash-hero__value">
              <span className="label">Inventory value · CSFloat lowest listing, else Steam lowest listing</span>
              <strong>{formatMoney(stats.total)} {bestPrice(stats.top[0]?.prices ?? { steam: null, steamMedian: null, csfloat: null })?.currency ?? "USD"}</strong>
              <span className="muted">
                {stats.priced} of {items.length} items priced · Steam lowest listings {formatMoney(stats.steamTotal)} · CSFloat lowest listings {formatMoney(stats.csfloatTotal)} USD
                {stats.lastUpdate ? ` · updated ${timeAgo(stats.lastUpdate)}` : ""}
              </span>
              {sample ? (
                <Sparkline points={stats.history} height={110} width={640} />
              ) : (
                stats.priced < items.length && (
                  <button className="btn" onClick={() => navigate("/inventory")}><Icon name="refresh" size={15} />Load missing prices in Inventory</button>
                )
              )}
            </div>
            <div className="dash-hero__stats">
              <div className="stat"><span className="label">Items</span><strong>{items.length}</strong></div>
              <div className="stat"><span className="label">Trade holds</span><strong>{stats.holds}</strong></div>
              <div className="stat"><span className="label">StatTrak™</span><strong>{items.filter((i) => i.stattrak).length}</strong></div>
              <div className="stat"><span className="label">With stickers</span><strong>{items.filter((i) => i.stickers.length).length}</strong></div>
            </div>
          </section>

          <div className="dash-grid">
            <section className="panel">
              <div className="panel__head">
                <h2>Most valuable</h2>
                <button className="link-btn" onClick={() => navigate("/inventory")}>Open inventory <Icon name="arrowRight" size={14} /></button>
              </div>
              <div className="top-list">
                {stats.top.map((i, idx) => {
                  const n = splitName(i.skin.name);
                  return (
                    <button key={i.assetId} className="top-row" onClick={() => navigate(`/inventory?item=${i.assetId}`)}>
                      <span className="top-row__rank">{idx + 1}</span>
                      <ItemArt src={i.skin.image} alt={i.skin.name} rarity={i.skin.rarity} size="sm" />
                      <span className="top-row__name"><strong>{n.weapon}</strong><small>{n.finish} · {i.wear}</small></span>
                      <PriceTag price={bestPrice(i.prices)} compact />
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="panel">
              <div className="panel__head"><h2>Rarity mix</h2></div>
              <div className="rarity-bar">
                {stats.byRarity.map(([name, r]) => (
                  <span key={name} style={{ flex: r.count, background: r.color }} title={`${name}: ${r.count}`} />
                ))}
              </div>
              <ul className="rarity-legend">
                {stats.byRarity.map(([name, r]) => (
                  <li key={name}><span className="dot" style={{ background: r.color }} />{name}<b>{r.count}</b></li>
                ))}
              </ul>
            </section>

            <section className="panel">
              <div className="panel__head"><h2>Price sources</h2></div>
              <ul className="rarity-legend">
                <li>Steam Market (lowest listing)<b>{stats.steamPriced} items</b></li>
                <li>CSFloat (lowest listing)<b>{stats.csfloatPriced} items</b></li>
                <li>No price yet<b>{items.length - stats.priced} items</b></li>
              </ul>
              <p className="muted dash-note">Price history on Steam needs a logged-in session, which this app never uses. Recent CSFloat sales appear when you open an item in the Inventory.</p>
            </section>

            <section className="panel quick">
              <div className="panel__head"><h2>Jump in</h2></div>
              <button className="quick__btn" onClick={() => navigate("/loadout")}><Icon name="loadout" />Plan a loadout</button>
              <button className="quick__btn" onClick={() => navigate("/combos")}><Icon name="combo" />Try knife and glove combos</button>
              <button className="quick__btn" onClick={() => navigate("/workshop")}><Icon name="workshop" />Try sticker crafts</button>
              {!discordJoined && (
                <button className="quick__btn quick__btn--accent" onClick={() => openExternal(DISCORD_INVITE_URL)}><Icon name="chat" />Join the Discord</button>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
