-- Record Stok Opname Form downloads in the export history beside the
-- Accurate Import and the Reconciliation Report. SQLite cannot alter a CHECK
-- constraint, so the table is rebuilt with its rows and index.
CREATE TABLE stock_count_export_history_next (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  output_type TEXT NOT NULL CHECK (output_type IN ('accurate_import', 'reconciliation_report', 'stok_opname_form')),
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO stock_count_export_history_next (id, session_id, revision, output_type, actor, created_at)
  SELECT id, session_id, revision, output_type, actor, created_at FROM stock_count_export_history;
DROP TABLE stock_count_export_history;
ALTER TABLE stock_count_export_history_next RENAME TO stock_count_export_history;
CREATE INDEX stock_count_export_history_session_revision ON stock_count_export_history(session_id, revision, output_type, id);
