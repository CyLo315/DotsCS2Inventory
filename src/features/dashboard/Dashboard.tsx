import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { inventoryService } from "../../services";
import { useService } from "../../services/useService";
import { formatMoney, splitName } from "../../services/format";
import { samplePriceHistory } from "../../mocks/sampleData";
import { ItemArt, Loading, PageHeader, PriceTag, Sparkline } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { useSession } from "../../app/session";
import { openExternal } from "../../services/external";
import { DISCORD_INVITE_URL } from "../../config/links";

export function Dashboard() {
  const { data: items, loading, error } = useService(() => inventoryService.getInventory(), []);
  const { profile, discordJoined, discord, setDiscord } = useSession();
  const navigate = useNavigate();

  const stats = useMemo(() => {
    if (!items) return null;
    const total = items.reduce((s, i) => s + i.prices.csfloat.amount, 0);
    const steamTotal = items.reduce((s, i) => s + i.prices.steam.amount, 0);
    const top = [...items].sort((a, b) => b.prices.csfloat.amount - a.prices.csfloat.amount).slice(0, 5);
    const byRarity = new Map<string, { color: string; count: number }>();
    for (const i of items) {
      const r = byRarity.get(i.skin.rarity.name) ?? { color: i.skin.rarity.color, count: 0 };
      r.count++;
      byRarity.set(i.skin.rarity.name, r);
    }
    const movers = items.slice(0, 12).map((i) => {
      const h = samplePriceHistory(i.assetId, i.prices.csfloat.amount, 7);
      return { item: i, change: (h[h.length - 1].amount - h[0].amount) / h[0].amount };
    }).sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 4);
    return {
      total,
      steamTotal,
      top,
      byRarity: [...byRarity.entries()].sort((a, b) => b[1].count - a[1].count),
      movers,
      history: samplePriceHistory("portfolio", total, 30).map((p) => p.amount),
      holds: items.filter((i) => !i.tradable).length,
    };
  }, [items]);

  return (
    <div className="page">
      <PageHeader title={`Welcome back${profile ? `, ${profile.personaName.replace(" (sample)", "")}` : ""}`} subtitle="Overview of your inventory value and recent price movement." />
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
            <span>{error.replace(/^Error: /, "")} Open Inventory to retry.</span>
          </div>
        </div>
      ) : loading || !stats || !items ? (
        <Loading />
      ) : (
        <>
          <section className="dash-hero">
            <div className="dash-hero__value">
              <span className="label">Inventory value · sample CSFloat prices</span>
              <strong>{formatMoney(stats.total)}</strong>
              <span className="muted">Steam Market lowest listings: {formatMoney(stats.steamTotal)} · sample prices, USD</span>
              <Sparkline points={stats.history} height={110} width={640} />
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
                    <button key={i.assetId} className="top-row" onClick={() => navigate(`/inspect/${i.assetId}`)}>
                      <span className="top-row__rank">{idx + 1}</span>
                      <ItemArt src={i.skin.image} alt={i.skin.name} rarity={i.skin.rarity} size="sm" />
                      <span className="top-row__name"><strong>{n.weapon}</strong><small>{n.finish} · {i.wear}</small></span>
                      <PriceTag price={i.prices.csfloat} compact />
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
              <div className="panel__head"><h2>7-day movers</h2></div>
              <div className="movers">
                {stats.movers.map(({ item, change }) => (
                  <button key={item.assetId} className="mover" onClick={() => navigate(`/inspect/${item.assetId}`)}>
                    <ItemArt src={item.skin.image} alt={item.skin.name} rarity={item.skin.rarity} size="sm" />
                    <span className="mover__name">{item.skin.name}</span>
                    <span className={`delta ${change >= 0 ? "is-up" : "is-down"}`}>{change >= 0 ? "+" : ""}{(change * 100).toFixed(1)}%</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="panel quick">
              <div className="panel__head"><h2>Jump in</h2></div>
              <button className="quick__btn" onClick={() => navigate("/loadout")}><Icon name="loadout" />Plan a loadout</button>
              <button className="quick__btn" onClick={() => navigate("/market")}><Icon name="market" />Browse the market</button>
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
