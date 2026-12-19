// Animated, mouse-reactive background overlays (Settings → Appearance). Drawn on one canvas behind the app.
// Off by default, paused while the window is hidden, and not drawn at all when Windows asks for reduced motion.
import { useEffect, useRef, useState } from "react";
import { currentAppearance, onAppearance, rgb, type Appearance, type OverlayMode } from "../services/appearance";

type Mouse = { x: number; y: number; active: boolean };
type Ctx = { c: CanvasRenderingContext2D; w: number; h: number; t: number; dt: number; mouse: Mouse; color: [number, number, number]; k: number };
type Scene = { draw: (x: Ctx) => void };

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const rgba = ([r, g, b]: [number, number, number], a: number) => `rgba(${r}, ${g}, ${b}, ${a})`;

/** Particles: drifting dots, linked when close, pushed away by the cursor. */
function particles(w: number, h: number, k: number): Scene {
  const n = Math.round(30 + 90 * k);
  const ps = Array.from({ length: n }, () => ({ x: rand(0, w), y: rand(0, h), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), r: rand(1, 2.4) }));
  return {
    draw({ c, w, h, dt, mouse, color, k }) {
      for (const p of ps) {
        if (mouse.active) {
          const dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
          if (d2 < 140 * 140 && d2 > 1) {
            const f = (1 - Math.sqrt(d2) / 140) * 0.9;
            p.vx += (dx / Math.sqrt(d2)) * f * 0.12;
            p.vy += (dy / Math.sqrt(d2)) * f * 0.12;
          }
        }
        p.vx *= 0.985; p.vy *= 0.985;
        p.x += (p.vx + 0.02) * dt; p.y += p.vy * dt;
        if (p.x < -10) p.x = w + 10; if (p.x > w + 10) p.x = -10;
        if (p.y < -10) p.y = h + 10; if (p.y > h + 10) p.y = -10;
      }
      const link = 110;
      for (let i = 0; i < ps.length; i++) {
        for (let j = i + 1; j < ps.length; j++) {
          const dx = ps[i].x - ps[j].x, dy = ps[i].y - ps[j].y, d = Math.hypot(dx, dy);
          if (d < link) {
            c.strokeStyle = rgba(color, (1 - d / link) * 0.25 * (0.5 + k));
            c.lineWidth = 1;
            c.beginPath(); c.moveTo(ps[i].x, ps[i].y); c.lineTo(ps[j].x, ps[j].y); c.stroke();
          }
        }
      }
      c.fillStyle = rgba(color, 0.55 + 0.3 * k);
      for (const p of ps) { c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill(); }
    },
  };
}

/** Fog: large soft blobs drifting slowly; they gather around the cursor. */
function fog(w: number, h: number, k: number): Scene {
  const n = Math.round(5 + 8 * k);
  const bs = Array.from({ length: n }, () => ({ x: rand(0, w), y: rand(0, h), r: rand(160, 340), a: rand(0, Math.PI * 2), s: rand(0.05, 0.18) }));
  return {
    draw({ c, w, h, t, dt, mouse, color, k }) {
      c.globalCompositeOperation = "lighter";
      for (const b of bs) {
        b.a += 0.0015 * dt;
        b.x += Math.cos(b.a) * b.s * dt; b.y += Math.sin(b.a * 0.7) * b.s * dt;
        if (mouse.active) { b.x += (mouse.x - b.x) * 0.0016 * dt; b.y += (mouse.y - b.y) * 0.0016 * dt; }
        if (b.x < -b.r) b.x = w + b.r; if (b.x > w + b.r) b.x = -b.r;
        if (b.y < -b.r) b.y = h + b.r; if (b.y > h + b.r) b.y = -b.r;
        const breathe = 1 + 0.08 * Math.sin(t / 2400 + b.r);
        const g = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * breathe);
        g.addColorStop(0, rgba(color, 0.05 + 0.07 * k));
        g.addColorStop(1, rgba(color, 0));
        c.fillStyle = g;
        c.fillRect(b.x - b.r * 1.2, b.y - b.r * 1.2, b.r * 2.4, b.r * 2.4);
      }
      c.globalCompositeOperation = "source-over";
    },
  };
}

/** Embers: sparks rising and flickering; the cursor blows them sideways. */
function embers(w: number, h: number, k: number): Scene {
  const n = Math.round(25 + 90 * k);
  const spawn = (fresh = false) => ({ x: rand(0, w), y: fresh ? rand(0, h) : h + rand(0, 40), vy: rand(0.3, 1.1), vx: 0, r: rand(0.8, 2.6), life: rand(0, Math.PI * 2) });
  const es = Array.from({ length: n }, () => spawn(true));
  return {
    draw({ c, w, dt, mouse, color, k }) {
      c.globalCompositeOperation = "lighter";
      for (let i = 0; i < es.length; i++) {
        const e = es[i];
        e.life += 0.04 * dt;
        e.vx += Math.sin(e.life * 0.7) * 0.01;
        if (mouse.active) {
          const dx = e.x - mouse.x, dy = e.y - mouse.y, d = Math.hypot(dx, dy);
          if (d < 160 && d > 0) e.vx += (dx / d) * (1 - d / 160) * 0.25;
        }
        e.vx *= 0.96;
        e.x += e.vx * dt; e.y -= e.vy * dt;
        if (e.y < -20 || e.x < -40 || e.x > w + 40) es[i] = spawn();
        const flicker = 0.55 + 0.45 * Math.sin(e.life * 3);
        const g = c.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.r * 4);
        g.addColorStop(0, rgba(color, (0.5 + 0.4 * k) * flicker));
        g.addColorStop(1, rgba(color, 0));
        c.fillStyle = g;
        c.fillRect(e.x - e.r * 4, e.y - e.r * 4, e.r * 8, e.r * 8);
      }
      c.globalCompositeOperation = "source-over";
    },
  };
}

