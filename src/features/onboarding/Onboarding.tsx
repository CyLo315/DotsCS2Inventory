import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useSession } from "../../app/session";
import { steamService } from "../../services";
import { openExternal } from "../../services/external";
import { DISCORD_INVITE_URL } from "../../config/links";
import { Icon } from "../../components/Icon";
import { SampleBadge } from "../../components/ui";
import { sampleSkins } from "../../mocks/catalog";

const HERO = ["AWP | Dragon Lore", "★ Karambit | Doppler", "AK-47 | Fire Serpent", "M4A1-S | Printstream"]
  .map((n) => sampleSkins.find((s) => s.name === n))
  .filter((s) => !!s);

export function Onboarding() {
  const { profile, discordStepDone, completeSteamSignIn, finishDiscordStep } = useSession();
  const [signingIn, setSigningIn] = useState(false);
  const navigate = useNavigate();

  if (profile && discordStepDone) return <Navigate to="/dashboard" replace />;
  const step = profile ? 2 : 1;

  const signIn = async () => {
    setSigningIn(true);
    const { data } = await steamService.signIn();
    completeSteamSignIn(data);
    setSigningIn(false);
  };

  const finish = async (join: boolean) => {
    if (join) await openExternal(DISCORD_INVITE_URL);
    finishDiscordStep(join);
    navigate("/dashboard");
  };

  return (
    <div className="onboarding">
      <div className="onboarding__art" aria-hidden="true">
        {HERO.map((s, i) => (
          <img key={s.id} src={s.image} alt="" className={`onboarding__weapon onboarding__weapon--${i}`} />
        ))}
        <div className="onboarding__glow" />
      </div>

      <section className="onboarding__panel">
        <div className="brand brand--large">
          <span className="brand__mark">●●</span>
          <div>
            <div className="brand__name">DotsCS2Inventory</div>
            <div className="brand__sub">Your CS2 inventory, loadouts and market prices, read-only.</div>
          </div>
        </div>

        <ol className="steps">
          <li className={step === 1 ? "is-current" : "is-done"}>
            <span className="steps__dot">{step > 1 ? <Icon name="check" size={14} /> : 1}</span>Sign in with Steam
          </li>
          <li className={step === 2 ? "is-current" : ""}>
            <span className="steps__dot">2</span>Join the community
          </li>
        </ol>

        {step === 1 && (
          <div className="onboarding__card">
            <h2>Sign in with Steam</h2>
            <p>
              Required to load your inventory. Dots only reads public data: it never asks for your Steam password, never trades
              and never moves items.
            </p>
            <ul className="checklist">
              <li><Icon name="check" size={15} />Official Steam sign-in page (OpenID)</li>
              <li><Icon name="check" size={15} />Read-only: no trade or market actions</li>
              <li><Icon name="check" size={15} />Your data stays on this PC</li>
            </ul>
            <button className="btn btn--steam btn--lg" onClick={signIn} disabled={signingIn}>
              {signingIn ? <span className="spinner" /> : <Icon name="user" />}
              {signingIn ? "Waiting for Steam…" : "Sign in with Steam"}
            </button>
            <div className="onboarding__note">
              <SampleBadge label="Simulated sign-in" />
              <span>In this prototype the sign-in is simulated and loads a sample profile.</span>
            </div>
          </div>
        )}

        {step === 2 && profile && (
          <div className="onboarding__card">
            <div className="signed-in">
              <span className="avatar avatar--lg">{profile.avatarInitial}</span>
              <div>
                <strong>Signed in as {profile.personaName}</strong>
                <small>Steam ID {profile.steamId}</small>
              </div>
              <SampleBadge />
            </div>
            <div className="discord-card">
              <div className="discord-card__icon"><Icon name="chat" size={26} /></div>
              <div>
                <h2>Join the Dots Discord</h2>
                <p>Get update news, report bugs and share loadouts with other players.</p>
              </div>
            </div>
            <div className="onboarding__actions">
              <button className="btn btn--primary btn--lg" onClick={() => finish(true)}>
                <Icon name="external" />Join Discord
              </button>
              <button className="btn btn--ghost btn--lg" onClick={() => finish(false)}>
                Maybe later
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
