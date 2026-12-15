CREATE TABLE IF NOT EXISTS barcode_queue_snapshots (
  owner TEXT PRIMARY KEY,
  active_revision TEXT,
  saved_at TEXT,
  active_rows INTEGER NOT NULL DEFAULT 0,
  active_chunks INTEGER NOT NULL DEFAULT 0,
  pending_revision TEXT,
  pending_base_revision TEXT,
  pending_rows INTEGER NOT NULL DEFAULT 0,
  pending_bytes INTEGER NOT NULL DEFAULT 0,
  next_chunk INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS barcode_queue_snapshot_chunks (
  owner TEXT NOT NULL REFERENCES barcode_queue_snapshots(owner) ON DELETE CASCADE,
  revision TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (owner, revision, chunk_index)
);
