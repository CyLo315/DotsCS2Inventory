import { useEffect, useRef, useState } from "react";
import { DEFAULT_APPEARANCE, OVERLAYS, PRESETS, appearanceService, applyAppearance, currentAppearance, type Appearance } from "../../services/appearance";
import { prefersReducedMotion } from "../../components/BackgroundOverlay";
import { Icon } from "../../components/Icon";

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="color-field">
      <span className="label">{label}</span>
      <span className="color-field__row">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        <input
          className="mono"
          value={text}
          maxLength={7}
          onChange={(e) => {
            setText(e.target.value);
            if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase());
          }}
        />
      </span>
    </label>
  );
}

/** Settings → Appearance: any colours (applied live) and one of five animated, mouse-reactive background overlays. */
export function AppearanceBlock() {
  const [a, setA] = useState<Appearance>(currentAppearance());
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const reduced = prefersReducedMotion();

  // Apply at once for a live preview; store after a short pause.
  const update = (next: Appearance) => {
    setA(next);
    applyAppearance(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      appearanceService
        .save(next)
        .then(() => setMsg("Saved"))
        .catch((e) => setMsg(e instanceof Error ? e.message : String(e)));
    }, 400);
  };
  const overlay = (p: Partial<Appearance["overlay"]>) => update({ ...a, overlay: { ...a.overlay, ...p } });

  return (
    <section className="panel settings-block">
      <div className="settings-block__head">
        <Icon name="workshop" />
        <h2>Appearance</h2>
      </div>
      <p className="muted">Pick any colours; changes show straight away. Text switches to dark automatically on light colours so it stays readable.</p>

      <div className="preset-row">
        {PRESETS.map((p) => (
          <button key={p.name} className="preset" onClick={() => update({ ...a, ...p.colors })} title={p.name}>
            <span className="preset__swatch" style={{ background: p.colors.bg }}>
              <span style={{ background: p.colors.surface }} />
              <span style={{ background: p.colors.accent }} />
            </span>
            <small>{p.name}</small>
          </button>
        ))}
      </div>

      <div className="color-grid">
        <ColorField label="Background" value={a.bg} onChange={(v) => update({ ...a, bg: v })} />
        <ColorField label="Panels and cards" value={a.surface} onChange={(v) => update({ ...a, surface: v })} />
        <ColorField label="Accent (buttons, highlights)" value={a.accent} onChange={(v) => update({ ...a, accent: v })} />
        <ColorField label="Accent when hovered or pressed" value={a.accentActive} onChange={(v) => update({ ...a, accentActive: v })} />
      </div>
      <div className="appearance-sample">
        <button className="btn btn--primary">Primary button</button>
        <button className="btn">Button</button>
        <button className="chip is-on">Selected</button>
        <button className="link-btn">Link</button>
      </div>

      <div className="settings-block__head">
        <Icon name="trend" />
        <h2>Background overlay</h2>
      </div>
      <p className="muted">An animated background that reacts to your mouse. It pauses while the window is hidden in the tray.</p>
      {reduced && (
        <div className="notice">
          <Icon name="info" size={16} />
          <div><span>Windows is set to reduce animations, so overlays are not shown. Turn on "Animation effects" in Windows Settings → Accessibility → Visual effects to see them.</span></div>
        </div>
      )}
      <label className="toggle">
        <input type="checkbox" checked={a.overlay.mode !== "off"} onChange={(e) => overlay({ mode: e.target.checked ? "particles" : "off" })} />
        Show a background overlay
      </label>
      <div className={`overlay-grid ${a.overlay.mode === "off" ? "is-off" : ""}`}>
        {OVERLAYS.map((o) => (
          <button key={o.mode} className={`overlay-option ${a.overlay.mode === o.mode ? "is-on" : ""}`} onClick={() => overlay({ mode: o.mode })}>
            <strong>{o.label}</strong>
            <small>{o.hint}</small>
          </button>
        ))}
      </div>
      <div className="color-grid">
        <ColorField label="Overlay colour" value={a.overlay.color} onChange={(v) => overlay({ color: v })} />
        <label className="color-field">
          <span className="label">Intensity · {a.overlay.intensity}%</span>
          <input type="range" min={0} max={100} step={5} value={a.overlay.intensity} onChange={(e) => overlay({ intensity: Number(e.target.value) })} />
        </label>
      </div>

      <span className="detail__actions">
        <button className="btn btn--ghost" onClick={() => update(DEFAULT_APPEARANCE)}>Reset to default</button>
        {msg && <small className="muted">{msg}</small>}
      </span>
    </section>
  );
}
