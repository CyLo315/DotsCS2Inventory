-- 0001: initial schema for DotsCS2Inventory.

CREATE TABLE accounts (
  steamid64     TEXT PRIMARY KEY,
  persona       TEXT NOT NULL,
  avatar_url    TEXT,
  is_sample     INTEGER NOT NULL DEFAULT 0,
  signed_in_at  TEXT NOT NULL,
  signed_out_at TEXT
);

CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE item_catalog (
  id               TEXT PRIMARY KEY,
  kind             TEXT NOT NULL CHECK (kind IN ('skin', 'sticker', 'collection')),
  name             TEXT NOT NULL,
  market_hash_name TEXT,
  weapon_id        TEXT,
  weapon_name      TEXT,
  category         TEXT,
  pattern          TEXT,
  rarity_name      TEXT,
  rarity_color     TEXT,
  min_float        REAL,
  max_float        REAL,
  stattrak         INTEGER NOT NULL DEFAULT 0,
  souvenir         INTEGER NOT NULL DEFAULT 0,
  team             TEXT,
  sticker_type     TEXT,
  effect           TEXT,
  tournament       TEXT,
  image            TEXT,
  updated_at       TEXT NOT NULL
);
CREATE INDEX idx_catalog_kind_name ON item_catalog (kind, name);
CREATE INDEX idx_catalog_weapon ON item_catalog (weapon_id);

CREATE TABLE inventory_snapshots (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  steamid64  TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  item_count INTEGER NOT NULL,
  source     TEXT NOT NULL
);
CREATE INDEX idx_snapshots_account ON inventory_snapshots (steamid64, fetched_at);

CREATE TABLE inventory_items (
  snapshot_id      INTEGER NOT NULL REFERENCES inventory_snapshots (id) ON DELETE CASCADE,
  asset_id         TEXT NOT NULL,
  steamid64        TEXT NOT NULL,
  catalog_id       TEXT,
  market_hash_name TEXT NOT NULL,
  wear             TEXT,
  float_value      REAL,
  paint_seed       INTEGER,
  stattrak         INTEGER NOT NULL DEFAULT 0,
  tradable_after   TEXT,
  inspect_link     TEXT,
  stickers_json    TEXT,
  PRIMARY KEY (snapshot_id, asset_id)
);

CREATE TABLE prices (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  market_hash_name TEXT NOT NULL,
  source           TEXT NOT NULL CHECK (source IN ('steam', 'csfloat')),
  price_type       TEXT NOT NULL,
  currency         TEXT NOT NULL,
  amount_cents     INTEGER NOT NULL CHECK (amount_cents >= 0),
  retrieved_at     TEXT NOT NULL,
  is_live          INTEGER NOT NULL
);
CREATE INDEX idx_prices_lookup ON prices (market_hash_name, source, retrieved_at);

CREATE TABLE loadouts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  budget_cents INTEGER NOT NULL DEFAULT 150000,
  initialized  INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE TABLE loadout_slots (
  loadout_id INTEGER NOT NULL REFERENCES loadouts (id) ON DELETE CASCADE,
  slot_id    TEXT NOT NULL,
  owned      INTEGER NOT NULL,
  asset_id   TEXT,
  catalog_id TEXT,
  PRIMARY KEY (loadout_id, slot_id),
  CHECK ((owned = 1 AND asset_id IS NOT NULL) OR (owned = 0 AND catalog_id IS NOT NULL))
);

CREATE TABLE wishlists (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE wishlist_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  wishlist_id  INTEGER NOT NULL REFERENCES wishlists (id) ON DELETE CASCADE,
  catalog_id   TEXT NOT NULL,
  wear         TEXT NOT NULL,
  skin_json    TEXT NOT NULL,
  target_cents INTEGER NOT NULL CHECK (target_cents >= 0),
  float_min    REAL,
  float_max    REAL,
  paint_seed   INTEGER,
  alert        INTEGER NOT NULL DEFAULT 1,
  added_at     TEXT NOT NULL,
  UNIQUE (wishlist_id, catalog_id, wear)
);

CREATE TABLE sticker_crafts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  catalog_id TEXT NOT NULL,
  slots_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE discord_prompt_state (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  status     TEXT NOT NULL CHECK (status IN ('pending', 'later', 'joined', 'dismissed')),
  updated_at TEXT NOT NULL
);

INSERT INTO loadouts (name, created_at, updated_at) VALUES ('Main', datetime('now'), datetime('now'));
INSERT INTO wishlists (name, created_at) VALUES ('Wishlist', datetime('now'));
INSERT INTO discord_prompt_state (id, status, updated_at) VALUES (1, 'pending', datetime('now'));
