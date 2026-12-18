-- 0006: wishlist alert bookkeeping (so the same price is not notified twice).
ALTER TABLE wishlist_items ADD COLUMN last_alert_at TEXT;
ALTER TABLE wishlist_items ADD COLUMN last_alert_cents INTEGER;
