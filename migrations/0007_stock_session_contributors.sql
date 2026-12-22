ALTER TABLE stock_count_sessions ADD COLUMN contributor_history_complete INTEGER NOT NULL DEFAULT 0
    CHECK (contributor_history_complete IN (0, 1));

CREATE TABLE stock_count_contributors (
    session_id INTEGER NOT NULL REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
    actor TEXT NOT NULL COLLATE NOCASE CHECK (length(trim(actor)) > 0),
    first_recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id, actor)
);

-- Historical evidence is incomplete: only identities actually recorded are migrated.
INSERT OR IGNORE INTO stock_count_contributors (session_id, actor, first_recorded_at)
SELECT id, created_by, created_at FROM stock_count_sessions WHERE trim(created_by) <> '';
INSERT OR IGNORE INTO stock_count_contributors (session_id, actor, first_recorded_at)
SELECT session_id, actor, created_at FROM stock_count_scan_events WHERE trim(actor) <> '';
