-- Keep the legacy status column for existing records and its original constraints.
ALTER TABLE stock_count_sessions ADD COLUMN workflow_status TEXT NOT NULL DEFAULT 'active'
  CHECK (workflow_status IN ('active', 'submitted', 'verified', 'completed'));
UPDATE stock_count_sessions SET workflow_status = 'completed' WHERE status = 'completed';
ALTER TABLE stock_count_sessions ADD COLUMN verified_by TEXT;
ALTER TABLE stock_count_sessions ADD COLUMN verified_at TEXT;
ALTER TABLE stock_count_sessions ADD COLUMN verified_revision INTEGER;

CREATE TABLE stock_count_session_transitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('submitted', 'verified', 'returned')),
  actor TEXT NOT NULL,
  reason TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
