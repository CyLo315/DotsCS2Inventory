-- 0005: colour palettes of skin images for the matching engine.
CREATE TABLE palettes (
  skin_id     TEXT PRIMARY KEY,
  version     INTEGER NOT NULL,
  colors_json TEXT NOT NULL,
  analysed_at TEXT NOT NULL
);
