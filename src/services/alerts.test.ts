import { describe, expect, it } from "vitest";
import { REALERT_MS, shouldAlert } from "./alerts";

const entry = { alert: true, targetPrice: 25 };
const now = Date.parse("2026-12-18T21:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();

describe("wishlist alert rule", () => {
  it("alerts at or below target only", () => {
    expect(shouldAlert(entry, 2500, { lastAlertAt: null, lastAlertCents: null }, now)).toBe(true);
    expect(shouldAlert(entry, 2400, { lastAlertAt: null, lastAlertCents: null }, now)).toBe(true);
    expect(shouldAlert(entry, 2501, { lastAlertAt: null, lastAlertCents: null }, now)).toBe(false);
    expect(shouldAlert(entry, null, { lastAlertAt: null, lastAlertCents: null }, now)).toBe(false);
    expect(shouldAlert({ ...entry, alert: false }, 100, { lastAlertAt: null, lastAlertCents: null }, now)).toBe(false);
  });

  it("does not repeat the same price within 12 hours, but reports a new low", () => {
    expect(shouldAlert(entry, 2400, { lastAlertAt: ago(60_000), lastAlertCents: 2400 }, now)).toBe(false);
    expect(shouldAlert(entry, 2300, { lastAlertAt: ago(60_000), lastAlertCents: 2400 }, now)).toBe(true);
    expect(shouldAlert(entry, 2400, { lastAlertAt: ago(REALERT_MS + 1), lastAlertCents: 2400 }, now)).toBe(true);
  });
});
