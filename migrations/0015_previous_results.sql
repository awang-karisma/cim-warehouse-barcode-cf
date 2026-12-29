CREATE TABLE stock_count_previous_results (
  session_id INTEGER PRIMARY KEY REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
  data TEXT NOT NULL CHECK(json_valid(data)),
  source_filename TEXT NOT NULL,
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
