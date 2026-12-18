import type { Currency, Price } from "./types";

const SYMBOLS: Record<Currency, string> = { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", AUD: "A$" };

export function formatMoney(amount: number, currency: Currency = "USD") {
  const digits = amount >= 1000 ? 0 : 2;
  return `${SYMBOLS[currency]}${amount.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function formatPrice(p: Price) {
  return formatMoney(p.amount, p.currency);
}

export function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

/** Splits "★ Karambit | Doppler" into weapon and finish for two-line labels. */
export function splitName(name: string) {
  const [weapon, finish] = name.split(" | ");
  return { weapon: weapon ?? name, finish: finish ?? "" };
}
