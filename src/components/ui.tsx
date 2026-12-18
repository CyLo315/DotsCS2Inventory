// Small reusable building blocks.
import { useEffect, useState, type ReactNode } from "react";
import type { AppliedSticker, Price, Rarity } from "../services/types";
import { priceLabel, priceTooltip, timeAgo } from "../services/format";
import { Icon } from "./Icon";
import { isTauri } from "../services/backend";

export function SampleBadge({ label = "Sample data" }: { label?: string }) {
  return (
    <span className="sample-badge" title="Simulated data for the prototype. No prices or items here are real.">
      <Icon name="info" size={13} />
      {label}
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  sample = !isTauri(),
  actions,
}: {
  title: string;
  subtitle?: string;
  sample?: boolean;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <div className="page-title-row">
          <h1>{title}</h1>
          {sample && <SampleBadge />}
        </div>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

/** Weapon artwork with a rarity glow and a neutral fallback if the image cannot load. */
export function ItemArt({ src, alt, rarity, size = "md" }: { src: string; alt: string; rarity?: Rarity; size?: "sm" | "md" | "lg" | "xl" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <div className={`item-art item-art--${size}`} style={{ ["--rarity" as string]: rarity?.color ?? "#5b6470" }}>
      {failed ? (
        <div className="item-art__fallback">{alt.split(" | ")[0]}</div>
      ) : (
        <img src={src} alt={alt} loading="lazy" draggable={false} onError={() => setFailed(true)} />
      )}
    </div>
  );
}

export function RarityTag({ rarity }: { rarity: Rarity }) {
  return (
    <span className="rarity-tag" style={{ ["--rarity" as string]: rarity.color }}>
      {rarity.name}
    </span>
  );
}

export function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "warn" | "st" | "ok" }) {
  return <span className={`tag tag--${tone}`}>{children}</span>;
}

/** Price with its source, type, currency, age and freshness always visible. */
export function PriceTag({ price, compact = false, missing = "No price yet" }: { price: Price | null; compact?: boolean; missing?: string }) {
  if (!price) {
    return <span className={`price price--none ${compact ? "price--compact" : ""}`} title="No market price loaded for this item yet">{missing}</span>;
  }
  if (compact) {
    return (
      <span className="price price--compact" title={priceTooltip(price)}>
        <span className="price__amount">{priceLabel(price)}</span>
        <span className="price__line">
          <span className="price__src">{price.source === "CSFloat" ? "CSFloat" : "Steam"}</span>
          {price.isSample && <span className="price__sample-tag">sample</span>}
        </span>
      </span>
    );
  }
  return (
    <div className="price" title={priceTooltip(price)}>
      <div className="price__amount">{priceLabel(price)}</div>
      <div className="price__meta">
        <span className="price__source">{price.source}</span>
        <span>{price.priceType}</span>
        <span>{price.currency}</span>
        <span>{timeAgo(price.fetchedAt)}</span>
        <span className={`fresh fresh--${price.freshness}`}>{price.freshness}</span>
        {price.isSample && <span className="price__sample">sample</span>}
      </div>
    </div>
  );
}

export function FloatBar({ value, min = 0, max = 1 }: { value: number; min?: number; max?: number }) {
  const zones = [0.07, 0.15, 0.38, 0.45, 1];
  let prev = 0;
  return (
    <div className="float-bar" title={`Float ${value.toFixed(8)} (skin range ${min}–${max})`}>
      <div className="float-bar__track">
        {zones.map((z, i) => {
          const w = (z - prev) * 100;
          prev = z;
          return <span key={i} className={`float-bar__zone float-bar__zone--${i}`} style={{ width: `${w}%` }} />;
        })}
        <span className="float-bar__cap" style={{ left: 0, width: `${min * 100}%` }} />
        <span className="float-bar__cap" style={{ left: `${max * 100}%`, right: 0 }} />
        <span className="float-bar__marker" style={{ left: `${value * 100}%` }} />
      </div>
      <div className="float-bar__labels">
        {[["FN", 0.07], ["MW", 0.08], ["FT", 0.23], ["WW", 0.07], ["BS", 0.55]].map(([l, w]) => (
          <span key={l as string} style={{ width: `${(w as number) * 100}%` }} title={l === "FN" ? "Factory New 0–0.07" : l === "MW" ? "Minimal Wear 0.07–0.15" : l === "FT" ? "Field-Tested 0.15–0.38" : l === "WW" ? "Well-Worn 0.38–0.45" : "Battle-Scarred 0.45–1"}>{l}</span>
        ))}
      </div>
      <div className="float-bar__value">{value.toFixed(8)}</div>
    </div>
  );
}

function StickerIcon({ name, image, size }: { name: string; image: string; size: number }) {
  const [failed, setFailed] = useState(!image);
  if (failed) {
    return <span className="sticker-missing" title={name} style={{ width: size, height: size }}>{name.replace(/^(Sticker|Patch|Charm) | /, "").slice(0, 2)}</span>;
  }
  return <img src={image} alt={name} title={name} width={size} height={size} loading="lazy" onError={() => setFailed(true)} />;
}

export function StickerRow({ stickers, size = 28 }: { stickers: AppliedSticker[]; size?: number }) {
  if (!stickers.length) return null;
  return (
    <div className="sticker-row">
      {stickers.map((s) => (
        <StickerIcon key={s.slot} name={s.sticker.name} image={s.sticker.image} size={size} />
      ))}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} className={o.value === value ? "is-active" : ""} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="search-input">
      <Icon name="search" size={16} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {value && (
        <button className="icon-btn" onClick={() => onChange("")} aria-label="Clear search">
          <Icon name="close" size={14} />
        </button>
      )}
    </label>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className={`modal ${wide ? "modal--wide" : ""}`} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="modal__head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="modal__body">{children}</div>
      </div>
    </div>
  );
}

export function Sparkline({ points, width = 320, height = 90 }: { points: number[]; width?: number; height?: number }) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * width, height - 6 - ((p - min) / span) * (height - 12)]);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  const up = points[points.length - 1] >= points[0];
  return (
    <svg className={`sparkline ${up ? "is-up" : "is-down"}`} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" width="100%" height={height}>
      <path className="sparkline__area" d={area} />
      <path className="sparkline__line" d={line} />
    </svg>
  );
}

export function Loading({ label = "Loading sample data…" }: { label?: string }) {
  return (
    <div className="loading">
      <span className="spinner" />
      {label}
    </div>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {hint && <span>{hint}</span>}
    </div>
  );
}

export function Avatar({ url, initial, large }: { url?: string | null; initial: string; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`avatar ${large ? "avatar--lg" : ""}`}>
      {url && !failed ? <img src={url} alt="" onError={() => setFailed(true)} /> : initial}
    </span>
  );
}

/** Explains where a float value came from. */
export function floatSourceLabel(source: string | null) {
  switch (source) {
    case "steam": return "From Steam inventory data";
    case "inspect": return "Decoded from the inspect link";
    case "sample": return "Sample value";
    default: return "Not available for this item";
  }
}
