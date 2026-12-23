ALTER TABLE stock_count_lines ADD COLUMN snapshot_tracking_type TEXT
    CHECK (snapshot_tracking_type IS NULL OR snapshot_tracking_type IN ('unknown', 'none', 'lot', 'serial'));
ALTER TABLE stock_count_lines ADD COLUMN snapshot_expiration_required INTEGER
    CHECK (snapshot_expiration_required IS NULL OR snapshot_expiration_required IN (0, 1));
CREATE TABLE stock_count_reference_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
    source_filename TEXT NOT NULL,
    item_code TEXT,
    item_name TEXT NOT NULL,
    identity_source TEXT NOT NULL CHECK (identity_source IN ('report', 'manual')),
    mapped_by TEXT,
    source_group_row INTEGER NOT NULL CHECK (source_group_row > 0),
    UNIQUE (session_id, source_filename, source_group_row)
);
CREATE TABLE stock_count_reference_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id INTEGER NOT NULL REFERENCES stock_count_reference_reports(id) ON DELETE CASCADE,
    identifier TEXT NOT NULL,
    quantity_micros INTEGER NOT NULL,
    expiration_date TEXT,
    source_row INTEGER NOT NULL CHECK (source_row > 0)
);
CREATE INDEX idx_stock_count_reference_reports_session ON stock_count_reference_reports(session_id, id);
CREATE INDEX idx_stock_count_reference_entries_report ON stock_count_reference_entries(report_id, id);
