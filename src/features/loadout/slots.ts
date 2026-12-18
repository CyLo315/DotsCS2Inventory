// CS2 loadout slots per side. Each slot accepts the weapons CS2 lets you equip there.
export type Side = "T" | "CT";

export type Slot = {
  id: string;
  group: "Starting pistol" | "Pistols" | "Mid-tier" | "Rifles" | "Melee" | "Gloves";
  label: string;
  /** Weapon ids allowed, or a category for knife/gloves slots. */
  weapons?: string[];
  category?: "Knives" | "Gloves";
};

const W = (ids: string) => ids.split(" ").map((i) => `weapon_${i}`);

export const SLOTS: Record<Side, Slot[]> = {
  T: [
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
  ],
  CT: [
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
  ],
};

export const GROUPS: Slot["group"][] = ["Starting pistol", "Pistols", "Mid-tier", "Rifles", "Melee", "Gloves"];
