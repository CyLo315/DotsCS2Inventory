// Settings → Appearance: background, surface and accent colours, and an optional animated background overlay.
// Stored as one JSON setting in SQLite; a copy in localStorage applies it before the first paint.
import { call, isTauri } from "./backend";
import { readJson, writeJson } from "./storage";

export type OverlayMode = "off" | "particles" | "fog" | "embers" | "grid" | "aurora";

export type Appearance = {
  bg: string;
  surface: string;
  accent: string;
  /** Accent while hovered or pressed (buttons, links). */
  accentActive: string;
  overlay: { mode: OverlayMode; color: string; intensity: number };
};

export const OVERLAYS: { mode: Exclude<OverlayMode, "off">; label: string; hint: string }[] = [
  { mode: "particles", label: "Particles", hint: "Floating dots that link up and move away from the cursor" },
  { mode: "fog", label: "Fog", hint: "Slow drifting smoke that gathers around the cursor" },
  { mode: "embers", label: "Embers", hint: "Glowing sparks rising up, blown aside by the cursor" },
  { mode: "grid", label: "Grid ripple", hint: "A faint grid that lights up and ripples around the cursor" },
  { mode: "aurora", label: "Aurora", hint: "Soft flowing light bands that lean towards the cursor" },
];

export const DEFAULT_APPEARANCE: Appearance = {
  bg: "#0d0f12",
  surface: "#171a1f",
  accent: "#f2a03d",
  accentActive: "#ff8a2a",
  overlay: { mode: "off", color: "#f2a03d", intensity: 50 },
};

export const PRESETS: { name: string; colors: Pick<Appearance, "bg" | "surface" | "accent" | "accentActive"> }[] = [
  { name: "Graphite & amber", colors: { bg: "#0d0f12", surface: "#171a1f", accent: "#f2a03d", accentActive: "#ff8a2a" } },
  { name: "Navy & gold", colors: { bg: "#0b1026", surface: "#141b3a", accent: "#ffac00", accentActive: "#ffc23d" } },
  { name: "Carbon & red", colors: { bg: "#0e0e10", surface: "#19191c", accent: "#e5484d", accentActive: "#ff6369" } },
  { name: "Forest & mint", colors: { bg: "#0b1410", surface: "#13211b", accent: "#3dd68c", accentActive: "#5ff0a6" } },
  { name: "Slate & violet", colors: { bg: "#10111a", surface: "#1a1c2b", accent: "#8e7cff", accentActive: "#a99cff" } },
  { name: "Daylight", colors: { bg: "#eef0f3", surface: "#ffffff", accent: "#d97706", accentActive: "#b45309" } },
];

// ---------- Colour maths ----------

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (s: unknown): s is string => typeof s === "string" && HEX.test(s);

export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const toHex = ([r, g, b]: number[]) => "#" + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");

/** Mix two colours; t = 0 gives a, t = 1 gives b. */
export const mix = (a: string, b: string, t: number) => toHex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));

/** WCAG relative luminance (0–1). */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio (1–21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const LIGHT_TEXT = { text: "#ece9e4", text2: "#b7b3ad", muted: "#858b93" };
const DARK_TEXT = { text: "#16181c", text2: "#3d4148", muted: "#646a73" };

/** Every CSS custom property the theme sets, derived from the four chosen colours. Text flips to dark on light backgrounds. */
export function tokensFor(a: Appearance): Record<string, string> {
  const light = luminance(a.surface) > 0.4;
  const t = light ? DARK_TEXT : LIGHT_TEXT;
  const toward = light ? "#000000" : "#ffffff";
  const [r, g, b] = rgb(a.accent);
  return {
    "--bg": a.bg,
    "--bg-elev": mix(a.bg, toward, 0.025),
    "--surface": a.surface,
    "--surface-2": mix(a.surface, toward, 0.04),
    "--surface-3": mix(a.surface, toward, 0.09),
    "--border": mix(a.surface, t.text, 0.12),
    "--border-strong": mix(a.surface, t.text, 0.2),
    "--text": t.text,
    "--text-2": t.text2,
    "--muted": t.muted,
    "--accent": a.accent,
    "--accent-strong": a.accentActive,
    "--accent-soft": `rgba(${r}, ${g}, ${b}, 0.14)`,
    "--accent-ink": contrast(a.accent, "#111111") >= contrast(a.accent, "#ffffff") ? "#1b1206" : "#ffffff",
  };
}

/** Fills in anything missing or invalid with defaults (stored JSON may come from an older version). */
export function normalise(raw: unknown): Appearance {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Appearance> & { overlay?: Partial<Appearance["overlay"]> };
  const d = DEFAULT_APPEARANCE;
  const modes: OverlayMode[] = ["off", ...OVERLAYS.map((o) => o.mode)];
  const intensity = Number(r.overlay?.intensity);
  return {
    bg: isHex(r.bg) ? r.bg : d.bg,
    surface: isHex(r.surface) ? r.surface : d.surface,
    accent: isHex(r.accent) ? r.accent : d.accent,
    accentActive: isHex(r.accentActive) ? r.accentActive : d.accentActive,
    overlay: {
      mode: modes.includes(r.overlay?.mode as OverlayMode) ? (r.overlay!.mode as OverlayMode) : "off",
      color: isHex(r.overlay?.color) ? r.overlay!.color : d.overlay.color,
      intensity: Number.isFinite(intensity) ? Math.min(100, Math.max(0, intensity)) : d.overlay.intensity,
    },
  };
}

// ---------- Apply and store ----------

const LOCAL_KEY = "dots.appearance";
const listeners = new Set<(a: Appearance) => void>();
let current: Appearance = DEFAULT_APPEARANCE;

export function applyAppearance(a: Appearance) {
  current = a;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(tokensFor(a))) root.style.setProperty(k, v);
  root.style.colorScheme = luminance(a.surface) > 0.4 ? "light" : "dark";
  listeners.forEach((fn) => fn(a));
}

export const currentAppearance = () => current;

export function onAppearance(fn: (a: Appearance) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const appearanceService = {
  /** Applies the last-used look instantly (local copy), then the stored one from SQLite. */
  async init() {
    applyAppearance(normalise(readJson(LOCAL_KEY)));
    if (!isTauri()) return;
    const stored = await call<string | null>("settings_get", { key: "appearance" }).catch(() => null);
    if (stored) {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(stored);
      } catch {
        // A damaged value falls back to the defaults below.
      }
      const a = normalise(parsed);
      writeJson(LOCAL_KEY, a);
      applyAppearance(a);
    }
  },
  async save(a: Appearance) {
    const n = normalise(a);
    applyAppearance(n);
    writeJson(LOCAL_KEY, n);
    if (isTauri()) await call("settings_set", { key: "appearance", value: JSON.stringify(n) });
  },
};
