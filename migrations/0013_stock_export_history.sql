CREATE TABLE stock_count_export_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  output_type TEXT NOT NULL CHECK (output_type IN ('accurate_import', 'reconciliation_report')),
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX stock_count_export_history_session_revision ON stock_count_export_history(session_id, revision, output_type, id);
