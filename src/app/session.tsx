// Onboarding and account state, loaded from the backend. Steam sign-in is required before the main app unlocks.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Currency, DiscordStatus, SessionState, SteamProfile } from "../services/types";
import { sessionService } from "../services";
import { sampleProfile } from "../mocks/sampleData";

type SessionApi = SessionState & {
  loading: boolean;
  discordStepDone: boolean;
  discordJoined: boolean;
  signIn: () => Promise<SteamProfile>;
  setDiscord: (s: DiscordStatus) => Promise<void>;
  setCurrency: (c: Currency) => Promise<void>;
  signOut: () => Promise<void>;
};

/** Only joining the Discord unlocks the app; "later" or "dismissed" from older versions show the Discord step again. */
export const discordUnlocks = (status: DiscordStatus) => status === "joined";

/** Dev-only shortcuts for screenshots: ?demo=1 skips onboarding, ?demo=discord opens the Discord step. */
function demoSession(): SessionState | null {
  const demo = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("demo") : null;
  if (demo !== "1" && demo !== "discord") return null;
  return { profile: sampleProfile, discord: demo === "1" ? "joined" : "pending", currency: "USD" };
}

const Ctx = createContext<SessionApi | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<SessionState>({ profile: null, discord: "pending", currency: "USD" });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const demo = demoSession();
    if (demo) {
      setS(demo);
      setLoading(false);
      return;
    }
    sessionService
      .get()
      .then(setS)
      .catch((e) => console.error("Could not load session", e))
      .finally(() => setLoading(false));
  }, []);

  const patch = useCallback((p: Partial<SessionState>) => setS((prev) => ({ ...prev, ...p })), []);

  const api = useMemo<SessionApi>(
    () => ({
      ...s,
      loading,
      discordStepDone: discordUnlocks(s.discord),
      discordJoined: s.discord === "joined",
      signIn: async () => {
        const profile = await sessionService.signIn();
        patch({ profile });
        return profile;
      },
      setDiscord: async (discord) => {
        await sessionService.setDiscord(discord);
        patch({ discord });
      },
      setCurrency: async (currency) => {
        await sessionService.setCurrency(currency);
        patch({ currency });
      },
      signOut: async () => {
        await sessionService.signOut();
        setS({ profile: null, discord: "pending", currency: s.currency });
      },
    }),
    [s, loading, patch],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside SessionProvider");
  return v;
}
