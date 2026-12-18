-- 0004: real prices. Weapon/paint indices for CSFloat searches, 24 h volume for Steam prices.
ALTER TABLE item_catalog ADD COLUMN def_index INTEGER;
ALTER TABLE item_catalog ADD COLUMN paint_index INTEGER;
ALTER TABLE prices ADD COLUMN volume INTEGER;
-- Re-download the catalogue on next start so the new columns get filled.
DELETE FROM settings WHERE key = 'catalog_synced_at';
