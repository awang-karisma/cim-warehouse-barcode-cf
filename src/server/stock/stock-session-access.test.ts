import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as WarehouseSession from '../warehouse-session';
import {
  completeStockSession,
  correctStockLine,
  deleteStockSession,
  getStockExportRows,
  getStockSession,
  listStockEvents,
  listStockSessions,
  reopenStockSession,
  replaceStockPendingIssues,
  replaceStockTrackingEntries,
  scanStockSession,
  setStockBlindMode,
  setStockTracking,
  takeOverStockSession,
} from '../../lib/stock-functions';
import { setRolePermissions } from '../auth-repository';
import type { WorkerBindings } from '../env';
import { handleStockImport } from './import-http';

const context = vi.hoisted(() => ({ event: undefined as unknown, email: 'admin@example.com' }));
vi.mock('@solidjs/web', () => ({ getRequestEvent: () => context.event }));
vi.mock('../warehouse-session', async (importOriginal) => ({
  ...await importOriginal<typeof WarehouseSession>(),
  readSession: async () => ({ email: context.email }),
}));

let sqlite: DatabaseSync;

interface TestStatement {
  bind(...args: SQLInputValue[]): TestStatement;
  all(): Promise<{ results: unknown[] }>;
  first(): Promise<unknown>;
  run(): Promise<{ meta: { changes: number } }>;
  execute(): { results: unknown[]; meta: { changes: number } };
}

