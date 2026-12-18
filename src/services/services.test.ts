import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));

import { catalogService, craftService, loadoutService, secretsService, sessionService, wishlistService } from "./index";
import { BackendError } from "./backend";
import { sampleSkins } from "../mocks/catalog";
import type { WishlistEntry } from "./types";

const tauriWindow = window as unknown as Record<string, unknown>;
const enterTauri = () => (tauriWindow.__TAURI_INTERNALS__ = {});
const leaveTauri = () => delete tauriWindow.__TAURI_INTERNALS__;

const ak = sampleSkins.find((s) => s.name === "AK-47 | Redline")!;
const wish = (id: string): WishlistEntry => ({
  id,
  skin: ak,
  wear: "Field-Tested",
  targetPrice: 25.5,
  currentPrice: { amount: 28, currency: "USD", source: "CSFloat", priceType: "lowest listing", fetchedAt: "2026-12-18T00:00:00Z", freshness: "cached", isSample: true },
  alert: true,
  addedAt: "2026-12-18T00:00:00Z",
});

beforeEach(() => {
  invoke.mockReset();
  localStorage.clear();
  leaveTauri();
});
afterEach(leaveTauri);

describe("browser fallback (no Tauri)", () => {
  it("serves the sample catalogue", async () => {
    const r = await catalogService.getSkins();
    expect(r.origin).toBe("sample");
    expect(r.data.length).toBeGreaterThan(10);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("persists loadout picks in localStorage", async () => {
    expect((await loadoutService.get()).initialized).toBe(false);
    await loadoutService.setSlot("t-r2", { kind: "market", skinId: ak.id });
    await loadoutService.setBudget(250000);
    const l = await loadoutService.get();
    expect(l.picks["t-r2"]).toEqual({ kind: "market", skinId: ak.id });
    expect(l.budgetCents).toBe(250000);
    await loadoutService.setSlot("t-r2", null);
    expect((await loadoutService.get()).picks["t-r2"]).toBeUndefined();
  });

  it("ignores duplicate wishlist entries and supports update/remove", async () => {
    const before = (await wishlistService.getWishlist()).data.length;
    expect(await wishlistService.add(wish("w1"))).toBe(true);
    expect(await wishlistService.add(wish("w2"))).toBe(false);
    await wishlistService.update("w1", 20, false);
    let list = (await wishlistService.getWishlist()).data;
    expect(list.length).toBe(before + 1);
    expect(list.find((e) => e.id === "w1")).toMatchObject({ targetPrice: 20, alert: false });
    await wishlistService.remove("w1");
    list = (await wishlistService.getWishlist()).data;
    expect(list.length).toBe(before);
  });

  it("keeps session and onboarding state", async () => {
    expect((await sessionService.get()).profile).toBeNull();
    await sessionService.signIn();
    await sessionService.setDiscord("later");
    const s = await sessionService.get();
    expect(s.profile?.isSample).toBe(true);
    expect(s.discord).toBe("later");
    await sessionService.signOut();
    expect((await sessionService.get()).profile).toBeNull();
  });

  it("reports secrets as unavailable", async () => {
    expect(await secretsService.status()).toEqual({ csfloatApiKey: false, steamWebApiKey: false, available: false });
    await expect(secretsService.set("csfloat_api_key", "abcdefgh1234")).rejects.toThrow();
  });

  it("saves and deletes crafts", async () => {
    const id = await craftService.save({ name: "Crown AK", catalogId: ak.id, slots: [{ slot: 0, stickerId: "st-1", scrape: 0 }] });
    expect((await craftService.list()).map((c) => c.name)).toEqual(["Crown AK"]);
    await craftService.remove(id);
    expect(await craftService.list()).toEqual([]);
  });
});

describe("desktop app (Tauri commands)", () => {
  beforeEach(enterTauri);

  it("maps the Rust session into a profile", async () => {
    invoke.mockResolvedValueOnce({
      account: { steamid64: "7656119", persona: "dots", avatarUrl: null, isSample: true, signedInAt: "2026-12-18T00:00:00Z" },
      discord: "joined",
      currency: "EUR",
    });
    const s = await sessionService.get();
    expect(invoke).toHaveBeenCalledWith("session_get", undefined);
    expect(s).toMatchObject({ discord: "joined", currency: "EUR", profile: { steamId: "7656119", avatarInitial: "D", isSample: true } });
  });

  it("signs in through Steam OpenID in Rust and can cancel", async () => {
    invoke.mockResolvedValueOnce({ steamid64: "76561190000000001", persona: "Dots", avatarUrl: "https://avatars.steamstatic.com/a_full.jpg", isSample: false, signedInAt: "x" });
    const p = await sessionService.signIn();
    expect(invoke).toHaveBeenCalledWith("auth_steam_start", undefined);
    expect(p).toMatchObject({ steamId: "76561190000000001", isSample: false, avatarUrl: "https://avatars.steamstatic.com/a_full.jpg" });
    invoke.mockResolvedValueOnce(undefined);
    await sessionService.cancelSignIn();
    expect(invoke).toHaveBeenLastCalledWith("auth_steam_cancel", undefined);
  });

  it("sends keys to Rust and only reads back set/not set", async () => {
    invoke.mockResolvedValueOnce(true).mockResolvedValueOnce({ csfloatApiKey: true, steamWebApiKey: false });
    expect(await secretsService.set("csfloat_api_key", "abcdefgh1234")).toBe(true);
    expect(invoke).toHaveBeenNthCalledWith(1, "secret_set", { name: "csfloat_api_key", value: "abcdefgh1234" });
    expect(await secretsService.status()).toEqual({ csfloatApiKey: true, steamWebApiKey: false, available: true });
  });

  it("turns Rust errors into BackendError with a code", async () => {
    invoke.mockRejectedValueOnce({ code: "invalid_input", message: "The key must be 8 to 256 characters long" });
    const err = await secretsService.set("csfloat_api_key", "x").catch((e) => e);
    expect(err).toBeInstanceOf(BackendError);
    expect(err.code).toBe("invalid_input");
  });

  it("uses the synced catalogue, or sample data while it is empty", async () => {
    invoke.mockResolvedValueOnce([ak]);
    expect((await catalogService.getSkins()).origin).toBe("live");
    invoke.mockResolvedValueOnce([]);
    const fallback = await catalogService.getSkins();
    expect(fallback.origin).toBe("sample");
    expect(fallback.data.length).toBeGreaterThan(10);
  });

  it("converts loadout slots and budget", async () => {
    invoke.mockResolvedValueOnce({ id: 1, name: "Main", budgetCents: 99900, initialized: true, slots: [{ slotId: "ct-r1", pick: { kind: "owned", assetId: "a1" } }] });
    const l = await loadoutService.setSlot("ct-r1", { kind: "owned", assetId: "a1" });
    expect(invoke).toHaveBeenCalledWith("loadout_set_slot", { slotId: "ct-r1", pick: { kind: "owned", assetId: "a1" } });
    expect(l).toEqual({ budgetCents: 99900, initialized: true, picks: { "ct-r1": { kind: "owned", assetId: "a1" } } });
    invoke.mockResolvedValueOnce(undefined);
    await loadoutService.setBudget(1234.4);
    expect(invoke).toHaveBeenLastCalledWith("loadout_set_budget", { budgetCents: 1234 });
  });

  it("stores wishlist targets in cents and attaches a sample price", async () => {
    invoke.mockResolvedValueOnce(true);
    await wishlistService.add(wish("x"));
    expect(invoke).toHaveBeenCalledWith("wishlist_add", { item: expect.objectContaining({ catalogId: ak.id, targetCents: 2550, wear: "Field-Tested" }) });
    invoke.mockResolvedValueOnce([{ id: 7, catalogId: ak.id, wear: "Field-Tested", skin: ak, targetCents: 2550, floatMin: null, floatMax: null, paintSeed: null, alert: true, addedAt: "x" }]);
    const [entry] = (await wishlistService.getWishlist()).data;
    expect(entry).toMatchObject({ id: "7", targetPrice: 25.5 });
    expect(entry.currentPrice.isSample).toBe(true);
  });
});
