import logo from "../../assets/logo.png";
import { useEffect, useState } from "react";
import { call, isTauri } from "../../services/backend";
import { openExternal } from "../../services/external";
import { formatDate } from "../../services/format";
import type { CatalogStatus } from "../../services/types";
import { CSFLOAT_URL, CSGO_API_URL, DISCORD_INVITE_URL, REPO_URL, SKINPORT_URL, STEAM_MARKET_URL } from "../../config/links";
import { PageHeader } from "../../components/ui";
import { Icon } from "../../components/Icon";

type AppInfo = { version: string; schemaVersion: number; dataDir: string; catalog: CatalogStatus };

const SOURCES = [
  { name: "Steam", url: STEAM_MARKET_URL, use: "Sign-in (OpenID), your public inventory, Community Market prices and item images." },
  { name: "CSFloat", url: CSFLOAT_URL, use: "Listings, lowest prices and recent sales, only when you save your own API key." },
  { name: "Skinport", url: SKINPORT_URL, use: "Lowest listings for every item in one request, so prices appear in seconds (public API, no account)." },
  { name: "ByMykel/CSGO-API", url: CSGO_API_URL, use: "Item catalogue: names, rarities, collections and image links (MIT licence)." },
];

export function About() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    if (isTauri()) call<AppInfo>("app_info").then(setInfo).catch(() => setInfo(null));
  }, []);
  const dataDir = info?.dataDir ?? "%APPDATA%\\com.dots.cs2inventory";

  return (
    <div className="page page--narrow">
      <PageHeader title="About" subtitle="DotsSkinSync – a read-only CS2 companion for Windows." />

      <section className="panel settings-block about">
        <div className="about__head">
          <img className="brand__logo about__logo" src={logo} alt="" />
          <div>
            <h2>DotsSkinSync</h2>
            <small className="muted">
              {info ? `Version ${info.version} · data schema ${info.schemaVersion}` : isTauri() ? "Loading version…" : "Browser preview"}
              {info?.catalog.syncedAt ? ` · item catalogue from ${formatDate(info.catalog.syncedAt)}` : ""}
            </small>
          </div>
        </div>
        <p>
          Shows your CS2 inventory, plans loadouts, compares market prices, previews sticker crafts and tracks a wishlist.
          It never trades, buys, sells or moves items, and never asks for your Steam password.
        </p>
        <button className="btn" onClick={() => openExternal(DISCORD_INVITE_URL)}><Icon name="chat" size={15} />Join the Discord</button>
      </section>

      <section className="panel settings-block">
        <div className="settings-block__head"><Icon name="market" /><h2>Data sources</h2></div>
        <ul className="about__list">
          {SOURCES.map((s) => (
            <li key={s.name}>
              <button className="link-btn" onClick={() => openExternal(s.url)}>{s.name}<Icon name="external" size={13} /></button>
              <span className="muted">{s.use}</span>
            </li>
          ))}
        </ul>
        <p className="muted">
          Not affiliated with or endorsed by Valve, Steam, CSFloat or Skinport. Counter-Strike, CS2 and item artwork are trademarks and
          property of Valve Corporation.
        </p>
      </section>

      <section className="panel settings-block">
        <div className="settings-block__head"><Icon name="list" /><h2>License</h2></div>
        <p className="muted">
          DotsSkinSync is free software under the GNU General Public License v3.0 or later (GPL-3.0-or-later). You may
          use, study, share and change it; modified versions you distribute must also be GPL with their source code. It
          comes with no warranty.
        </p>
        <div className="about__links">
          <button className="link-btn" onClick={() => openExternal(`${REPO_URL}/blob/main/LICENSE`)}>Read the license<Icon name="external" size={13} /></button>
          <button className="link-btn" onClick={() => openExternal(REPO_URL)}>Source code<Icon name="external" size={13} /></button>
        </div>
      </section>

      <section className="panel settings-block">
        <div className="settings-block__head"><Icon name="lock" /><h2>Privacy</h2></div>
        <ul className="about__list">
          <li><strong>Stored on this PC only</strong><span className="muted">Your Steam ID, name and avatar link, a copy of your inventory, prices and their history, loadouts, wishlist, sticker crafts, settings and the item catalogue, in one SQLite file in <code>{dataDir}</code>.</span></li>
          <li><strong>API keys</strong><span className="muted">Saved in Windows Credential Manager, never in the database or in files. Settings only shows whether a key is saved.</span></li>
          <li><strong>What leaves your PC</strong><span className="muted">Only requests to Steam, Skinport, CSFloat (with your key) and GitHub for the item catalogue. No accounts of our own, no analytics, no tracking.</span></li>
          <li><strong>Removing your data</strong><span className="muted">Signing out keeps your saved data for the next sign-in. Uninstalling keeps it too, so a reinstall picks up where you left off. To remove everything, uninstall and then delete the folder above.</span></li>
        </ul>
      </section>
    </div>
  );
}
