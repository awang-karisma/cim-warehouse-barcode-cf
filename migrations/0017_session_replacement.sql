CREATE TABLE stock_count_session_replacement_issuances (
  id TEXT PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  mutation_nonce TEXT NOT NULL,
  item_list_json TEXT NOT NULL CHECK (json_valid(item_list_json)),
  signature TEXT NOT NULL,
  issued_by TEXT NOT NULL,
  source_form TEXT NOT NULL DEFAULT 'Stok Opname Form',
  issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  used_at TEXT,
  invalidated_at TEXT
);
CREATE INDEX stock_count_session_replacement_issuances_session
  ON stock_count_session_replacement_issuances(session_id, revision);

CREATE TABLE stock_count_session_replacements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
  issuance_id TEXT NOT NULL REFERENCES stock_count_session_replacement_issuances(id),
  from_revision INTEGER NOT NULL,
  to_revision INTEGER NOT NULL,
  actor TEXT NOT NULL,
  source_form TEXT NOT NULL,
  before_json TEXT NOT NULL CHECK (json_valid(before_json)),
  after_json TEXT NOT NULL CHECK (json_valid(after_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX stock_count_session_replacements_session
  ON stock_count_session_replacements(session_id, created_at DESC);
