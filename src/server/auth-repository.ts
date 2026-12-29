import 'server-only';
import {
  ALL_PERMISSIONS,
  IMMUTABLE_PERMISSION_ROLES,
  isValidPermission,
  SYSTEM_ROLES,
} from '../domain';
import type { AuthUser, RoleRecord, UserRecord, WarehouseErrorDetail } from '../types';
import { parseSuperadminEmails } from './google-auth';
import { toUtcRfc3339 } from './time';

export class DomainError extends Error {
  readonly status: number;
  /** Actionable problems, such as uploaded rows, returned to the caller with the message. */
  readonly details?: WarehouseErrorDetail[];
  constructor(status: number, message: string, details?: WarehouseErrorDetail[]) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function isConstraintError(err: unknown, fragment: string): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes(fragment.toLowerCase());
}

export async function resolveAuthUser(
  db: D1Database,
  email: string,
  superadminEmailsRaw: string | undefined,
): Promise<AuthUser | null> {
  const res = await db
    .prepare(
      `SELECT u.email, u.name, u.picture, u.role, u.locale, rp.permission
       FROM users u
       LEFT JOIN roles r ON r.name = u.role COLLATE NOCASE
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       WHERE u.email = ? COLLATE NOCASE
       ORDER BY rp.permission ASC`,
    )
    .bind(email)
    .all<{
      email: string;
      name: string;
      picture: string;
      role: string;
      locale: string;
      permission: string | null;
    }>();

  const rows = res.results ?? [];
  if (rows.length === 0) return null;

  const first = rows[0];
  const superadmins = parseSuperadminEmails(superadminEmailsRaw);
  if (superadmins.has(first.email.toLowerCase())) {
    return {
      email: first.email,
      name: first.name,
      picture: first.picture,
      role: 'superadmin',
      locale: first.locale,
      permissions: ['*'],
    };
  }

  if (first.role.toLowerCase() === 'guest') {
    return {
      email: first.email,
      name: first.name,
      picture: first.picture,
      role: first.role,
      locale: first.locale,
      permissions: [],
    };
  }

  const permissions: string[] = [];
  for (const row of rows) {
    if (typeof row.permission === 'string' && row.permission.length > 0) {
      permissions.push(row.permission);
    }
  }

  return {
    email: first.email,
    name: first.name,
    picture: first.picture,
    role: first.role,
    locale: first.locale,
    permissions,
  };
}

export async function upsertGoogleUser(
  db: D1Database,
  identity: { email: string; name: string; picture: string },
  superadminEmailsRaw: string | undefined,
): Promise<AuthUser> {
  await db
    .prepare(
      `INSERT INTO users (email, name, picture, role, locale)
       VALUES (?, ?, ?, 'guest', 'id')
       ON CONFLICT(email) DO UPDATE SET
         name = excluded.name,
         picture = excluded.picture,
         updated_at = CURRENT_TIMESTAMP`,
    )
    .bind(identity.email, identity.name, identity.picture)
    .run();

  const user = await resolveAuthUser(db, identity.email, superadminEmailsRaw);
  if (!user) {
    throw new Error('Failed to load user after upsert');
  }
  return user;
}

export async function updateUserLocale(
  db: D1Database,
  email: string,
  locale: string,
): Promise<void> {
  const res = await db
    .prepare(
      `UPDATE users
       SET locale = ?, updated_at = CURRENT_TIMESTAMP
       WHERE email = ? COLLATE NOCASE`,
    )
    .bind(locale, email)
    .run();
  if ((res.meta?.changes ?? 0) === 0) {
    throw new DomainError(404, 'User not found');
  }
}

export async function listUsers(
  db: D1Database,
  superadminEmailsRaw: string | undefined,
): Promise<UserRecord[]> {
  const res = await db
    .prepare(
      `SELECT id, email, name, picture, role, locale, created_at, updated_at
       FROM users
       ORDER BY created_at DESC, id DESC`,
    )
    .all<UserRecord>();

  const superadmins = parseSuperadminEmails(superadminEmailsRaw);
  return (res.results ?? []).map((u) => ({
    ...u,
    role: superadmins.has(u.email.toLowerCase()) ? 'superadmin' : u.role,
    created_at: toUtcRfc3339(u.created_at),
    updated_at: toUtcRfc3339(u.updated_at),
  }));
}

