CREATE TABLE stock_count_pending_issues_new (
    write_nonce TEXT,
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    line_id INTEGER NOT NULL REFERENCES stock_count_lines(id) ON DELETE CASCADE,
    reference TEXT NOT NULL,
    quantity_micros INTEGER NOT NULL CHECK (quantity_micros > 0),
    approved_by TEXT,
    approved_at DATETIME,
    recipient TEXT,
    notes TEXT,
    tracking_entries TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tracking_entries)),
    expiration_date TEXT,
    recorded_by TEXT,
    UNIQUE (line_id, reference)
);
CREATE TABLE stock_count_legacy_dispatch_evidence (
    id INTEGER PRIMARY KEY,
    line_id INTEGER NOT NULL REFERENCES stock_count_lines(id) ON DELETE CASCADE,
    reference TEXT NOT NULL,
    quantity_micros INTEGER NOT NULL,
    approved_by TEXT NOT NULL,
    approved_at DATETIME NOT NULL
);
INSERT INTO stock_count_legacy_dispatch_evidence
SELECT id, line_id, reference, quantity_micros, approved_by, approved_at FROM stock_count_pending_issues;
INSERT INTO stock_count_pending_issues_new (id, line_id, reference, quantity_micros, approved_by, approved_at)
SELECT id, line_id, reference, quantity_micros, approved_by, approved_at FROM stock_count_pending_issues;
DROP TABLE stock_count_pending_issues;
ALTER TABLE stock_count_pending_issues_new RENAME TO stock_count_pending_issues;
CREATE INDEX idx_stock_count_pending_issues_line ON stock_count_pending_issues(line_id, id);
