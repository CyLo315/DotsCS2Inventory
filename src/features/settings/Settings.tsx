import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSession } from "../../app/session";
import type { Currency } from "../../services/types";
import { openExternal } from "../../services/external";
import { CSFLOAT_URL, DISCORD_INVITE_URL } from "../../config/links";
import { PageHeader, SampleBadge, Tag } from "../../components/ui";
import { Icon } from "../../components/Icon";

const CURRENCIES: Currency[] = ["USD", "EUR", "GBP", "CAD", "AUD"];

export function Settings() {
  const { profile, currency, setCurrency, signOut, discordJoined, finishDiscordStep } = useSession();
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const navigate = useNavigate();

  return (
    <div className="page page--narrow">
      <PageHeader title="Settings" subtitle="Account, data sources and preferences." />

      <section className="panel settings-block">
        <div className="settings-block__head">
          <Icon name="user" />
          <h2>Steam account</h2>
        </div>
        {profile && (
          <div className="signed-in">
            <span className="avatar avatar--lg">{profile.avatarInitial}</span>
            <div>
              <strong>{profile.personaName}</strong>
              <small>Steam ID {profile.steamId} · inventory {profile.inventoryPublic ? "public" : "private"}</small>
            </div>
            <SampleBadge label="Simulated sign-in" />
          </div>
        )}
        <p className="muted">Dots is read-only. It never asks for your Steam password and cannot trade or move items.</p>
        <button
          className="btn btn--ghost"
          onClick={() => {
            signOut();
            navigate("/welcome");
          }}
        >
          Sign out
        </button>
      </section>

      <section className="panel settings-block">
        <div className="settings-block__head">
          <Icon name="key" />
          <h2>CSFloat API key</h2>
          <Tag>Optional</Tag>
        </div>
        <p className="muted">
          Needed for CSFloat listings (float, seed, stickers). Create one in your CSFloat profile under Developers.
        </p>
        <div className="key-field">
          <input
            type={showKey ? "text" : "password"}
            placeholder="Paste your CSFloat API key"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <button className="btn btn--ghost" onClick={() => setShowKey(!showKey)}>{showKey ? "Hide" : "Show"}</button>
          <button className="btn" disabled title="Saving arrives in a later phase">Save</button>
        </div>
        <small className="muted">
          Prototype: the key is not saved. In a later phase it will be stored by the Rust backend in Windows Credential Manager, never in the web view.
        </small>
        <button className="link-btn" onClick={() => openExternal(CSFLOAT_URL)}>Open CSFloat <Icon name="external" size={13} /></button>
      </section>

      <section className="panel settings-block">
        <div className="settings-block__head">
          <Icon name="market" />
          <h2>Currency</h2>
        </div>
        <p className="muted">Prices are requested in this currency once live pricing arrives. Sample prices are in USD.</p>
        <div className="chips">
          {CURRENCIES.map((c) => (
            <button key={c} className={`chip ${currency === c ? "is-on" : ""}`} onClick={() => setCurrency(c)}>{c}</button>
          ))}
        </div>
      </section>

      <section className="panel settings-block">
        <div className="settings-block__head">
          <Icon name="chat" />
          <h2>Community</h2>
          {discordJoined && <Tag tone="ok">Joined</Tag>}
        </div>
        <p className="muted">News, bug reports and loadout sharing on the Dots Discord.</p>
        <button
          className="btn btn--primary"
          onClick={async () => {
            await openExternal(DISCORD_INVITE_URL);
            finishDiscordStep(true);
          }}
        >
          <Icon name="external" />Join Discord
        </button>
      </section>

      <section className="panel settings-block">
        <div className="settings-block__head">
          <Icon name="info" />
          <h2>Data</h2>
          <SampleBadge />
        </div>
        <p className="muted">
          This prototype runs entirely on sample data. Item names and images come from the community CSGO-API dataset; all prices,
          floats and inventories are simulated.
        </p>
      </section>
    </div>
  );
}
