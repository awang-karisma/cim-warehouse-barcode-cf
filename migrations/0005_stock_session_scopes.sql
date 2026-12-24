-- Preserve explicitly granted global-delete capability, including custom roles.
INSERT OR IGNORE INTO role_permissions (role_id, permission)
SELECT role_id, 'opname:delete-all' FROM role_permissions WHERE permission = 'opname:delete';
DELETE FROM role_permissions WHERE permission = 'opname:delete';

INSERT OR IGNORE INTO role_permissions (role_id, permission)
SELECT id, 'opname:read-all' FROM roles WHERE name = 'admin' AND is_system = 1;
INSERT OR IGNORE INTO role_permissions (role_id, permission)
SELECT id, 'opname:override-lock' FROM roles WHERE name = 'admin' AND is_system = 1;

CREATE INDEX IF NOT EXISTS idx_stock_sessions_creator_id
ON stock_count_sessions (created_by COLLATE NOCASE, id DESC);