export async function setUserRoleByEmail(
  db: D1Database,
  targetEmailRaw: string,
  roleNameRaw: string,
  options: {
    canUpdate: boolean;
    canCreate: boolean;
    superadminEmailsRaw: string | undefined;
  },
): Promise<void> {
  const targetEmail = targetEmailRaw.trim();
  const roleName = roleNameRaw.trim();
  if (!targetEmail) {
    throw new DomainError(400, 'email is required');
  }
  if (!roleName) {
    throw new DomainError(400, 'role is required');
  }
  if (roleName.toLowerCase() === 'superadmin') {
    throw new DomainError(400, 'cannot assign superadmin role');
  }

  const superadmins = parseSuperadminEmails(options.superadminEmailsRaw);
  if (superadmins.has(targetEmail.toLowerCase())) {
    throw new DomainError(400, 'cannot change role of superadmin');
  }

  const [targetRes, roleRes] = await db.batch([
    db
      .prepare(`SELECT email, role FROM users WHERE email = ? COLLATE NOCASE LIMIT 1`)
      .bind(targetEmail),
    db
      .prepare(`SELECT name FROM roles WHERE name = ? COLLATE NOCASE LIMIT 1`)
      .bind(roleName),
  ]);

  const target = (targetRes.results?.[0] ?? null) as {
    email: string;
    role: string;
  } | null;
  if (!target) {
    throw new DomainError(404, 'user not found');
  }
  if (superadmins.has(target.email.toLowerCase())) {
    throw new DomainError(400, 'cannot change role of superadmin');
  }

  const roleRow = (roleRes.results?.[0] ?? null) as { name: string } | null;
  if (!roleRow) {
    throw new DomainError(400, `role "${roleName}" does not exist`);
  }

  const guestOnlyApproval = !options.canUpdate && options.canCreate;
  if (guestOnlyApproval) {
    if (
      target.role.toLowerCase() !== 'guest' ||
      roleRow.name.toLowerCase() !== 'user'
    ) {
      throw new DomainError(403, 'insufficient permissions');
    }

    const res = await db
      .prepare(
        `UPDATE users
         SET role = (SELECT name FROM roles WHERE name = ? COLLATE NOCASE),
             updated_at = CURRENT_TIMESTAMP
         WHERE email = ? COLLATE NOCASE
           AND role = 'guest' COLLATE NOCASE
           AND EXISTS (SELECT 1 FROM roles WHERE name = ? COLLATE NOCASE)`,
      )
      .bind(roleRow.name, target.email, roleRow.name)
      .run();

    if ((res.meta?.changes ?? 0) === 0) {
      const stillExists = await db
        .prepare(`SELECT email FROM users WHERE email = ? COLLATE NOCASE LIMIT 1`)
        .bind(target.email)
        .first<{ email: string }>();
      if (!stillExists) {
        throw new DomainError(404, 'user not found');
      }
      throw new DomainError(403, 'insufficient permissions');
    }
    return;
  }

  const res = await db
    .prepare(
      `UPDATE users
       SET role = (SELECT name FROM roles WHERE name = ? COLLATE NOCASE),
           updated_at = CURRENT_TIMESTAMP
       WHERE email = ? COLLATE NOCASE
         AND EXISTS (SELECT 1 FROM roles WHERE name = ? COLLATE NOCASE)`,
    )
    .bind(roleRow.name, target.email, roleRow.name)
    .run();

  if ((res.meta?.changes ?? 0) === 0) {
    const [uCheck, rCheck] = await db.batch([
      db
        .prepare(`SELECT email FROM users WHERE email = ? COLLATE NOCASE LIMIT 1`)
        .bind(target.email),
      db
        .prepare(`SELECT name FROM roles WHERE name = ? COLLATE NOCASE LIMIT 1`)
        .bind(roleRow.name),
    ]);
    if (!uCheck.results?.[0]) {
      throw new DomainError(404, 'user not found');
    }
    if (!rCheck.results?.[0]) {
      throw new DomainError(400, `role "${roleName}" does not exist`);
    }
  }
}

export async function deleteUserByEmail(
  db: D1Database,
  targetEmailRaw: string,
  actorEmail: string,
  superadminEmailsRaw: string | undefined,
): Promise<void> {
  const targetEmail = targetEmailRaw.trim();
  if (!targetEmail) {
    throw new DomainError(400, 'email is required');
  }
  if (targetEmail.toLowerCase() === actorEmail.toLowerCase()) {
    throw new DomainError(400, 'cannot delete self');
  }
  const superadmins = parseSuperadminEmails(superadminEmailsRaw);
  if (superadmins.has(targetEmail.toLowerCase())) {
    throw new DomainError(400, 'cannot delete superadmin');
  }

  const res = await db
    .prepare(`DELETE FROM users WHERE email = ? COLLATE NOCASE`)
    .bind(targetEmail)
    .run();
  if ((res.meta?.changes ?? 0) === 0) {
    throw new DomainError(404, 'user not found');
  }
}

interface RawRoleRow {
  id: number;
  name: string;
  description: string;
  is_system: number;
  created_at: string;
  updated_at: string;
}

