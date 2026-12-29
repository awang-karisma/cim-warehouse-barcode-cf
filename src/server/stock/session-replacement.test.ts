import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  issueSessionReplacement,
  previewSessionReplacement,
  replaceSessionReplacement,
  type SessionReplacementFormRow,
  SessionReplacementError,
} from './session-replacement';
type Statement = {
  bind(...args: SQLInputValue[]): Statement;

  all(): Promise<{ results: unknown[] }>;
  first(): Promise<unknown>;
  run(): Promise<{ meta: { changes: number } }>;
  execute(): { results: unknown[]; meta: { changes: number } };
};
let sqlite: DatabaseSync;
function database(): D1Database {
  function prepare(sql: string, values: SQLInputValue[] = []): Statement {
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
    batch: async (statements: Statement[]) => {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((statement) => statement.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
}
const row: SessionReplacementFormRow = {
  no: 1, itemName: 'Item', itemCode: '001', quantity: '10', unit: 'pcs', physicalQty: '13', status: 'SESUAI',
  lot: 'A (13)', expiredDate: '2027-01-01 (13)', catatan: 'Corrected by operator', trackingType: 'lot',
};

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const migration of [
    '0001_initial_schema.sql', '0003_stock_catalog_unit.sql', '0005_stock_session_scopes.sql', '0007_stock_session_contributors.sql',
    '0008_stock_tracking_expiration.sql', '0009_native_snapshot_reference.sql', '0010_stock_dispatch_evidence.sql', '0011_stock_session_verification.sql',
    '0013_stock_export_history.sql', '0016_pending_movements.sql', '0017_session_replacement.sql', '0018_session_replacement_acceptance.sql', '0019_stok_opname_form_history.sql', '0020_session_company_name.sql',
  ]) {
    sqlite.exec(readFileSync(`migrations/${migration}`, 'utf8'));
  }
  sqlite.exec(`
    INSERT INTO stock_count_sessions (id, warehouse_name, snapshot_at, source_filename, status, locked_by, lock_token, created_by, workflow_status, revision, verified_revision, mutation_nonce)
      VALUES (1, 'WH', '2026-01-01', 'snapshot.xlsx', 'active', 'reviewer', 'lock', 'reviewer', 'verified', 1, 1, 'nonce-1');
    INSERT INTO stock_count_lines (id, session_id, line_order, code_key, item_code, item_name, unit, expected_micros, counted_micros, tracking_type)
      VALUES (10, 1, 0, '001', '001', 'Item', 'pcs', 10000000, 10000000, 'lot');
    INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros, expiration_date)
      VALUES (10, 'A', 'A', 10000000, '2027-01-01');
  `);
});
afterEach(() => sqlite.close());

describe('session replacement', () => {
  it('signs an issuance and atomically replaces the complete result', async () => {
    const db = database();
    const issued = await issueSessionReplacement(db, 'test-secret', 1, 'operator@example.com');
    expect(issued.identity.snapshotNonce).toBe('nonce-1');
    const form = { identity: issued.identity, rows: [row] };
    const preview = await previewSessionReplacement(db, 'test-secret', 1, 'operator@example.com', form);
    expect(preview.changedCount).toBe(1);
    const replaced = await replaceSessionReplacement(db, 'test-secret', 1, 'operator@example.com', form, {
      typedSessionId: '1', revision: 1, nonce: 'nonce-1', rowsHash: preview.rowsHash,
    });
    expect(replaced.toRevision).toBe(2);
    expect(sqlite.prepare('SELECT revision, verified_revision FROM stock_count_sessions WHERE id = 1').get()).toMatchObject({ revision: 2, verified_revision: 2 });
    expect(sqlite.prepare('SELECT counted_micros FROM stock_count_lines WHERE id = 10').get()).toMatchObject({ counted_micros: 13000000 });
    expect(sqlite.prepare('SELECT quantity_micros FROM stock_count_tracking_entries WHERE line_id = 10').get()).toMatchObject({ quantity_micros: 13000000 });
    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM stock_count_session_replacements').get()).toMatchObject({ count: 1 });
  });

  it('rejects replay, changed immutable data and non-accepted status without writes', async () => {
    const db = database();
    const issued = await issueSessionReplacement(db, 'test-secret', 1, 'operator@example.com');
    const form = { identity: issued.identity, rows: [{ ...row, status: 'TIDAK SESUAI' }] };
    await expect(previewSessionReplacement(db, 'test-secret', 1, 'operator@example.com', form)).rejects.toBeInstanceOf(SessionReplacementError);
    expect(sqlite.prepare('SELECT revision, counted_micros FROM stock_count_sessions JOIN stock_count_lines ON stock_count_lines.session_id = stock_count_sessions.id WHERE stock_count_sessions.id = 1').get()).toMatchObject({ revision: 1, counted_micros: 10000000 });
    const valid = { identity: issued.identity, rows: [row] };
    const preview = await previewSessionReplacement(db, 'test-secret', 1, 'operator@example.com', valid);
    await replaceSessionReplacement(db, 'test-secret', 1, 'operator@example.com', valid, { typedSessionId: '1', revision: 1, rowsHash: preview.rowsHash });
    await expect(previewSessionReplacement(db, 'test-secret', 1, 'operator@example.com', valid)).rejects.toBeInstanceOf(SessionReplacementError);
  });
});
