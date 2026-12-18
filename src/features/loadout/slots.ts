// CS2 loadout rules per side. Each slot accepts the weapons CS2 lets you equip there.
// Side-exclusive weapons only appear on their side; shared weapons appear on both.
import type { CatalogSkin, InventoryItem } from "../../services/types";

export type Side = "T" | "CT";

export type SlotGroup = "Starting pistol" | "Pistols" | "Mid-tier" | "Rifles" | "Melee" | "Gloves" | "Agent";

export type Slot = {
  id: string;
  side: Side;
  group: SlotGroup;
  label: string;
  /** Weapon ids allowed, or a category / agent slot. */
  weapons?: string[];
  category?: "Knives" | "Gloves";
  agent?: boolean;
};

const W = (ids: string) => ids.split(" ").map((i) => `weapon_${i}`);

function side(s: Side, defs: Omit<Slot, "side">[]): Slot[] {
  return defs.map((d) => ({ ...d, side: s }));
}

export const SLOTS: Record<Side, Slot[]> = {
  T: side("T", [
    { id: "t-start", group: "Starting pistol", label: "Glock-18", weapons: W("glock") },
    { id: "t-p2", group: "Pistols", label: "Dual Berettas", weapons: W("elite") },
    { id: "t-p3", group: "Pistols", label: "P250", weapons: W("p250") },
    { id: "t-p4", group: "Pistols", label: "Tec-9 / CZ75-Auto", weapons: W("tec9 cz75a") },
    { id: "t-p5", group: "Pistols", label: "Desert Eagle / R8", weapons: W("deagle revolver") },
    { id: "t-m1", group: "Mid-tier", label: "MAC-10", weapons: W("mac10") },
    { id: "t-m2", group: "Mid-tier", label: "MP7 / MP5-SD", weapons: W("mp7 mp5sd") },
    { id: "t-m3", group: "Mid-tier", label: "UMP-45", weapons: W("ump45") },
    { id: "t-m4", group: "Mid-tier", label: "P90 / PP-Bizon", weapons: W("p90 bizon") },
    { id: "t-m5", group: "Mid-tier", label: "Shotgun / Machine gun", weapons: W("nova xm1014 sawedoff m249 negev") },
    { id: "t-r1", group: "Rifles", label: "Galil AR", weapons: W("galilar") },
    { id: "t-r2", group: "Rifles", label: "AK-47", weapons: W("ak47") },
    { id: "t-r3", group: "Rifles", label: "SSG 08", weapons: W("ssg08") },
    { id: "t-r4", group: "Rifles", label: "SG 553", weapons: W("sg556") },
    { id: "t-r5", group: "Rifles", label: "AWP / G3SG1", weapons: W("awp g3sg1") },
    { id: "t-knife", group: "Melee", label: "Knife", category: "Knives" },
    { id: "t-gloves", group: "Gloves", label: "Gloves", category: "Gloves" },
    { id: "t-agent", group: "Agent", label: "Agent (optional)", agent: true },
  ]),
  CT: side("CT", [
    { id: "ct-start", group: "Starting pistol", label: "USP-S / P2000", weapons: W("usp_silencer hkp2000") },
    { id: "ct-p2", group: "Pistols", label: "Dual Berettas", weapons: W("elite") },
    { id: "ct-p3", group: "Pistols", label: "P250", weapons: W("p250") },
    { id: "ct-p4", group: "Pistols", label: "Five-SeveN / CZ75-Auto", weapons: W("fiveseven cz75a") },
    { id: "ct-p5", group: "Pistols", label: "Desert Eagle / R8", weapons: W("deagle revolver") },
    { id: "ct-m1", group: "Mid-tier", label: "MP9", weapons: W("mp9") },
    { id: "ct-m2", group: "Mid-tier", label: "MP7 / MP5-SD", weapons: W("mp7 mp5sd") },
    { id: "ct-m3", group: "Mid-tier", label: "UMP-45", weapons: W("ump45") },
    { id: "ct-m4", group: "Mid-tier", label: "P90 / PP-Bizon", weapons: W("p90 bizon") },
    { id: "ct-m5", group: "Mid-tier", label: "Shotgun / Machine gun", weapons: W("nova xm1014 mag7 m249 negev") },
    { id: "ct-r1", group: "Rifles", label: "FAMAS", weapons: W("famas") },
    { id: "ct-r2", group: "Rifles", label: "M4A4 / M4A1-S", weapons: W("m4a1 m4a1_silencer") },
    { id: "ct-r3", group: "Rifles", label: "SSG 08", weapons: W("ssg08") },
    { id: "ct-r4", group: "Rifles", label: "AUG", weapons: W("aug") },
    { id: "ct-r5", group: "Rifles", label: "AWP / SCAR-20", weapons: W("awp scar20") },
    { id: "ct-knife", group: "Melee", label: "Knife", category: "Knives" },
    { id: "ct-gloves", group: "Gloves", label: "Gloves", category: "Gloves" },
    { id: "ct-agent", group: "Agent", label: "Agent (optional)", agent: true },
  ]),
};

export const GROUPS: SlotGroup[] = ["Starting pistol", "Pistols", "Mid-tier", "Rifles", "Melee", "Gloves", "Agent"];

export const ALL_SLOTS: Slot[] = [...SLOTS.T, ...SLOTS.CT];

export const slotById = (id: string) => ALL_SLOTS.find((s) => s.id === id);

/** Which sides a weapon can be used on, derived from the slot table. */
export function weaponSides(weaponId: string): Side[] {
  return (["T", "CT"] as Side[]).filter((s) => SLOTS[s].some((slot) => slot.weapons?.includes(weaponId)));
}

/** Whether a catalogue skin can go into a slot. */
export function skinFits(slot: Slot, skin: CatalogSkin): boolean {
  if (slot.agent) return false;
  if (slot.category) return skin.category === slot.category;
  return !!slot.weapons?.includes(skin.weaponId);
}

const AGENT_TEAM: Record<Side, string> = { T: "Terrorist", CT: "Counter-Terrorist" };

export const isAgent = (item: InventoryItem) => /\bAgent$/.test(item.itemType);

/** Whether an owned item can go into a slot (agents must match the side when Steam tells us the team). */
export function itemFits(slot: Slot, item: InventoryItem): boolean {
  if (slot.agent) return isAgent(item) && (!item.team || item.team === AGENT_TEAM[slot.side]);
  return skinFits(slot, item.skin);
}
