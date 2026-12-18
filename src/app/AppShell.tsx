import { useEffect } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { startAlertScheduler } from "../services/alerts";
import { Icon, type IconName } from "../components/Icon";
import { Avatar } from "../components/ui";
import { useSession } from "./session";
import { openExternal } from "../services/external";
import { DISCORD_INVITE_URL } from "../config/links";

const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { to: "/inventory", label: "Inventory", icon: "inventory" },
  { to: "/loadout", label: "Loadout Studio", icon: "loadout" },
  { to: "/match", label: "Match Finder", icon: "trend" },
  { to: "/market", label: "Market Explorer", icon: "market" },
  { to: "/workshop", label: "Skin Workshop", icon: "workshop" },
  { to: "/inspect", label: "Item Inspector", icon: "inspect" },
  { to: "/wishlist", label: "Wishlist", icon: "wishlist" },
  { to: "/valuation", label: "Valuation", icon: "trend" },
];

export function AppShell() {
  const { profile, discordJoined } = useSession();
  const navigate = useNavigate();
  // Wishlist price checks run while the app is open or hidden in the tray.
  useEffect(() => startAlertScheduler(), []);
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand__mark">●●</span>
          <div>
            <div className="brand__name">Dots</div>
            <div className="brand__sub">CS2 Inventory</div>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => `nav__link ${isActive ? "is-active" : ""}`}>
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar__foot">
          {!discordJoined && (
            <button className="sidebar__discord" onClick={() => openExternal(DISCORD_INVITE_URL)}>
              <Icon name="chat" size={16} />
              Join the Discord
            </button>
          )}
          <NavLink to="/settings" className={({ isActive }) => `nav__link ${isActive ? "is-active" : ""}`}>
            <Icon name="settings" />
            <span>Settings</span>
          </NavLink>
          <NavLink to="/about" className={({ isActive }) => `nav__link ${isActive ? "is-active" : ""}`}>
            <Icon name="info" />
            <span>About</span>
          </NavLink>
          {profile && (
            <button className="profile-chip" onClick={() => navigate("/settings")}>
              <Avatar url={profile.avatarUrl} initial={profile.avatarInitial} />
              <span className="profile-chip__text">
                <span>{profile.personaName}</span>
                <small>{profile.isSample ? "Sample profile" : "Steam · read-only"}</small>
              </span>
            </button>
          )}
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
