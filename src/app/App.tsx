import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { SessionProvider, useSession } from "./session";
import { AppShell } from "./AppShell";
import { Onboarding } from "../features/onboarding/Onboarding";
import { Dashboard } from "../features/dashboard/Dashboard";
import { Inventory } from "../features/inventory/Inventory";
import { LoadoutStudio } from "../features/loadout/LoadoutStudio";
import { MarketExplorer } from "../features/market/MarketExplorer";
import { SkinWorkshop } from "../features/workshop/SkinWorkshop";
import { ItemInspector } from "../features/inspector/ItemInspector";
import { Wishlist } from "../features/wishlist/Wishlist";
import { MatchFinder } from "../features/match/MatchFinder";
import { Valuation } from "../features/valuation/Valuation";
import { Settings } from "../features/settings/Settings";
import { About } from "../features/about/About";

/** The main app stays locked until Steam sign-in and the Discord step are done. */
function RequireOnboarding({ children }: { children: React.ReactNode }) {
  const { profile, discordStepDone, loading } = useSession();
  if (loading) return <div className="boot"><span className="spinner" />Loading…</div>;
  if (!profile || !discordStepDone) return <Navigate to="/welcome" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <SessionProvider>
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
            <Route path="/market" element={<MarketExplorer />} />
            <Route path="/workshop" element={<SkinWorkshop />} />
            <Route path="/inspect" element={<ItemInspector />} />
            <Route path="/inspect/:assetId" element={<ItemInspector />} />
            <Route path="/wishlist" element={<Wishlist />} />
            <Route path="/match" element={<MatchFinder />} />
            <Route path="/valuation" element={<Valuation />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/about" element={<About />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </HashRouter>
    </SessionProvider>
  );
}