function database(): D1Database {
  function prepare(sql: string, values: SQLInputValue[] = []): TestStatement {
    return {
      bind: (...args: SQLInputValue[]) => prepare(sql, args),
      all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
      first: async () => sqlite.prepare(sql).get(...values) ?? null,
      run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
      execute: () => {
        const statement = sqlite.prepare(sql);
        if (statement.columns().length) return { results: statement.all(...values), meta: { changes: 0 } };
        return { results: [], meta: { changes: Number(statement.run(...values).changes) } };
      },
    };
  }
  return {
    prepare,
    batch: async (statements: TestStatement[]) => {
      sqlite.exec('BEGIN');
      try {
        const result = statements.map((statement) => statement.execute());
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
}

function count(table: string, predicate = '1'): number {
  return Number(sqlite.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE ${predicate}`).get()?.count);
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec(readFileSync('migrations/0001_initial_schema.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0003_stock_catalog_unit.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0004_stock_session_delete_permission.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0005_stock_session_scopes.sql', 'utf8'));
  sqlite.exec(`
    INSERT INTO users (email, role) VALUES ('admin@example.com', 'admin'), ('user@example.com', 'user'), ('super@example.com', 'user');
    INSERT INTO stock_count_items (code_key, item_code, item_name) VALUES ('item', 'ITEM', 'Item');
    INSERT INTO stock_count_sessions (id, warehouse_name, snapshot_at, source_filename, status, locked_by, lock_token, created_by)
      VALUES (1, 'A', '2026-01-01', 'a.xlsx', 'active', 'other@example.com', 'token1', 'other@example.com'),
             (2, 'B', '2026-01-01', 'b.xlsx', 'completed', 'other@example.com', 'token2', 'other@example.com');
    INSERT INTO stock_count_lines (id, session_id, line_order, code_key, item_code, item_name, unit, expected_micros)
      VALUES (11, 1, 0, 'item', 'ITEM', 'Item', 'pcs', 1000000),
             (22, 2, 0, 'item', 'ITEM', 'Item', 'pcs', 1000000);
    INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros)
      VALUES (11, 'A', 'a', 1000000), (22, 'B', 'b', 1000000);
    INSERT INTO stock_count_pending_issues (line_id, reference, quantity_micros, approved_by, approved_at)
      VALUES (11, 'A', 1000000, 'reviewer', '2026-01-01'), (22, 'B', 1000000, 'reviewer', '2026-01-01');
    INSERT INTO stock_count_scan_events (session_id, line_id, scanned_code, delta_micros, actor)
      VALUES (1, 11, 'ITEM', 1000000, 'operator'), (2, 22, 'ITEM', 1000000, 'operator');
  `);
  sqlite.exec(readFileSync('migrations/0007_stock_session_contributors.sql', 'utf8'));
  context.email = 'admin@example.com';
  context.event = {
    request: new Request('https://example.com/', { method: 'POST' }),
    response: { headers: new Headers() },
    locals: { warehouseBindings: { DB: database(), GOOGLE_CLIENT_ID: 'client', JWT_SECRET: 'a'.repeat(32), SUPERADMIN_EMAILS: 'super@example.com' } },
  };
});

afterEach(() => sqlite.close());

describe('permanent stock session deletion', () => {
  it('preserves known historical actors and cascades contributors on deletion', async () => {
    expect(sqlite.prepare('SELECT actor FROM stock_count_contributors WHERE session_id = 1 ORDER BY actor').all()).toEqual([
      { actor: 'operator' }, { actor: 'other@example.com' },
    ]);
    expect(await deleteStockSession(1, 'active')).toEqual({ ok: true, data: undefined });
    expect(count('stock_count_contributors', 'session_id = 1')).toBe(0);
    expect(count('stock_count_contributors', 'session_id = 2')).toBe(2);
  });

  it('completes a legacy tracked dispatch but refuses its unsafe native export', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'lot', counted_micros = 1000000 WHERE id = 11`);
    expect(await completeStockSession(1, 'token1')).toMatchObject({ ok: true, data: { status: 'completed' } });
    expect(await getStockExportRows(1)).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/ITEM.*tracking allocations/i) });
  });

  it('completes a zero unclassified legacy line but refuses its export', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 0 WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await completeStockSession(1, 'token1')).toMatchObject({ ok: true });
    expect(await getStockExportRows(1)).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/ITEM.*classification/i) });
  });

  it.each([[1, 'active', 2, 22], [2, 'completed', 1, 11]] as const)(
    'deletes run %s (%s) and its dependent records without affecting other runs or the catalog',
    async (id, status, otherId, otherLine) => {
      expect(await deleteStockSession(id, status)).toEqual({ ok: true, data: undefined });
      expect(count('stock_count_sessions', `id = ${id}`)).toBe(0);
      expect(count('stock_count_sessions', `id = ${otherId}`)).toBe(1);
      expect(count('stock_count_lines', `session_id = ${id}`)).toBe(0);
      expect(count('stock_count_lines', `id = ${otherLine}`)).toBe(1);
      for (const table of ['stock_count_tracking_entries', 'stock_count_pending_issues', 'stock_count_scan_events']) {
        expect(count(table)).toBe(1);
        expect(count(table, `line_id = ${otherLine}`)).toBe(1);
      }
      expect(count('stock_count_items')).toBe(1);
    },
  );

  it('rejects stale status, invalid status and missing runs without deleting records', async () => {
    expect(await deleteStockSession(1, 'completed')).toMatchObject({ ok: false, status: 409 });
    expect(await deleteStockSession(2, 'active')).toMatchObject({ ok: false, status: 409 });
    expect(await deleteStockSession(1, 'invalid' as 'active')).toMatchObject({ ok: false, status: 400 });
    expect(await deleteStockSession(999, 'completed')).toMatchObject({ ok: false, status: 404 });
    expect(count('stock_count_sessions')).toBe(2);
    expect(count('stock_count_scan_events')).toBe(2);
  });

  it('requires both global visibility and delete-all for foreign runs', async () => {
    context.email = 'user@example.com';
    expect(await deleteStockSession(1, 'active')).toMatchObject({ ok: false, status: 404 });
    sqlite.exec(`INSERT INTO roles (name) VALUES ('custom');
      UPDATE users SET role = 'custom' WHERE email = 'user@example.com'`);
    const role = sqlite.prepare(`SELECT id FROM roles WHERE name = 'custom'`).get();
    await setRolePermissions(database(), Number(role?.id), ['opname:read', 'opname:delete-all']);
    expect(await deleteStockSession(1, 'active')).toMatchObject({ ok: false, status: 404 });
    await setRolePermissions(database(), Number(role?.id), ['opname:read-all']);
    expect(await deleteStockSession(1, 'active')).toMatchObject({ ok: false, status: 403 });
    await setRolePermissions(database(), Number(role?.id), ['opname:read-all', 'opname:delete-all']);
    expect(await deleteStockSession(1, 'active')).toEqual({ ok: true, data: undefined });
  });

  it('grants the new permission only to the built-in admin, with superadmin retaining unrestricted access', async () => {
    const grants = sqlite.prepare(`SELECT r.name FROM role_permissions rp
      JOIN roles r ON r.id = rp.role_id WHERE rp.permission = 'opname:delete-all'`).all();
    expect(grants).toEqual([{ name: 'admin' }]);
    context.email = 'super@example.com';
    expect(await deleteStockSession(2, 'completed')).toEqual({ ok: true, data: undefined });
  });

  it('renames custom legacy global grants without widening read grants', () => {
    sqlite.exec(`INSERT INTO roles (name) VALUES ('legacy');
      INSERT INTO role_permissions SELECT id, 'opname:delete' FROM roles WHERE name = 'legacy';`);
    sqlite.exec(readFileSync('migrations/0005_stock_session_scopes.sql', 'utf8'));
    expect(sqlite.prepare(`SELECT permission FROM role_permissions WHERE role_id = (SELECT id FROM roles WHERE name = 'legacy')`).all()).toEqual([{ permission: 'opname:delete-all' }]);
    expect(count('role_permissions', `permission = 'opname:delete'`)).toBe(0);
  });

  it('deletes by creator, not lock holder, case-insensitively', async () => {
    context.email = 'user@example.com';
    sqlite.exec(`UPDATE stock_count_sessions SET created_by = 'USER@example.com', locked_by = 'other@example.com' WHERE id = 1;
      UPDATE stock_count_sessions SET locked_by = 'user@example.com' WHERE id = 2`);
    expect(await deleteStockSession(2, 'completed')).toMatchObject({ ok: false, status: 404 });
    expect(await deleteStockSession(1, 'active')).toEqual({ ok: true, data: undefined });
  });

  it('filters before pagination and accepts a standalone read-all grant', async () => {
    context.email = 'user@example.com';
    const insert = sqlite.prepare(`INSERT INTO stock_count_sessions (warehouse_name,snapshot_at,source_filename,status,locked_by,lock_token,created_by) VALUES ('X','2026-01-01','x.xlsx','active','x',?,?)`);
    for (let i = 0; i < 30; i++) {
      insert.run(`own${i}`, 'USER@example.com');
      insert.run(`foreign${i}`, 'other@example.com');
    }
    const first = await listStockSessions(1);
    const second = await listStockSessions(2);
    expect(first.ok && [first.data.items.length, first.data.has_more]).toEqual([25, true]);
    expect(second.ok && [second.data.items.length, second.data.has_more]).toEqual([5, false]);
    sqlite.exec(`INSERT INTO roles (name) VALUES ('viewer'); UPDATE users SET role = 'viewer' WHERE email = 'user@example.com'`);
    const role = sqlite.prepare(`SELECT id FROM roles WHERE name = 'viewer'`).get();
    await setRolePermissions(database(), Number(role?.id), ['opname:read-all']);
    expect((await getStockSession(1)).ok).toBe(true);
    expect((await listStockSessions(1)).ok).toBe(true);
  });

  it('hides foreign runs from all direct operations even with a valid lease', async () => {
    context.email = 'user@example.com';
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com' WHERE id = 1`);
    for (const result of await Promise.all([
      getStockSession(1, 'token1'), listStockEvents(1), getStockExportRows(1),
      scanStockSession(1, 'token1', 'ITEM'), correctStockLine(1, 11, 'token1', '1'),
      setStockTracking(1, 11, 'token1', 'none'), replaceStockTrackingEntries(1, 11, 'token1', []),
      replaceStockPendingIssues(1, 11, 'token1', []), setStockBlindMode(1, 'token1', false),
      completeStockSession(1, 'token1'), takeOverStockSession(1), reopenStockSession(2),
      deleteStockSession(1, 'active'),
    ])) expect(result).toMatchObject({ ok: false, status: 404 });
  });

  it('requires independent override permission even for same-email browsers, and invalidates the old lease', async () => {
    context.email = 'user@example.com';
    sqlite.exec(`UPDATE stock_count_sessions SET created_by = 'user@example.com', locked_by = 'user@example.com' WHERE id = 1;
      INSERT INTO roles (name) VALUES ('reviewer'); UPDATE users SET role = 'reviewer' WHERE email = 'user@example.com'`);
    const role = sqlite.prepare(`SELECT id FROM roles WHERE name = 'reviewer'`).get();
    await setRolePermissions(database(), Number(role?.id), ['opname:read', 'opname:write', 'opname:review']);
    expect(await takeOverStockSession(1)).toMatchObject({ ok: false, status: 403 });
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = '' WHERE id = 1`);
    expect(await takeOverStockSession(1)).toMatchObject({ ok: false, status: 403 });
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com' WHERE id = 1`);
    await setRolePermissions(database(), Number(role?.id), ['opname:read', 'opname:write', 'opname:override-lock']);
    const takeover = await takeOverStockSession(1);
    expect(takeover.ok).toBe(true);
    expect(await scanStockSession(1, 'token1', 'ITEM')).toMatchObject({ ok: false, status: 409 });
    if (takeover.ok) expect((await getStockSession(1, takeover.data.lock_token))).toMatchObject({ ok: true, data: { is_lock_owner: true } });
  });

  it('does not inherit catalog classification into a new snapshot', async () => {
    sqlite.exec("INSERT INTO stock_count_items (code_key, item_code, item_name, unit, tracking_type) VALUES ('ITEM', 'item', 'Item', 'pcs', 'lot')");
    const request = () => new Request('https://example.com/_warehouse/stock-import', {
      method: 'POST', headers: { 'content-type': 'application/x-ndjson' },
      body: [JSON.stringify({ warehouse_name: 'New', snapshot_at: '2026-01-01T00:00:00Z', source_filename: 'new.xlsx' }),
        JSON.stringify({ item_code: 'item', item_name: 'Item', unit: 'pcs', expected_qty: '1' })].join('\n'),
    });
    const bindings = { DB: database(), GOOGLE_CLIENT_ID: 'client', JWT_SECRET: 'a'.repeat(32), SUPERADMIN_EMAILS: 'super@example.com' } as WorkerBindings;
    const response = await handleStockImport(request(), bindings);
    expect(response.status).toBe(201);
    const imported = await response.json() as { session: { id: number }; lock_token: string };
    const detail = await getStockSession(imported.session.id, imported.lock_token);
    expect(detail).toMatchObject({ ok: true, data: { lines: [{ tracking_type: 'unknown', counted_qty: null, tracking_entries: [], pending_issues: [] }] } });
    expect(count('stock_count_contributors', `session_id = ${imported.session.id} AND actor = 'admin@example.com'`)).toBe(1);
    context.email = 'super@example.com';
    const takeover = await takeOverStockSession(imported.session.id);
    expect(takeover.ok).toBe(true);
    expect(count('stock_count_contributors', `session_id = ${imported.session.id} AND actor = 'super@example.com'`)).toBe(0);
    if (!takeover.ok || !detail.ok) throw new Error('expected session and takeover');
    expect((await setStockTracking(imported.session.id, detail.data.lines[0].id, takeover.data.lock_token, 'none')).ok).toBe(true);
    const secondResponse = await handleStockImport(request(), bindings);
    expect(secondResponse.status).toBe(201);
    const second = await secondResponse.json() as { session: { id: number }; lock_token: string };
    expect(await getStockSession(second.session.id, second.lock_token)).toMatchObject({ ok: true, data: { lines: [{ tracking_type: 'unknown', counted_qty: null }] } });
    expect(await deleteStockSession(second.session.id, 'active')).toEqual({ ok: true, data: undefined });
    expect(await getStockSession(imported.session.id, takeover.data.lock_token)).toMatchObject({ ok: true, data: { lines: [{ tracking_type: 'none' }] } });
    expect(count('stock_count_items', "code_key = 'ITEM'")).toBe(1);
    expect((await correctStockLine(imported.session.id, detail.data.lines[0].id, takeover.data.lock_token, '2')).ok).toBe(true);
    expect(count('stock_count_contributors', `session_id = ${imported.session.id} AND actor = 'super@example.com'`)).toBe(1);
  });

  it('requires a view grant along with write to import', async () => {
    context.email = 'user@example.com';
    sqlite.exec(`INSERT INTO roles (name) VALUES ('importer');
      UPDATE users SET role = 'importer' WHERE email = 'user@example.com'`);
    const role = sqlite.prepare(`SELECT id FROM roles WHERE name = 'importer'`).get();
    const bindings = {
      DB: database(), GOOGLE_CLIENT_ID: 'client', JWT_SECRET: 'a'.repeat(32),
      SUPERADMIN_EMAILS: 'super@example.com',
    } as WorkerBindings;
    const request = () => new Request('https://example.com/_warehouse/stock-import', {
      method: 'POST',
      headers: { 'content-type': 'application/x-ndjson' },
      body: [
        JSON.stringify({ warehouse_name: 'New', snapshot_at: '2026-01-01T00:00:00Z', source_filename: 'new.xlsx' }),
        JSON.stringify({ item_code: 'NEW', item_name: 'New item', unit: 'pcs', expected_qty: '1' }),
      ].join('\n'),
    });
    await setRolePermissions(database(), Number(role?.id), ['opname:write']);
    expect((await handleStockImport(new Request('https://example.com/_warehouse/stock-import', {
      method: 'POST', body: 'invalid',
    }), bindings)).status).toBe(403);
    expect(count('stock_count_sessions')).toBe(2);
    for (const read of ['opname:read', 'opname:read-all'] as const) {
      await setRolePermissions(database(), Number(role?.id), ['opname:write', read]);
      const response = await handleStockImport(request(), bindings);
      expect(response.status).toBe(201);
      expect(await response.json()).toMatchObject({ session: { created_by: 'user@example.com', is_lock_owner: true } });
    }
  });
});
