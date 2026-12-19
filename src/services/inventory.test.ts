import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));

import { baseName, inventoryService, toInventoryItem } from "./inventory";
import { BackendError } from "./backend";
import { sampleSkins } from "../mocks/catalog";
import type { SteamItem } from "./types";

const tauriWindow = window as unknown as Record<string, unknown>;
const redline = sampleSkins.find((s) => s.name === "AK-47 | Redline")!;

const steamItem = (over: Partial<SteamItem> = {}): SteamItem => ({
  assetId: "30000000001",
  classId: "101",
  name: "StatTrak™ AK-47 | Redline",
  marketHashName: "StatTrak™ AK-47 | Redline (Field-Tested)",
  itemType: "StatTrak™ Classified Rifle",
  typeTag: "Rifle",
  weapon: "AK-47",
  exterior: "Field-Tested",
  rarity: { name: "Classified", color: "#d32ce6" },
  quality: "StatTrak™",
  stattrak: true,
  souvenir: false,
  image: "https://community.akamai.steamstatic.com/economy/image/abc",
  tradable: true,
  marketable: true,
  stickers: [{ name: "Crown (Foil)", image: "https://steamcdn-a.akamaihd.net/crown.png", kind: "sticker" }],
  inspectLink: "steam://run/730//+csgo_econ_action_preview%20ABC",
  float: 0.2134,
  paintSeed: 661,
  paintIndex: 282,
  floatSource: "steam",
  kills: null,
  nameTag: "Red Dot",
  catalog: redline,
  ...over,
});

beforeEach(() => {
  invoke.mockReset();
  inventoryService.reset();
  delete tauriWindow.__TAURI_INTERNALS__;
});

describe("toInventoryItem", () => {
  it("uses the catalogue skin but Steam's own image", () => {
    const i = toInventoryItem(steamItem());
    expect(i.skin.id).toBe(redline.id);
    expect(i.skin.weaponId).toBe("weapon_ak47");
    expect(i.skin.image).toBe("https://community.akamai.steamstatic.com/economy/image/abc");
    expect(i).toMatchObject({ wear: "Field-Tested", float: 0.2134, floatSource: "steam", paintSeed: 661, stattrak: true, nameTag: "Red Dot" });
    expect(i.stickers[0].sticker).toMatchObject({ name: "Sticker | Crown (Foil)", image: "https://steamcdn-a.akamaihd.net/crown.png" });
  });

  it("builds a skin for items without a catalogue match", () => {
    const i = toInventoryItem(
      steamItem({ catalog: null, name: "Revolution Case", marketHashName: "Revolution Case", typeTag: "Container", weapon: null, exterior: null, float: null, floatSource: null, paintSeed: null, stickers: [], stattrak: false }),
    );
    expect(i.skin).toMatchObject({ id: "steam-101", name: "Revolution Case", category: "Other", weaponId: "" });
    expect(i.wear).toBeNull();
    expect(i.float).toBeNull();
  });

  it("maps weapon types to categories", () => {
    const knife = toInventoryItem(steamItem({ catalog: null, typeTag: "Knife", marketHashName: "★ Karambit" }));
    expect(knife.skin.category).toBe("Knives");
  });

  it("starts without prices instead of inventing them", () => {
    expect(toInventoryItem(steamItem()).prices).toEqual({ steam: null, steamMedian: null, csfloat: null, skinport: null });
  });

  it("strips quality and exterior from names", () => {
    expect(baseName("StatTrak™ AK-47 | Redline (Field-Tested)")).toBe("AK-47 | Redline");
    expect(baseName("Souvenir AWP | Dragon Lore (Factory New)")).toBe("AWP | Dragon Lore");
    expect(baseName("Sticker | Crown (Foil)")).toBe("Sticker | Crown (Foil)");
  });
});

describe("inventoryService", () => {
  it("serves sample items in a plain browser", async () => {
    const s = await inventoryService.snapshot();
    expect(s.origin).toBe("sample");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("uses the cache, then loads from Steam only when nothing is cached", async () => {
    tauriWindow.__TAURI_INTERNALS__ = {};
    invoke
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ steamid64: "76561190000000001", fetchedAt: "2026-12-18T18:00:00Z", totalCount: 1, items: [steamItem()] })
      .mockResolvedValueOnce([
        { marketHashName: "StatTrak™ AK-47 | Redline (Field-Tested)", source: "steam", priceType: "lowest listing", currency: "USD", amountCents: 2831, retrievedAt: "2026-12-18T18:00:00Z", volume: 84 },
        { marketHashName: "StatTrak™ AK-47 | Redline (Field-Tested)", source: "csfloat", priceType: "lowest listing", currency: "USD", amountCents: 2500, retrievedAt: "2026-12-18T18:00:00Z", volume: null },
      ]);
    const s = await inventoryService.snapshot();
    expect(invoke.mock.calls.map((c) => c[0])).toEqual(["inventory_get", "inventory_refresh", "prices_cached"]);
    expect(s).toMatchObject({ origin: "live", totalCount: 1, fetchedAt: "2026-12-18T18:00:00Z" });
    expect(s.items[0].prices.steam).toMatchObject({ amount: 28.31, source: "Steam Market", isSample: false, volume: 84 });
    expect(s.items[0].prices.csfloat).toMatchObject({ amount: 25, source: "CSFloat", currency: "USD" });
    // A second screen reuses the same snapshot.
    await inventoryService.getInventory();
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it("passes Rust error codes through, e.g. a private inventory", async () => {
    tauriWindow.__TAURI_INTERNALS__ = {};
    invoke.mockResolvedValueOnce(null).mockRejectedValueOnce({ code: "inventory_private", message: "This Steam inventory is private." });
    const err = await inventoryService.snapshot().catch((e) => e);
    expect(err).toBeInstanceOf(BackendError);
    expect(err.code).toBe("inventory_private");
    // A failed load is not cached; the next call tries again.
    invoke.mockResolvedValueOnce({ steamid64: "x", fetchedAt: "t", totalCount: 0, items: [] }).mockResolvedValueOnce([]);
    expect((await inventoryService.snapshot()).items).toEqual([]);
  });
});
