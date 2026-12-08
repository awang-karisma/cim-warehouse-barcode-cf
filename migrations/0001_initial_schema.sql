CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    description TEXT NOT NULL DEFAULT '',
    is_system INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission TEXT NOT NULL,
    PRIMARY KEY (role_id, permission)
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL DEFAULT '',
    picture TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'guest' REFERENCES roles(name) ON UPDATE CASCADE ON DELETE RESTRICT,
    locale TEXT NOT NULL DEFAULT 'id',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS page_designs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    paper TEXT NOT NULL DEFAULT 'A4',
    paper_width_mm REAL NOT NULL DEFAULT 210,
    paper_height_mm REAL NOT NULL DEFAULT 297,
    label_width_mm REAL NOT NULL,
    label_height_mm REAL NOT NULL,
    cols INTEGER NOT NULL DEFAULT 1,
    rows INTEGER NOT NULL DEFAULT 1,
    gap_x_mm REAL NOT NULL DEFAULT 0,
    gap_y_mm REAL NOT NULL DEFAULT 0,
    margin_top_mm REAL NOT NULL DEFAULT 0,
    margin_left_mm REAL NOT NULL DEFAULT 0,
    is_audit_sheet INTEGER NOT NULL DEFAULT 0,
    label_layout TEXT DEFAULT NULL,
    settings_json TEXT NOT NULL DEFAULT '{}',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS label_layout_presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    label_layout TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS stock_count_items (
    code_key TEXT PRIMARY KEY,
    item_code TEXT NOT NULL,
    item_name TEXT NOT NULL,
    tracking_type TEXT NOT NULL DEFAULT 'unknown' CHECK (tracking_type IN ('unknown', 'none', 'lot', 'serial')),
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS stock_count_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    warehouse_name TEXT NOT NULL,
    snapshot_at TEXT NOT NULL,
    source_filename TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
    blind_mode INTEGER NOT NULL DEFAULT 1 CHECK (blind_mode IN (0, 1)),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    locked_by TEXT NOT NULL,
    lock_token TEXT NOT NULL,
    mutation_nonce TEXT NOT NULL DEFAULT '',
    locked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_stock_count_sessions_list ON stock_count_sessions(id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_count_sessions_lock_token ON stock_count_sessions(lock_token);

CREATE TABLE IF NOT EXISTS stock_count_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
    line_order INTEGER NOT NULL CHECK (line_order >= 0),
    code_key TEXT NOT NULL,
    item_code TEXT NOT NULL,
    item_name TEXT NOT NULL,
    unit TEXT NOT NULL,
    expected_micros INTEGER NOT NULL,
    counted_micros INTEGER,
    tracking_type TEXT NOT NULL DEFAULT 'unknown' CHECK (tracking_type IN ('unknown', 'none', 'lot', 'serial')),
    UNIQUE (session_id, code_key)
);
CREATE INDEX IF NOT EXISTS idx_stock_count_lines_session ON stock_count_lines(session_id, line_order);

CREATE TABLE IF NOT EXISTS stock_count_tracking_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    line_id INTEGER NOT NULL REFERENCES stock_count_lines(id) ON DELETE CASCADE,
    identifier TEXT NOT NULL,
    identifier_key TEXT NOT NULL,
    quantity_micros INTEGER NOT NULL CHECK (quantity_micros > 0),
    UNIQUE (line_id, identifier_key)
);
CREATE INDEX IF NOT EXISTS idx_stock_count_tracking_entries_line ON stock_count_tracking_entries(line_id, id);

CREATE TABLE IF NOT EXISTS stock_count_pending_issues (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    line_id INTEGER NOT NULL REFERENCES stock_count_lines(id) ON DELETE CASCADE,
    reference TEXT NOT NULL,
    quantity_micros INTEGER NOT NULL CHECK (quantity_micros > 0),
    approved_by TEXT NOT NULL,
    approved_at DATETIME NOT NULL,
    UNIQUE (line_id, reference)
);
CREATE INDEX IF NOT EXISTS idx_stock_count_pending_issues_line ON stock_count_pending_issues(line_id, id);

CREATE TABLE IF NOT EXISTS stock_count_scan_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
    line_id INTEGER NOT NULL REFERENCES stock_count_lines(id) ON DELETE CASCADE,
    scanned_code TEXT NOT NULL,
    delta_micros INTEGER NOT NULL CHECK (delta_micros > 0),
    actor TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_stock_count_scan_events_session ON stock_count_scan_events(session_id, id DESC);

INSERT INTO roles(name, description, is_system) VALUES
    ('guest', 'Newly registered, pending approval', 1),
    ('user', 'Standard warehouse operator', 1),
    ('admin', 'Full access including user and role management', 1),
    ('superadmin', 'Unrestricted system access (env-configured)', 1);

WITH grants(name, permission) AS (
    VALUES
        ('user', 'design:read'),
        ('user', 'preset:read'),
        ('user', 'system:read'),
        ('user', 'opname:read'),
        ('user', 'opname:write'),
        ('user', 'opname:export'),
        ('admin', 'design:read'),
        ('admin', 'design:create'),
        ('admin', 'design:update'),
        ('admin', 'design:delete'),
        ('admin', 'preset:read'),
        ('admin', 'preset:create'),
        ('admin', 'preset:update'),
        ('admin', 'preset:delete'),
        ('admin', 'user:read'),
        ('admin', 'user:create'),
        ('admin', 'user:update'),
        ('admin', 'user:delete'),
        ('admin', 'role:read'),
        ('admin', 'role:create'),
        ('admin', 'role:update'),
        ('admin', 'role:delete'),
        ('admin', 'system:read'),
        ('admin', 'opname:read'),
        ('admin', 'opname:write'),
        ('admin', 'opname:export'),
        ('admin', 'opname:review')
)
INSERT INTO role_permissions(role_id, permission)
SELECT r.id, g.permission
FROM roles r
JOIN grants g ON g.name = r.name;
