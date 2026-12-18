-- 0002: real Steam data. Full mapped item JSON in the inventory cache, and removal of the
-- simulated Phase 3 test data (sample account, loadout picks that referenced sample items).

ALTER TABLE inventory_items ADD COLUMN item_json TEXT;

DELETE FROM accounts WHERE is_sample = 1;
DELETE FROM loadout_slots;
UPDATE loadouts SET initialized = 0;
UPDATE discord_prompt_state SET status = 'pending' WHERE NOT EXISTS (SELECT 1 FROM accounts);
