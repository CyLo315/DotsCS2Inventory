-- 0008: allow Skinport prices. SQLite cannot change a CHECK constraint, so the table is rebuilt with every row kept.
CREATE TABLE prices_new (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  market_hash_name TEXT NOT NULL,
  source           TEXT NOT NULL CHECK (source IN ('steam', 'csfloat', 'skinport')),
  price_type       TEXT NOT NULL,
  currency         TEXT NOT NULL,
  amount_cents     INTEGER NOT NULL CHECK (amount_cents >= 0),
  retrieved_at     TEXT NOT NULL,
  is_live          INTEGER NOT NULL,
  volume           INTEGER
);
INSERT INTO prices_new (id, market_hash_name, source, price_type, currency, amount_cents, retrieved_at, is_live, volume)
  SELECT id, market_hash_name, source, price_type, currency, amount_cents, retrieved_at, is_live, volume FROM prices;
DROP TABLE prices;
ALTER TABLE prices_new RENAME TO prices;
CREATE INDEX idx_prices_lookup ON prices (market_hash_name, source, retrieved_at);
