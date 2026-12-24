INSERT OR IGNORE INTO role_permissions (role_id, permission)
SELECT id, 'opname:delete' FROM roles WHERE name = 'admin' AND is_system = 1;
