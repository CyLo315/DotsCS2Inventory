import { HashRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { SessionProvider, useSession } from "./session";
import { AppShell } from "./AppShell";
import { Onboarding } from "../features/onboarding/Onboarding";
import { Dashboard } from "../features/dashboard/Dashboard";
import { Inventory } from "../features/inventory/Inventory";
import { LoadoutStudio } from "../features/loadout/LoadoutStudio";
import { SkinWorkshop } from "../features/workshop/SkinWorkshop";
import { Wishlist } from "../features/wishlist/Wishlist";
import { ComboFinder } from "../features/combos/ComboFinder";
import { Settings } from "../features/settings/Settings";
import { About } from "../features/about/About";
import { BackgroundOverlay } from "../components/BackgroundOverlay";

/** The main app stays locked until Steam sign-in and the Discord step are done. */
function RequireOnboarding({ children }: { children: React.ReactNode }) {
  const { profile, discordStepDone, loading } = useSession();
  if (loading) return <div className="boot"><span className="spinner" />Loading…</div>;
  if (!profile || !discordStepDone) return <Navigate to="/welcome" replace />;
  return <>{children}</>;
}

/** The Item Inspector now lives inside the Inventory; old links open the item there. */
function InspectRedirect() {
  const { assetId } = useParams();
  return <Navigate to={`/inventory?item=${assetId ?? ""}`} replace />;
}

export function App() {
  return (
    <SessionProvider>
      <BackgroundOverlay />
      <HashRouter>
        <Routes>
          <Route path="/welcome" element={<Onboarding />} />
          <Route
            element={
              <RequireOnboarding>
                <AppShell />
              </RequireOnboarding>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/inventory" element={<Inventory />} />
            <Route path="/loadout" element={<LoadoutStudio />} />
            <Route path="/workshop" element={<SkinWorkshop />} />
            <Route path="/inspect" element={<Navigate to="/inventory" replace />} />
            <Route path="/inspect/:assetId" element={<InspectRedirect />} />
            <Route path="/wishlist" element={<Wishlist />} />
            <Route path="/combos" element={<ComboFinder />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/about" element={<About />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </HashRouter>
    </SessionProvider>
  );
}