function mapRoleRow(row: RawRoleRow, permissions: string[]): RoleRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    is_system: row.is_system !== 0,
    permissions: row.name.toLowerCase() === 'superadmin' ? ['*'] : permissions,
    created_at: toUtcRfc3339(row.created_at),
    updated_at: toUtcRfc3339(row.updated_at),
  };
}

export async function listRoles(db: D1Database): Promise<RoleRecord[]> {
  const [rolesRes, permsRes] = await db.batch([
    db.prepare(
      `SELECT id, name, description, is_system, created_at, updated_at
       FROM roles
       ORDER BY id ASC`,
    ),
    db.prepare(
      `SELECT role_id, permission
       FROM role_permissions
       ORDER BY permission ASC`,
    ),
  ]);

  const permsByRole = new Map<number, string[]>();
  for (const row of (permsRes.results ?? []) as Array<{
    role_id: number;
    permission: string;
  }>) {
    const list = permsByRole.get(row.role_id) ?? [];
    list.push(row.permission);
    permsByRole.set(row.role_id, list);
  }

  return ((rolesRes.results ?? []) as RawRoleRow[]).map((r) =>
    mapRoleRow(r, permsByRole.get(r.id) ?? []),
  );
}

function dedupeValidPermissions(perms: string[]): string[] {
  const seen = new Set<string>();
  for (const raw of perms) {
    const trimmed = raw.trim();
    if (!isValidPermission(trimmed)) {
      throw new DomainError(400, `invalid permission "${raw}"`);
    }
    seen.add(trimmed);
  }
  return Array.from(seen).sort();
}

export async function createRole(
  db: D1Database,
  input: { name: string; description?: string; permissions?: string[] },
): Promise<RoleRecord> {
  const name = input.name.trim();
  if (!name) {
    throw new DomainError(400, 'role name is required');
  }
  if (SYSTEM_ROLES.has(name.toLowerCase())) {
    throw new DomainError(
      400,
      `role name "${name}" conflicts with system role name`,
    );
  }
  const description = (input.description ?? '').trim();
  const perms = dedupeValidPermissions(input.permissions ?? []);

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO roles (name, description, is_system) VALUES (?, ?, 0)`,
      )
      .bind(name, description),
  ];

  for (const perm of perms) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO role_permissions (role_id, permission)
           SELECT id, ? FROM roles WHERE name = ? COLLATE NOCASE`,
        )
        .bind(perm, name),
    );
  }

  stmts.push(
    db
      .prepare(
        `SELECT id, name, description, is_system, created_at, updated_at
         FROM roles
         WHERE name = ? COLLATE NOCASE
         LIMIT 1`,
      )
      .bind(name),
    db
      .prepare(
        `SELECT rp.permission
         FROM role_permissions rp
         JOIN roles r ON r.id = rp.role_id
         WHERE r.name = ? COLLATE NOCASE
         ORDER BY rp.permission ASC`,
      )
      .bind(name),
  );

  let results: D1Result[];
  try {
    results = await db.batch(stmts);
  } catch (err) {
    if (isConstraintError(err, 'unique')) {
      throw new DomainError(400, `role "${name}" already exists`);
    }
    throw err;
  }

  const roleRow = (results[results.length - 2].results?.[0] ??
    null) as RawRoleRow | null;
  if (!roleRow) {
    throw new Error('Failed to load created role');
  }
  const rolePerms = (
    (results[results.length - 1].results ?? []) as Array<{ permission: string }>
  ).map((p) => p.permission);

  return mapRoleRow(roleRow, rolePerms);
}

