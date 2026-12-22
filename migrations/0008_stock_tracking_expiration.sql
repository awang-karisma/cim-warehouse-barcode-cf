ALTER TABLE stock_count_lines ADD COLUMN expiration_required INTEGER CHECK (expiration_required IN (0, 1));
ALTER TABLE stock_count_tracking_entries ADD COLUMN expiration_date TEXT;
CREATE TABLE stock_count_expiration_entries (
  line_id INTEGER NOT NULL REFERENCES stock_count_lines(id) ON DELETE CASCADE,
  expiration_date TEXT NOT NULL,
  quantity_micros INTEGER NOT NULL CHECK (quantity_micros > 0),
  PRIMARY KEY (line_id, expiration_date)
);