/** Grid ripple: a faint grid; points near the cursor light up and rings ripple out on movement. */
function grid(_w: number, _h: number, _k: number): Scene {
  const rings: { x: number; y: number; r: number }[] = [];
  let last = { x: -1, y: -1 };
  return {
    draw({ c, w, h, dt, mouse, color, k }) {
      const step = 36;
      if (mouse.active && Math.hypot(mouse.x - last.x, mouse.y - last.y) > 90) {
        rings.push({ x: mouse.x, y: mouse.y, r: 0 });
        last = { x: mouse.x, y: mouse.y };
      }
      for (const r of rings) r.r += 2.2 * dt;
      while (rings.length && rings[0].r > 520) rings.shift();
      for (let x = step / 2; x < w; x += step) {
        for (let y = step / 2; y < h; y += step) {
          let glow = 0;
          if (mouse.active) glow = Math.max(0, 1 - Math.hypot(x - mouse.x, y - mouse.y) / 220);
          for (const r of rings) {
            const d = Math.abs(Math.hypot(x - r.x, y - r.y) - r.r);
            if (d < 24) glow = Math.max(glow, (1 - d / 24) * (1 - r.r / 520));
          }
          c.fillStyle = rgba(color, 0.08 + (0.25 + 0.5 * k) * glow);
          const s = 1.2 + 2.2 * glow;
          c.fillRect(x - s / 2, y - s / 2, s, s);
        }
      }
    },
  };
}

/** Aurora: wide soft light bands flowing across the top, bending towards the cursor. */
function aurora(_w: number, _h: number, _k: number): Scene {
  const bands = Array.from({ length: 3 }, (_, i) => ({ phase: rand(0, 6), speed: rand(0.00015, 0.0003), y: 0.18 + i * 0.12, amp: rand(30, 70) }));
  return {
    draw({ c, w, h, t, mouse, color, k }) {
      c.globalCompositeOperation = "lighter";
      for (const b of bands) {
        const base = b.y * h;
        const pull = mouse.active ? (mouse.y - base) * 0.12 : 0;
        c.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const bend = mouse.active ? Math.exp(-(((x - mouse.x) / 260) ** 2)) * pull : 0;
          const y = base + Math.sin(x / 260 + t * b.speed * 6 + b.phase) * b.amp + Math.sin(x / 90 + t * b.speed * 11) * 10 + bend;
          if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        c.lineTo(w, base + 260); c.lineTo(0, base + 260); c.closePath();
        const g = c.createLinearGradient(0, base - 60, 0, base + 260);
        g.addColorStop(0, rgba(color, 0));
        g.addColorStop(0.25, rgba(color, 0.06 + 0.1 * k));
        g.addColorStop(1, rgba(color, 0));
        c.fillStyle = g;
        c.fill();
      }
      c.globalCompositeOperation = "source-over";
    },
  };
}

const SCENES: Record<Exclude<OverlayMode, "off">, (w: number, h: number, k: number) => Scene> = { particles, fog, embers, grid, aurora };

export const prefersReducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function BackgroundOverlay() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [look, setLook] = useState<Appearance>(currentAppearance());
  useEffect(() => onAppearance(setLook), []);
  const { mode, color, intensity } = look.overlay;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || mode === "off" || prefersReducedMotion()) return;
    const c = canvas.getContext("2d");
    if (!c) return;
    const k = intensity / 100;
    const mouse: Mouse = { x: 0, y: 0, active: false };
    let w = 0, h = 0, scene: Scene, raf = 0, last = performance.now();
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene = SCENES[mode](w, h, k);
    };
    const frame = (now: number) => {
      const dt = Math.min(3, (now - last) / 16.7);
      last = now;
      c.clearRect(0, 0, w, h);
      scene.draw({ c, w, h, t: now, dt, mouse, color: rgb(color), k });
      raf = requestAnimationFrame(frame);
    };
    const onMove = (e: MouseEvent) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; };
    const onLeave = () => { mouse.active = false; };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
    };
    resize();
    raf = requestAnimationFrame(frame);
    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", onMove);
    document.addEventListener("mouseleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      c.clearRect(0, 0, w, h);
    };
  }, [mode, color, intensity]);

  if (mode === "off") return null;
  return <canvas ref={ref} className="bg-overlay" aria-hidden="true" />;
}
