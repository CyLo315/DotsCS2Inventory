-- 0003: optional per-slot budgets for the Loadout Studio.
CREATE TABLE loadout_slot_budgets (
  loadout_id   INTEGER NOT NULL REFERENCES loadouts (id) ON DELETE CASCADE,
  slot_id      TEXT NOT NULL,
  budget_cents INTEGER NOT NULL CHECK (budget_cents >= 0),
  PRIMARY KEY (loadout_id, slot_id)
);