export async function updateRole(
  db: D1Database,
  roleId: number,
  input: { name: string; description?: string },
): Promise<RoleRecord> {
  const role = await db
    .prepare(
      `SELECT id, name, description, is_system, created_at, updated_at
       FROM roles WHERE id = ? LIMIT 1`,
    )
    .bind(roleId)
    .first<RawRoleRow>();
  if (!role) {
    throw new DomainError(404, 'role not found');
  }

  const nextName = input.name.trim();
  if (!nextName) {
    throw new DomainError(400, 'role name cannot be empty');
  }

  const isSystem =
    role.is_system === 1 || SYSTEM_ROLES.has(role.name.toLowerCase());
  if (isSystem && nextName.toLowerCase() !== role.name.toLowerCase()) {
    throw new DomainError(400, `cannot rename system role "${role.name}"`);
  }
  if (
    !isSystem &&
    nextName.toLowerCase() !== role.name.toLowerCase() &&
    SYSTEM_ROLES.has(nextName.toLowerCase())
  ) {
    throw new DomainError(
      400,
      `role name "${nextName}" conflicts with system role name`,
    );
  }

  const nextDesc =
    input.description !== undefined
      ? input.description.trim()
      : role.description;

  let results: D1Result[];
  try {
    results = await db.batch([
      db
        .prepare(
          `UPDATE roles
           SET name = ?, description = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
        )
        .bind(isSystem ? role.name : nextName, nextDesc, roleId),
      db
        .prepare(
          `SELECT id, name, description, is_system, created_at, updated_at
           FROM roles WHERE id = ? LIMIT 1`,
        )
        .bind(roleId),
      db
        .prepare(
          `SELECT permission FROM role_permissions
           WHERE role_id = ?
           ORDER BY permission ASC`,
        )
        .bind(roleId),
    ]);
  } catch (err) {
    if (isConstraintError(err, 'unique')) {
      throw new DomainError(400, `role "${nextName}" already exists`);
    }
    throw err;
  }

  const updated = (results[1].results?.[0] ?? null) as RawRoleRow | null;
  if (!updated) {
    throw new DomainError(404, 'role not found');
  }
  const perms = (
    (results[2].results ?? []) as Array<{ permission: string }>
  ).map((p) => p.permission);
  return mapRoleRow(updated, perms);
}

export async function deleteRole(db: D1Database, roleId: number): Promise<void> {
  const role = await db
    .prepare(`SELECT id, name, is_system FROM roles WHERE id = ? LIMIT 1`)
    .bind(roleId)
    .first<{ id: number; name: string; is_system: number }>();
  if (!role) {
    throw new DomainError(404, 'role not found');
  }
  if (role.is_system === 1 || SYSTEM_ROLES.has(role.name.toLowerCase())) {
    throw new DomainError(400, `cannot delete system role "${role.name}"`);
  }

  let res: D1Result;
  try {
    res = await db.prepare(`DELETE FROM roles WHERE id = ?`).bind(roleId).run();
  } catch (err) {
    if (isConstraintError(err, 'foreign key')) {
      throw new DomainError(409, 'role is currently assigned to users');
    }
    throw err;
  }
  if ((res.meta?.changes ?? 0) === 0) {
    throw new DomainError(404, 'role not found');
  }
}

export async function getRolePermissions(
  db: D1Database,
  roleId: number,
): Promise<string[]> {
  const [roleRes, permsRes] = await db.batch([
    db.prepare(`SELECT id, name FROM roles WHERE id = ? LIMIT 1`).bind(roleId),
    db
      .prepare(
        `SELECT permission FROM role_permissions WHERE role_id = ? ORDER BY permission ASC`,
      )
      .bind(roleId),
  ]);

  const role = (roleRes.results?.[0] ?? null) as {
    id: number;
    name: string;
  } | null;
  if (!role) {
    throw new DomainError(404, 'role not found');
  }
  if (role.name.toLowerCase() === 'superadmin') {
    return ['*'];
  }
  return ((permsRes.results ?? []) as Array<{ permission: string }>).map(
    (p) => p.permission,
  );
}

export async function setRolePermissions(
  db: D1Database,
  roleId: number,
  permissions: string[],
): Promise<string[]> {
  const role = await db
    .prepare(`SELECT id, name FROM roles WHERE id = ? LIMIT 1`)
    .bind(roleId)
    .first<{ id: number; name: string }>();
  if (!role) {
    throw new DomainError(404, 'role not found');
  }
  if (IMMUTABLE_PERMISSION_ROLES.has(role.name.toLowerCase())) {
    throw new DomainError(
      400,
      `${role.name} permissions cannot be modified`,
    );
  }

  const deduped = dedupeValidPermissions(permissions);
  const stmts: D1PreparedStatement[] = [
    db.prepare(`DELETE FROM role_permissions WHERE role_id = ?`).bind(roleId),
  ];

  for (const perm of deduped) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO role_permissions (role_id, permission) VALUES (?, ?)`,
        )
        .bind(roleId, perm),
    );
  }

  stmts.push(
    db
      .prepare(
        `UPDATE roles SET updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      )
      .bind(roleId),
  );

  await db.batch(stmts);
  return deduped;
}

export async function getTableStats(
  db: D1Database,
): Promise<Record<string, number>> {
  const tables = [
    'users',
    'roles',
    'role_permissions',
    'page_designs',
    'label_layout_presets',
    'stock_count_items',
    'stock_count_sessions',
  ] as const;

  const results = await db.batch(
    tables.map((t) => db.prepare(`SELECT COUNT(*) AS cnt FROM ${t}`)),
  );

  const stats: Record<string, number> = {};
  for (let i = 0; i < tables.length; i++) {
    const row = (results[i].results?.[0] ?? null) as { cnt: number } | null;
    stats[tables[i]] = Number(row?.cnt ?? 0);
  }
  return stats;
}

export function getAllPermissionsList(): readonly string[] {
  return ALL_PERMISSIONS;
}
