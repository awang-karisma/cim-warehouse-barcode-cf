ALTER TABLE stock_count_reference_reports ADD COLUMN source_warehouse TEXT;
ALTER TABLE stock_count_reference_reports ADD COLUMN source_cutoff TEXT;
ALTER TABLE stock_count_reference_reports ADD COLUMN source_unit TEXT;

CREATE TABLE stock_count_reference_reuse (
  line_id INTEGER PRIMARY KEY REFERENCES stock_count_lines(id) ON DELETE CASCADE,
  confirmed_by TEXT NOT NULL,
  evidence TEXT NOT NULL,
  confirmed_unit TEXT NOT NULL,
  confirmed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
