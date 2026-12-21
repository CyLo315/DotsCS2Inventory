import logo from "../assets/logo.png";
import { useEffect } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { startAlertScheduler } from "../services/alerts";
import { startLaunchTasks } from "../services/launch";
import { SyncStatus, UpdateBanner } from "./LaunchUI";
import { Icon, type IconName } from "../components/Icon";
import { Avatar } from "../components/ui";
import { useSession } from "./session";

const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { to: "/inventory", label: "Inventory", icon: "inventory" },
  { to: "/loadout", label: "Loadout Studio", icon: "loadout" },
  { to: "/combos", label: "Combo Finder", icon: "combo" },
  { to: "/workshop", label: "Skin Workshop", icon: "workshop" },
  { to: "/wishlist", label: "Wishlist", icon: "wishlist" },
];

export function AppShell() {
  const { profile } = useSession();
  const navigate = useNavigate();
  // Wishlist price checks run while the app is open or hidden in the tray.
  useEffect(() => startAlertScheduler(), []);
  // Inventory, prices and app updates refresh on every launch, then the inventory is re-checked every 15 minutes.
  useEffect(() => startLaunchTasks(), []);
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img className="brand__logo" src={logo} alt="" />
          <div>
            <div className="brand__name">Dots</div>
            <div className="brand__sub">Skin Sync</div>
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
          <SyncStatus />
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
        <UpdateBanner />
        <Outlet />
      </main>
    </div>
  );
}
