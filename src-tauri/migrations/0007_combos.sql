-- 0007: Doppler / Gamma Doppler phase per catalogue skin, and saved knife + glove combos.
ALTER TABLE item_catalog ADD COLUMN phase TEXT;
-- Re-download the catalogue on next start so existing installs get the phases.
DELETE FROM settings WHERE key = 'catalog_synced_at';

CREATE TABLE combos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  knife_id    TEXT NOT NULL,
  knife_float REAL NOT NULL,
  knife_seed  INTEGER NOT NULL,
  glove_id    TEXT NOT NULL,
  glove_float REAL NOT NULL,
  glove_seed  INTEGER NOT NULL,
  created_at  TEXT NOT NULL
);
