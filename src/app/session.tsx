// Onboarding and settings state. Steam sign-in is required before the main app unlocks.
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { Currency, SteamProfile } from "../services/types";
import { readJson, removeKey, writeJson } from "../services/storage";
import { sampleProfile } from "../mocks/sampleData";

type Session = {
  profile: SteamProfile | null;
  discordStepDone: boolean;
  discordJoined: boolean;
  currency: Currency;
};

type SessionApi = Session & {
  completeSteamSignIn: (p: SteamProfile) => void;
  finishDiscordStep: (joined: boolean) => void;
  setCurrency: (c: Currency) => void;
  signOut: () => void;
};

const KEY = "dots.session.v1";
const EMPTY: Session = { profile: null, discordStepDone: false, discordJoined: false, currency: "USD" };

function initialSession(): Session {
  // Dev-only shortcuts used for automated screenshots:
  // ?demo=1 skips onboarding, ?demo=discord opens onboarding at the Discord step.
  const demo = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("demo") : null;
  if (demo === "1" || demo === "discord") {
    return { profile: sampleProfile, discordStepDone: demo === "1", discordJoined: false, currency: "USD" };
  }
  return { ...EMPTY, ...(readJson<Session>(KEY) ?? {}) };
}

const Ctx = createContext<SessionApi | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Session>(initialSession);

  const update = useCallback((patch: Partial<Session>) => {
    setS((prev) => {
      const next = { ...prev, ...patch };
      writeJson(KEY, next);
      return next;
    });
  }, []);

  const api = useMemo<SessionApi>(
    () => ({
      ...s,
      completeSteamSignIn: (profile) => update({ profile }),
      finishDiscordStep: (joined) => update({ discordStepDone: true, discordJoined: joined || s.discordJoined }),
      setCurrency: (currency) => update({ currency }),
      signOut: () => {
        removeKey(KEY);
        setS(EMPTY);
      },
    }),
    [s, update],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside SessionProvider");
  return v;
}
