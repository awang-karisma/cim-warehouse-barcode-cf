import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as WarehouseSession from '../warehouse-session';
import { buildExportWorkbookBlob, buildReconciliationReportWorkbookBlob } from '../../lib/warehouse-xlsx-export';
import { readExcelSheet } from '../../lib/excel-import';
import {
  correctStockLine,
  deleteStockSession,
  getStockExportRows,
  getStockReconciliationReport,
  getStockSession,
  getStockReconciliationSession,
  getPreviousResults,
  importPreviousResults,
  getStockReferenceReview,
  getStockExportReadiness,
  recordStockExport,
  recordStockReconciliationReport,
  getStockExportHistory,
  setStockReferenceReuse as setStockReferenceReuseAction,
  listStockEvents,
  listStockSessions,
  recordStockTracking,
  replaceStockPendingIssues,
  replaceStockTrackingEntries,
  replaceStockExpirationEntries,
  scanStockSession,
  setStockBlindMode,
  setStockExpirationRequired,
  setStockTracking,
  takeOverStockSession,
  submitStockSession,
  verifyStockSession,
  returnStockSession,
  acquireStockSession,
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
async function setStockReferenceReuse(id: number, lineId: number, token: string, confirmed: boolean, unit: string) {
  const readiness = await getStockExportReadiness(id);
  if (!readiness.ok) throw new Error('expected readiness');
  return setStockReferenceReuseAction(id, lineId, token, confirmed, unit, readiness.data.snapshot_nonce);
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
  sqlite.exec(readFileSync('migrations/0008_stock_tracking_expiration.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0009_native_snapshot_reference.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0010_stock_dispatch_evidence.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0011_stock_session_verification.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0012_stock_reference_reuse.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0013_stock_export_history.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0015_previous_results.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0016_pending_movements.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0017_session_replacement.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0018_session_replacement_acceptance.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0019_stok_opname_form_history.sql', 'utf8'));
  sqlite.exec(readFileSync('migrations/0020_session_company_name.sql', 'utf8'));
  context.email = 'admin@example.com';
  context.event = {
    request: new Request('https://example.com/', { method: 'POST' }),
    response: { headers: new Headers() },
    locals: { warehouseBindings: { DB: database(), GOOGLE_CLIENT_ID: 'client', JWT_SECRET: 'a'.repeat(32), SUPERADMIN_EMAILS: 'super@example.com' } },
  };
});

afterEach(() => sqlite.close());
it('stores previous results only under the current lock and never changes observations', async () => {
  sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com' WHERE id = 1`);
  const before = await getStockReconciliationSession(1, 'token1');
  if (!before.ok) throw new Error(before.message);
  const data = { suggestions: { ITEM: [{ identifier: 'OLD', expiration_date: '2027-02-28' }] }, brands: { ITEM: 'Brand' } };
  const nonce = before.data.snapshot_nonce!;
  expect(await importPreviousResults(1, 'invalid', nonce, 'old.xlsx', data)).toMatchObject({ ok: false });
  expect(await importPreviousResults(1, 'token1', nonce, 'old.xlsx', data)).toMatchObject({ ok: true });
  expect(await importPreviousResults(1, 'token1', nonce, 'old.xlsx', data)).toMatchObject({ ok: false });
  expect(await getPreviousResults(1)).toMatchObject({ ok: true, data });
  expect(await getStockReconciliationSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: before.data.lines } });
});

describe('Previous Results boundaries', () => {
  const data = { suggestions: { ITEM: [{ identifier: 'OLD', expiration_date: '2027-02-28' }] }, brands: { ITEM: 'Brand' } };
  async function lockSession() {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com' WHERE id = 1`);
    const detail = await getStockReconciliationSession(1, 'token1');
    if (!detail.ok) throw new Error(detail.message);
    return detail.data.snapshot_nonce!;
  }

  it('keeps suggestions inside their own session', async () => {
    const nonce = await lockSession();
    expect(await importPreviousResults(1, 'token1', nonce, 'old.xlsx', data)).toMatchObject({ ok: true });
    expect(await getPreviousResults(1)).toMatchObject({ ok: true, data });
    expect(await getPreviousResults(2)).toMatchObject({ ok: true, data: null });
    // A suggestion for a code outside the session is refused.
    const fresh = await getStockReconciliationSession(1, 'token1');
    if (!fresh.ok) throw new Error(fresh.message);
    expect(await importPreviousResults(1, 'token1', fresh.data.snapshot_nonce!, 'old.xlsx', { suggestions: { OTHER: [{ identifier: 'X', expiration_date: null }] }, brands: {} })).toMatchObject({ ok: false, status: 422 });
  });

  it('refuses an import without opname:write or session visibility', async () => {
    const nonce = await lockSession();
    sqlite.exec(`INSERT INTO roles (name) VALUES ('viewer'), ('own-writer'); UPDATE users SET role = 'viewer' WHERE email = 'user@example.com'; UPDATE users SET role = 'own-writer' WHERE email = 'super@example.com'`);
    await setRolePermissions(database(), Number(sqlite.prepare(`SELECT id FROM roles WHERE name = 'viewer'`).get()?.id), ['opname:read-all']);
    await setRolePermissions(database(), Number(sqlite.prepare(`SELECT id FROM roles WHERE name = 'own-writer'`).get()?.id), ['opname:read', 'opname:write']);
    context.email = 'user@example.com';
    expect(await importPreviousResults(1, 'token1', nonce, 'old.xlsx', data)).toMatchObject({ ok: false, status: 403 });
    context.event = { ...(context.event as object), locals: { warehouseBindings: { DB: database(), GOOGLE_CLIENT_ID: 'client', JWT_SECRET: 'a'.repeat(32), SUPERADMIN_EMAILS: '' } } };
    context.email = 'super@example.com';
    expect(await importPreviousResults(1, 'token1', nonce, 'old.xlsx', data)).toMatchObject({ ok: false, status: 404 });
    expect(count('stock_count_previous_results')).toBe(0);
  });

  it('never makes an item exportable from suggestions alone', async () => {
    sqlite.exec(`UPDATE stock_count_lines SET tracking_type = 'lot', expiration_required = 0, counted_micros = 2000000 WHERE id = 11`);
    const nonce = await lockSession();
    const before = await getStockExportReadiness(1);
    if (!before.ok) throw new Error(before.message);
    expect(await importPreviousResults(1, 'token1', nonce, 'old.xlsx', { suggestions: { ITEM: [{ identifier: 'OLD', expiration_date: null }] }, brands: {} })).toMatchObject({ ok: true });
    const after = await getStockExportReadiness(1);
    if (!after.ok) throw new Error(after.message);
    expect(after.data.lines.map(({ blockers, allocations }) => ({ blockers, allocations }))).toEqual(before.data.lines.map(({ blockers, allocations }) => ({ blockers, allocations })));
    expect(after.data.lines[0].blockers.length).toBeGreaterThan(0);
    expect(after.data.lines[0].allocations.map((entry) => entry.identifier)).not.toContain('OLD');
    expect(count('stock_count_tracking_entries', 'line_id = 11')).toBe(1);
  });
});

describe('session verification', () => {
  it('allows the local bypass identity to review its own work and access other creators\' sessions', async () => {
    context.event = {
      request: new Request('http://localhost/opname', { method: 'POST' }),
      response: { headers: new Headers() },
      locals: { warehouseBindings: { DB: database(), GOOGLE_CLIENT_ID: '' } },
    };
    sqlite.exec(`DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await getStockSession(2)).toMatchObject({ ok: true, data: { status: 'completed' } });
    const takeover = await takeOverStockSession(1);
    if (!takeover.ok) throw new Error(takeover.message);
    const token = takeover.data.lock_token;
    expect(await correctStockLine(1, 11, token, '1')).toMatchObject({ ok: true });
    expect(await submitStockSession(1, token, 1)).toMatchObject({ ok: true });
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true, data: { verified_by: 'auth-bypass' } });
    const readiness = await getStockExportReadiness(1);
    if (!readiness.ok) throw new Error(readiness.message);
    expect(await getStockReconciliationReport(1, 1, readiness.data.snapshot_nonce)).toMatchObject({ ok: true });
    expect(await deleteStockSession(2, 'completed')).toMatchObject({ ok: true });
  });
  it('exports the exact verified reconciled quantity and real lot allocations', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    const readiness = await getStockExportReadiness(1);
    if (!readiness.ok) throw new Error('expected readiness');
    expect(await getStockExportRows(1, 1, readiness.data.snapshot_nonce)).toMatchObject({ ok: true, data: { rows: [['Item', 'ITEM', 'pcs', '1', 'YA', 'YA', 'A', '1']] } });
  });
  it('writes the verified matched and dispatched allocations in the eight native cells', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET item_code = '000123', item_name = 'Test Item', unit = 'PCS', expected_micros = 2000000, counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET identifier = '000LOT', identifier_key = '000lot', quantity_micros = 1000000 WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_pending_issues (line_id, reference, quantity_micros, recipient, tracking_entries) VALUES (11, 'SJ-1', 1000000, 'Customer', '[{"identifier":"LOT-B","quantity":"1"}]')`);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    const ready = await getStockExportReadiness(1);
    if (!ready.ok) throw new Error('expected readiness');
    const output = await getStockExportRows(1, 1, ready.data.snapshot_nonce);
    if (!output.ok) throw new Error(output.message);
    const sheet = await readExcelSheet(await buildExportWorkbookBlob(output.data.rows), 'Hasil Stok Opname');
    expect(sheet.rows[0]).toEqual(['Nama Barang', 'Kode', 'Unit', 'Kuantitas', 'No. Seri/Produksi Aktif', 'Merupakan No. Produksi', 'Nomor Unik/Produksi', 'Kuantitas Nomor Produksi']);
    expect(sheet.rows[1]).toEqual(['Test Item', '000123', 'PCS', { raw: '2' }, 'YA', 'YA', '000LOT;LOT-B', '1;1']);
    expect(await getStockExportRows(1, 2, ready.data.snapshot_nonce)).toMatchObject({ ok: false, status: 409 });
    expect(await getStockExportRows(1, 1, 'stale')).toMatchObject({ ok: false, status: 409 });
  });
  it('exports a real zero Lot result but blocks ambiguous identifiers and unverified snapshots', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET expected_micros = 0, counted_micros = 0, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await getStockExportRows(1, 1, 'stale')).toMatchObject({ ok: false, status: 409 });
    await submitStockSession(1, 'token1', 1);
    context.email = 'super@example.com';
    await verifyStockSession(1, 1);
    const ready = await getStockExportReadiness(1);
    if (!ready.ok) throw new Error('expected readiness');
    expect(await getStockExportRows(1, 1, ready.data.snapshot_nonce)).toMatchObject({ ok: true, data: { rows: [['Item', 'ITEM', 'pcs', '0', 'YA', 'YA', '', '']] } });
    await returnStockSession(1, 1, true);
    expect(await getStockExportRows(1, 1, ready.data.snapshot_nonce)).toMatchObject({ ok: false, status: 409 });
  });
  it('rejects ambiguous native allocation delimiters and insufficient Export authority', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET identifier = 'LOT;BAD', identifier_key = 'lot;bad' WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    await submitStockSession(1, 'token1', 1);
    context.email = 'super@example.com';
    await verifyStockSession(1, 1);
    const ready = await getStockExportReadiness(1);
    if (!ready.ok) throw new Error('expected readiness');
    expect(ready.data.ready).toBe(false);
    expect(await getStockExportRows(1, 1, ready.data.snapshot_nonce)).toMatchObject({ ok: false, status: 409 });
    sqlite.exec(`INSERT INTO roles (name) VALUES ('viewer'); UPDATE users SET role = 'viewer' WHERE email = 'user@example.com'`);
    await setRolePermissions(database(), Number(sqlite.prepare(`SELECT id FROM roles WHERE name = 'viewer'`).get()?.id), ['opname:read-all']);
    context.email = 'user@example.com';
    expect(await getStockExportRows(1, 1, ready.data.snapshot_nonce)).toMatchObject({ ok: false, status: 403 });
    expect(await recordStockExport(1, 1, ready.data.snapshot_nonce)).toMatchObject({ ok: false, status: 403 });
  });
  it('requires acknowledgement of the latest generated Accurate output before return', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    await submitStockSession(1, 'token1', 1);
    context.email = 'super@example.com';
    await verifyStockSession(1, 1);
    const ready = await getStockExportReadiness(1);
    if (!ready.ok) throw new Error('expected readiness');
    expect(await recordStockExport(1, 1, ready.data.snapshot_nonce)).toMatchObject({ ok: true });
    const history = await getStockExportHistory(1);
    if (!history.ok) throw new Error('expected export history');
    expect(history.data).toMatchObject([{ revision: 1, output_type: 'accurate_import', actor: 'super@example.com' }]);
    expect(await returnStockSession(1, 1, false)).toMatchObject({ ok: false, status: 409 });
    await recordStockExport(1, 1, ready.data.snapshot_nonce);
    expect(await returnStockSession(1, 1, false, undefined, history.data[0].id)).toMatchObject({ ok: false, status: 409 });
    const latest = await getStockExportHistory(1);
    if (!latest.ok) throw new Error('expected export history');
    expect(await returnStockSession(1, 1, false, undefined, latest.data[0].id)).toMatchObject({ ok: true });
    expect(await recordStockExport(1, 1, ready.data.snapshot_nonce)).toMatchObject({ ok: false, status: 409 });
  });
  it('separates quantity verification from incomplete tracking readiness', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'unknown' WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { ready: false, revision: 1, lines: [{ item_code: 'ITEM', blockers: expect.arrayContaining(['Tracking Type is unclassified']) }] } });
  });
  it('downloads a distinct report for a verified revision with incomplete tracking', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'unknown', expiration_required = NULL WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    const readiness = await getStockExportReadiness(1);
    if (!readiness.ok) throw new Error('expected readiness');
    expect(readiness.data.ready).toBe(false);
    const report = await getStockReconciliationReport(1, 1, readiness.data.snapshot_nonce);
    expect(report).toMatchObject({ ok: true, data: { revision: 1, snapshot_nonce: readiness.data.snapshot_nonce, metadata: { warehouse_name: 'A', source_filename: 'a.xlsx', verified_by: 'super@example.com' }, rows: [{ item_code: 'ITEM', physical_qty: '1', physical_quantity_state: 'recorded', dispatch_qty: '0', dispatch_quantity_state: 'none', quantity_status: 'matched', tracking_type: 'unknown', allocation_provenance: 'actual', blockers: expect.stringContaining('Tracking Type is unclassified') }] } });
    if (!report.ok) throw new Error('expected report');
    expect(report.data.rows[0]).toMatchObject({ expiration_flags: '', blockers: expect.stringContaining('Expiration requirement is unclassified') });
    const sheet = await readExcelSheet(await buildReconciliationReportWorkbookBlob(report.data), 'Reconciliation Report');
    expect(sheet.rows.some(row => row.includes('Reconciliation Report'))).toBe(true);
    const header = sheet.rows.find(row => row.includes('Kuantitas Diharapkan'));
    expect(header).toEqual(['Kode', 'Nama Barang', 'Unit', 'Kuantitas Diharapkan', 'Kuantitas Fisik', 'Status Kuantitas Fisik', 'Kuantitas Pengiriman', 'Status Kuantitas Pengiriman', 'Kuantitas Rekonsiliasi', 'Jenis Pelacakan', 'Pelacakan Fisik', 'Pelacakan Pengiriman', 'Alokasi Akuntansi', 'Provenance Alokasi', 'Sumber Referensi', 'Bukti Penerimaan', 'Tanggal Kedaluwarsa', 'Flag Tanggal Kedaluwarsa']);
    expect(sheet.rows.flat().join(' ')).not.toContain('Tracking Type is unclassified');
    expect(await recordStockReconciliationReport(1, 1, readiness.data.snapshot_nonce)).toMatchObject({ ok: true });
    expect(await getStockExportHistory(1)).toMatchObject({ ok: true, data: [{ revision: 1, output_type: 'reconciliation_report', actor: 'super@example.com' }] });
    expect(await getStockExportRows(1, 1, readiness.data.snapshot_nonce)).toMatchObject({ ok: false, status: 409 });
    expect(await getStockReconciliationReport(1, 1, 'stale')).toMatchObject({ ok: false, status: 409 });
    sqlite.exec(`INSERT INTO roles (name) VALUES ('report-viewer'); UPDATE users SET role = 'report-viewer' WHERE email = 'user@example.com'`);
    await setRolePermissions(database(), Number(sqlite.prepare(`SELECT id FROM roles WHERE name = 'report-viewer'`).get()?.id), ['opname:read-all']);
    context.email = 'user@example.com';
    expect(await getStockReconciliationReport(1, 1, readiness.data.snapshot_nonce)).toMatchObject({ ok: false, status: 403 });
  });
  it('rejects reuse confirmation when the displayed evidence has changed', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff)
        VALUES (1, 1, 'ref.xlsx', 'ITEM', 'Item', 'report', 5, 'A', '2026-01-01');
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row) VALUES (1, 'A', 1000000, 8)`);
    const displayed = await getStockExportReadiness(1);
    if (!displayed.ok) throw new Error('expected readiness');
    expect(displayed.data.lines[0]).not.toHaveProperty('evidence');
    expect(await getStockReconciliationSession(1, 'token1')).toMatchObject({ ok: true, data: { snapshot_nonce: displayed.data.snapshot_nonce } });
    expect(await correctStockLine(1, 11, 'token1', '2')).toMatchObject({ ok: true });
    expect(await setStockReferenceReuseAction(1, 11, 'token1', true, 'pcs', displayed.data.snapshot_nonce)).toMatchObject({ ok: false, status: 409 });
    expect(count('stock_count_reference_reuse', 'line_id = 11')).toBe(0);
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ reference_confirmed: false, confirmed_by: null }] } });
  });
  it('reports an out-of-range legacy reference quantity as an item blocker', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row)
        VALUES (1, 1, 'legacy.xlsx', 'ITEM', 'Item', 'report', 5);
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row) VALUES (1, 'A', 999000000000000001, 8)`);
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { ready: false, lines: [{ item_code: 'ITEM', blockers: expect.arrayContaining(['Reference quantity is invalid or out of range: A']) }] } });
  });
  it('reports out-of-range reference totals and malformed legacy dispatch allocations', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row)
        VALUES (1, 1, 'legacy.xlsx', 'ITEM', 'Item', 'report', 5);
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row)
        VALUES (1, 'A', 600000000000000000, 8), (1, 'B', 600000000000000000, 9)`);
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Tracking Reference total is out of range']) }] } });
    sqlite.exec(`DELETE FROM stock_count_reference_reports WHERE id = 1;
      INSERT INTO stock_count_pending_issues (line_id, reference, quantity_micros, recipient, tracking_entries) VALUES (11, 'SJ', 1000000, 'Customer', '[{"identifier":"X","quantity":"invalid"}]')`);
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Dispatch identifier quantity is invalid or out of range: SJ / X']) }] } });
  });
  it('reuses only explicitly confirmed reference evidence and freezes the verified decision', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET quantity_micros = 500000 WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff)
        VALUES (1, 1, 'reference.xlsx', 'ITEM', 'Item', 'report', 5, 'A', '2026-01-01');
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row) VALUES (1, 'A', 1000000, 8)`);
    expect(await setStockReferenceReuse(1, 11, 'token1', true, 'pcs')).toMatchObject({ ok: true, data: { lines: [{ reference_confirmed: true, blockers: [] }] } });
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    const verified = await getStockExportReadiness(1);
    expect(verified).toMatchObject({ ok: true, data: { ready: true, revision: 1, verified_revision: 1, snapshot_nonce: expect.any(String), lines: [{ allocations: [{ identifier: 'A', quantity: '1', provenance: 'reference' }] }] } });
    expect(await setStockReferenceReuse(1, 11, 'token1', false, '')).toMatchObject({ ok: false, status: 409 });
    const returned = await returnStockSession(1, 1, true);
    expect(returned).toMatchObject({ ok: true, data: { session: { revision: 2, verified_revision: null } } });
    const current = await getStockExportReadiness(1);
    expect(current).toMatchObject({ ok: true, data: { ready: false, revision: 2, verified_revision: null } });
    if (!verified.ok || !current.ok) throw new Error('expected readiness');
    expect(current.data.snapshot_nonce).not.toBe(verified.data.snapshot_nonce);
  });
  it('blocks unproven or mismatched reference scope without blocking complete actual tracking', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET quantity_micros = 500000 WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row)
        VALUES (1, 1, 'old.xlsx', 'ITEM', 'Item', 'report', 5);
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row) VALUES (1, 'A', 1000000, 8)`);
    expect(await setStockReferenceReuse(1, 11, 'token1', true, 'pcs')).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Tracking Reference warehouse or cutoff is unproven']) }] } });
    sqlite.exec(`UPDATE stock_count_reference_reports SET source_warehouse = 'other', source_cutoff = '2026-01-01' WHERE id = 1`);
    expect(await setStockReferenceReuse(1, 11, 'token1', true, 'pcs')).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Tracking Reference warehouse or cutoff conflicts with Snapshot']) }] } });
    sqlite.exec(`UPDATE stock_count_reference_reports SET source_warehouse = 'A', source_unit = 'BOX' WHERE id = 1`);
    expect(await setStockReferenceReuse(1, 11, 'token1', true, 'pcs')).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Tracking Reference unit conflicts with Snapshot']) }] } });
    expect(await setStockReferenceReuse(1, 11, 'token1', true, 'BOX')).toMatchObject({ ok: false, status: 422 });
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [{ identifier: 'A', quantity: '1' }], [{ identifier: 'A', quantity: '0.5', expiration_date: null }])).toMatchObject({ ok: true });
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { ready: true, lines: [{ reference_confirmed: false, allocations: [{ identifier: 'A', provenance: 'actual' }] }] } });
  });
  it('accepts a fully identified dispatch despite a stale reference and blocks missing dispatch identifiers', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 0, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row)
        VALUES (1, 1, 'old.xlsx', 'ITEM', 'Item', 'report', 5);
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row) VALUES (1, 'OLD', 2000000, 8)`);
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ-1', recipient: 'Customer', quantity: '1' }])).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Dispatch identifiers incomplete: SJ-1']) }] } });
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ-1', recipient: 'Customer', quantity: '1', tracking_entries: [{ identifier: 'NEW', quantity: '1' }] }])).toMatchObject({ ok: true });
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { ready: true, lines: [{ allocations: [{ identifier: 'NEW', quantity: '1', provenance: 'actual' }] }] } });
  });
  it.each([
    { reference: '-', quantity: 1000000, actual: 'A', actualDate: null, referenceDate: null, issue: 'Tracking Reference is missing, ambiguous or has an inconsistent total' },
    { reference: 'B', quantity: 1000000, actual: 'A', actualDate: null, referenceDate: null, issue: 'Tracking Reference contradicts actual allocation: A' },
    { reference: 'A', quantity: 2000000, actual: 'A', actualDate: null, referenceDate: null, issue: 'Tracking Reference is missing, ambiguous or has an inconsistent total' },
    { reference: 'A', quantity: 1000000, actual: 'A', actualDate: '2027-01-01', referenceDate: '2028-01-01', issue: 'Tracking Reference contradicts actual allocation: A' },
  ])('blocks contradictory reference evidence: $issue', async ({ reference, quantity, actual, actualDate, referenceDate, issue }) => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff)
        VALUES (1, 1, 'ref.xlsx', 'ITEM', 'Item', 'report', 5, 'A', '2026-01-01')`);
    sqlite.prepare(`UPDATE stock_count_tracking_entries SET identifier = ?, quantity_micros = 500000, expiration_date = ? WHERE line_id = 11`).run(actual, actualDate);
    sqlite.prepare(`INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, expiration_date, source_row) VALUES (1, ?, ?, ?, 8)`).run(reference, quantity, referenceDate);
    expect(await setStockReferenceReuse(1, 11, 'token1', true, 'pcs')).toMatchObject({ ok: true, data: { lines: [{ allocations: [], blockers: expect.arrayContaining([issue]) }] } });
  });
  it('reuses a complete reference with partial physical observations and fully documented dispatch', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET expected_micros = 2000000, counted_micros = 1000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET quantity_micros = 500000 WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff)
        VALUES (1, 1, 'ref.xlsx', 'ITEM', 'Item', 'report', 5, 'A', '2026-01-01');
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row) VALUES (1, 'A', 1000000, 8), (1, 'B', 1000000, 9)`);
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ-1', recipient: 'Customer', quantity: '1', tracking_entries: [{ identifier: 'B', quantity: '1' }] }])).toMatchObject({ ok: true });
    expect(await setStockReferenceReuse(1, 11, 'token1', true, 'pcs')).toMatchObject({ ok: true, data: { lines: [{ blockers: [], allocations: [{ identifier: 'A', quantity: '1' }, { identifier: 'B', quantity: '1' }] }] } });
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ-1', recipient: 'Customer', quantity: '1', tracking_entries: [{ identifier: 'C', quantity: '1' }] }])).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ reference_confirmed: false, blockers: expect.arrayContaining(['Physical identifiers do not cover Physical Quantity']) }] } });
  });
  it('keeps physical expiration gaps blocking while reporting changed and new lot dates on complete actual allocations', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'lot', expiration_required = 1 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff)
        VALUES (1, 1, 'ref.xlsx', 'ITEM', 'Item', 'report', 5, 'A', '2026-01-01');
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, expiration_date, source_row) VALUES (1, 'A', 1000000, '2027-01-01', 8)`);
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Physical Expiration Date is missing']) }] } });
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [{ identifier: 'A', quantity: '1', expiration_date: '2028-01-01' }], [{ identifier: 'A', quantity: '1', expiration_date: null }])).toMatchObject({ ok: true });
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { ready: true, lines: [{ warnings: expect.arrayContaining(['Expiration Date differs: A']), allocations: [{ identifier: 'A', expiration_date: '2028-01-01', provenance: 'actual' }] }] } });
    const returned = await returnStockSession(1, 1, true);
    expect(returned).toMatchObject({ ok: true });
    if (!returned.ok) throw new Error('expected return');
    expect(await replaceStockTrackingEntries(1, 11, returned.data.lock_token, [{ identifier: 'NEW', quantity: '1', expiration_date: '2029-01-01' }], [{ identifier: 'A', quantity: '1', expiration_date: '2028-01-01' }])).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { ready: false, lines: [{ blockers: [], warnings: expect.arrayContaining(['New identifier: NEW']) }] } });
  });

  it('compares documented dispatch dates with reference dates without guessing missing identifiers', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 0, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff)
        VALUES (1, 1, 'ref.xlsx', 'ITEM', 'Item', 'report', 5, 'A', '2026-01-01');
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, expiration_date, source_row) VALUES (1, 'A', 1000000, '2027-01-01', 8)`);
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ-1', recipient: 'Customer', quantity: '1', expiration_date: '2028-01-01' }])).toMatchObject({ ok: true });
    expect(await setStockReferenceReuse(1, 11, 'token1', true, 'pcs')).toMatchObject({ ok: true, data: { lines: [{ allocations: [], blockers: expect.arrayContaining(['Tracking Reference contradicts documented Expiration Date: 2028-01-01']) }] } });
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ-1', recipient: 'Customer', quantity: '1', expiration_date: '2027-01-01', tracking_entries: [{ identifier: 'A', quantity: '1', expiration_date: '2028-01-01' }] }])).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Dispatch Expiration Date conflicts: SJ-1']) }] } });
  });

  it('preserves a legitimate fractional shortage with complete actual lot allocation', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 750001, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET quantity_micros = 750001 WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { ready: false, lines: [{ blockers: expect.arrayContaining([expect.stringContaining('Unresolved difference')]), allocations: [{ identifier: 'A', quantity: '0.750001', provenance: 'actual' }] }] } });
  });
  it('requires distinct unit-sized serial allocations and refuses duplicate reference identities', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET expected_micros = 2000000, counted_micros = 2000000, tracking_type = 'serial', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros) VALUES (11, 'B', 'b', 1000000);
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff)
        VALUES (1, 1, 'ref.xlsx', 'ITEM', 'Item', 'report', 5, 'A', '2026-01-01');
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row) VALUES (1, 'A', 1000000, 8), (1, 'A', 1000000, 9)`);
    expect(await setStockReferenceReuse(1, 11, 'token1', true, 'pcs')).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Tracking Reference is missing, ambiguous or has an inconsistent total']) }] } });
    expect(await setStockReferenceReuse(1, 11, 'token1', false, '')).toMatchObject({ ok: true });
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { ready: true, lines: [{ warnings: expect.arrayContaining(['Serial numbers differ from the Tracking Reference; check the final identifiers before exporting']), allocations: [{ identifier: 'A', quantity: '1', provenance: 'actual' }, { identifier: 'B', quantity: '1', provenance: 'actual' }] }] } });
  });
  it('blocks None tracking when duplicate reference groups contain identifiers', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'none', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff)
        VALUES (1, 1, 'ref-a.xlsx', 'ITEM', 'Item', 'report', 5, 'A', '2026-01-01'), (2, 1, 'ref-b.xlsx', 'ITEM', 'Item', 'report', 8, 'A', '2026-01-01');
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row) VALUES (1, 'LOT-A', 1000000, 6), (2, 'LOT-B', 1000000, 9)`);
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Tracking identifiers conflict with None']) }] } });
  });

  it.each(['A', 'OTHER'])('checks observed serial %s against the unchanged scoped balance', async (identifier) => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000, tracking_type = 'serial', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff, source_unit)
        VALUES (1, 1, 'ref.xlsx', 'ITEM', 'Item', 'report', 5, 'A', '2026-01-01', 'pcs');
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row) VALUES (1, 'A', 1000000, 8)`);
    sqlite.prepare('UPDATE stock_count_tracking_entries SET identifier = ?, identifier_key = ? WHERE line_id = 11').run(identifier, identifier.toLowerCase());
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    const readiness = await getStockExportReadiness(1);
    expect(readiness).toMatchObject({ ok: true, data: { ready: true, lines: [{ allocations: [{ identifier, provenance: 'actual' }], ...(identifier === 'OTHER' ? { warnings: expect.arrayContaining(['Serial numbers differ from the Tracking Reference; check the final identifiers before exporting']) } : {}) }] } });
    if (!readiness.ok) throw new Error('Readiness request failed');
    const result = await getStockExportRows(1, 1, readiness.data.snapshot_nonce);
    expect(result).toMatchObject({ ok: true, data: { rows: [['Item', 'ITEM', 'pcs', '1', 'YA', '', identifier, '']] } });
  });

  it('blocks fractional serial evidence even if the reconciled total matches', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 500000, tracking_type = 'serial', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET quantity_micros = 500000 WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ blockers: expect.arrayContaining(['Invalid identifier allocation: A']) }] } });
  });
  it('submits unresolved counts but verifies only a resolved submitted revision', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true, data: { status: 'submitted', revision: 1, lines: [{ expected_qty: null, variance: null }] } });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: false, status: 409 });
    expect(await returnStockSession(1, 1, true)).toMatchObject({ ok: true, data: { session: { status: 'active', revision: 2, lines: [{ expected_qty: null, variance: null }] } } });
  });
  it('enforces contributors, independent grants, frozen writes and return lock transfer', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET created_by = 'admin@example.com', locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      INSERT INTO stock_count_contributors (session_id, actor) VALUES (1, 'admin@example.com');
      UPDATE stock_count_lines SET counted_micros = 500000, tracking_type = 'unknown' WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO roles (name) VALUES ('reviewer'); UPDATE users SET role = 'reviewer' WHERE email = 'user@example.com'`);
    const roleId = Number(sqlite.prepare(`SELECT id FROM roles WHERE name = 'reviewer'`).get()?.id);
    await setRolePermissions(database(), roleId, ['opname:read-all', 'opname:review']);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true, data: { status: 'submitted', locked_by: '' } });
    expect(await scanStockSession(1, 'token1', 'ITEM')).toMatchObject({ ok: false, status: 409 });
    expect(await takeOverStockSession(1)).toMatchObject({ ok: false, status: 409 });
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: false, status: 403 });
    context.email = 'user@example.com';
    expect(await verifyStockSession(1, 2)).toMatchObject({ ok: false, status: 409 });
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true, data: { status: 'verified', verified_revision: 1, verified_by: 'user@example.com' } });
    expect(await returnStockSession(1, 1, true)).toMatchObject({ ok: false, status: 403 });
    expect(await returnStockSession(1, 1, false, 'recount')).toMatchObject({ ok: true, data: { session: { status: 'active', revision: 2, locked_by: '', verified_by: null } } });
    expect(await scanStockSession(1, 'token1', 'ITEM')).toMatchObject({ ok: false, status: 403 });
    context.email = 'admin@example.com';
    const acquired = await acquireStockSession(1);
    expect(acquired).toMatchObject({ ok: true, data: { session: { is_lock_owner: true } } });
    if (!acquired.ok) throw new Error('expected lock');
    expect(await submitStockSession(1, acquired.data.lock_token, 1)).toMatchObject({ ok: false, status: 409 });
    expect(await submitStockSession(1, acquired.data.lock_token, 2)).toMatchObject({ ok: true });
    context.email = 'user@example.com';
    await setRolePermissions(database(), roleId, ['opname:read-all', 'opname:self-approve']);
    expect(await verifyStockSession(1, 2)).toMatchObject({ ok: false, status: 403 });
    await setRolePermissions(database(), roleId, ['opname:read-all', 'opname:review', 'opname:write']);
    const returned = await returnStockSession(1, 2, true);
    expect(returned).toMatchObject({ ok: true, data: { session: { revision: 3, is_lock_owner: true } } });
    if (!returned.ok) throw new Error('expected return');
    expect(await correctStockLine(1, 11, returned.data.lock_token, '2')).toMatchObject({ ok: true });
    expect(await submitStockSession(1, returned.data.lock_token, 3)).toMatchObject({ ok: true });
    expect(await verifyStockSession(1, 3)).toMatchObject({ ok: false, status: 403 });
    await setRolePermissions(database(), roleId, ['opname:read-all', 'opname:self-approve']);
    expect(await verifyStockSession(1, 3)).toMatchObject({ ok: true, data: { status: 'verified', revision: 3 } });
  });

  it('does not treat an unrecorded actor as a legacy contributor', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000 WHERE id = 11;
      INSERT INTO roles (name) VALUES ('reviewer'); UPDATE users SET role = 'reviewer' WHERE email = 'user@example.com'`);
    const roleId = Number(sqlite.prepare(`SELECT id FROM roles WHERE name = 'reviewer'`).get()?.id);
    await setRolePermissions(database(), roleId, ['opname:read-all', 'opname:review']);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'user@example.com';
    expect(await getStockSession(1)).toMatchObject({ ok: true, data: { can_review: false } });
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: false, status: 403 });
    await setRolePermissions(database(), roleId, ['opname:read-all', 'opname:self-approve']);
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: false, status: 403 });
    expect(await returnStockSession(1, 1, false)).toMatchObject({ ok: false, status: 403 });
    await setRolePermissions(database(), roleId, ['opname:read-all', 'opname:review', 'opname:self-approve']);
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
  });

  it('accepts an exactly fully dispatched uncounted item without requiring tracking', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = NULL, tracking_type = 'unknown' WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ', recipient: 'Clinic', quantity: '1' }])).toMatchObject({ ok: true });
    expect(await getStockReconciliationSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ quantity_status: 'fully_dispatched' }] } });
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true, data: { status: 'verified', lines: [{ counted_qty: null, expected_qty: null }] } });
    expect(await getStockReconciliationSession(1)).toMatchObject({ ok: true, data: { lines: [{ proposed_reconciled_qty: '1' }] } });
    expect(await getStockExportRows(1)).toMatchObject({ ok: false, status: 409 });
    expect(await deleteStockSession(1, 'submitted')).toMatchObject({ ok: false, status: 409 });
    expect(await deleteStockSession(1, 'verified')).toMatchObject({ ok: true });
    expect(await getStockSession(2)).toMatchObject({ ok: true, data: { status: 'completed', verified_by: null } });
  });

  it('preserves direct-ID visibility and denies stale tokens after return', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000 WHERE id = 11`);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'user@example.com';
    expect(await getStockSession(1)).toMatchObject({ ok: false, status: 404 });
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: false, status: 404 });
    expect(await returnStockSession(1, 1, false)).toMatchObject({ ok: false, status: 404 });
    context.email = 'super@example.com';
    expect(await returnStockSession(1, 1, false)).toMatchObject({ ok: true });
    context.email = 'admin@example.com';
    expect(await scanStockSession(1, 'token1', 'ITEM')).toMatchObject({ ok: false, status: 409 });
    expect(await acquireStockSession(1)).toMatchObject({ ok: true });
    expect(await acquireStockSession(1)).toMatchObject({ ok: false, status: 409 });
  });

  it('does not infer a zero count from a partial receipt', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = NULL WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ', recipient: 'Clinic', quantity: '0.5' }])).toMatchObject({ ok: true });
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/missing count/i) });
  });
  it('subtracts incoming receipts from physical lot allocations and rejects invalid receipts', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1, blind_mode = 0 WHERE id = 1;
      UPDATE stock_count_lines SET expected_micros = 10000000, counted_micros = 13000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET quantity_micros = 13000000 WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    const receipt = { reference: 'IN-1', recipient: 'Supplier', direction: 'receipt' as const, arrival_date: '2026-01-02', quantity: '3', tracking_entries: [{ identifier: 'A', quantity: '3' }] };
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ ...receipt, arrival_date: null }])).toMatchObject({ ok: false, status: 422 });
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ ...receipt, quantity: '14', tracking_entries: [{ identifier: 'A', quantity: '14' }] }])).toMatchObject({ ok: false, status: 422 });
    expect(await replaceStockPendingIssues(1, 11, 'token1', [receipt])).toMatchObject({ ok: true, data: { variance: '0', proposed_reconciled_qty: '10' } });
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { ready: true, lines: [{ allocations: [{ identifier: 'A', quantity: '10', provenance: 'actual' }] }] } });
  });

  it('refuses a direct Accurate Import request for a nonzero remaining variance', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1, blind_mode = 0 WHERE id = 1;
      UPDATE stock_count_lines SET expected_micros = 10000000, counted_micros = 13000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET quantity_micros = 13000000 WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    const receipt = { reference: 'IN-1', recipient: 'Supplier', direction: 'receipt' as const, arrival_date: '2026-01-02', quantity: '2', tracking_entries: [{ identifier: 'A', quantity: '2' }] };
    expect(await replaceStockPendingIssues(1, 11, 'token1', [receipt])).toMatchObject({ ok: true, data: { variance: '1', proposed_reconciled_qty: '11' } });
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    // A remaining variance blocks only the Accurate Import, not verification or the report.
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true });
    const readiness = await getStockExportReadiness(1);
    if (!readiness.ok) throw new Error(readiness.message);
    expect(readiness.data).toMatchObject({ ready: false, lines: [{ blockers: expect.arrayContaining(['Unresolved difference 1 pcs: check the count and pending movements or correct the Stok Opname Form']) }] });
    expect(await getStockExportRows(1, 1, readiness.data.snapshot_nonce)).toMatchObject({ ok: false, status: 409 });
    expect(await recordStockExport(1, 1, readiness.data.snapshot_nonce)).toMatchObject({ ok: false, status: 409 });
    expect(count('stock_count_export_history')).toBe(0);
    expect(await getStockReconciliationReport(1, 1, readiness.data.snapshot_nonce)).toMatchObject({ ok: true });
  });

  it('suggests B x 2 from the Tracking Reference and accepts it once recorded', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1, blind_mode = 0 WHERE id = 1;
      UPDATE stock_count_lines SET expected_micros = 10000000, counted_micros = 8000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET quantity_micros = 6000000 WHERE line_id = 11;
      INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros) VALUES (11, 'B', 'B', 2000000);
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff)
        VALUES (1, 1, 'ref.xlsx', 'ITEM', 'Item', 'report', 5, 'A', '2026-01-01');
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, expiration_date, source_row) VALUES (1, 'A', 6000000, NULL, 8), (1, 'B', 4000000, '2027-06-30', 9)`);
    const dispatch = { reference: 'SJ-1', recipient: 'Customer', quantity: '2' };
    expect(await replaceStockPendingIssues(1, 11, 'token1', [dispatch])).toMatchObject({ ok: true });
    const suggested = await getStockExportReadiness(1);
    expect(suggested).toMatchObject({ ok: true, data: { lines: [{ suggestions: [{ reference: 'SJ-1', direction: 'dispatch', entries: [{ identifier: 'B', quantity: '2', expiration_date: '2027-06-30' }] }], blockers: expect.arrayContaining(['Dispatch identifiers incomplete: SJ-1']) }] } });
    // Nothing changes until the operator records the suggested units.
    expect(count('stock_count_pending_issues', `line_id = 11 AND tracking_entries = '[]'`)).toBe(1);
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ ...dispatch, tracking_entries: [{ identifier: 'B', quantity: '2', expiration_date: '2027-06-30' }] }])).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ blockers: [], suggestions: [], allocations: [{ identifier: 'A', quantity: '6' }, { identifier: 'B', quantity: '4' }] }] } });
  });

  it('makes no suggestion from a reference for another warehouse', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1, blind_mode = 0 WHERE id = 1;
      UPDATE stock_count_lines SET expected_micros = 10000000, counted_micros = 8000000, tracking_type = 'lot', expiration_required = 0 WHERE id = 11;
      UPDATE stock_count_tracking_entries SET quantity_micros = 6000000 WHERE line_id = 11;
      INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros) VALUES (11, 'B', 'B', 2000000);
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_reference_reports (id, session_id, source_filename, item_code, item_name, identity_source, source_group_row, source_warehouse, source_cutoff)
        VALUES (1, 1, 'ref.xlsx', 'ITEM', 'Item', 'report', 5, 'OTHER', '2026-01-01');
      INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, source_row) VALUES (1, 'A', 6000000, 8), (1, 'B', 4000000, 9)`);
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ-1', recipient: 'Customer', quantity: '2' }])).toMatchObject({ ok: true });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: true, data: { lines: [{ suggestions: [] }] } });
  });

  it('keeps the Physical Quantity and every movement through submit, verify and return to counting', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1, blind_mode = 0 WHERE id = 1;
      UPDATE stock_count_lines SET expected_micros = 10000000, counted_micros = 12000000, tracking_type = 'none', expiration_required = 0 WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    const movements = [
      { reference: 'IN-1', recipient: 'PT. A', direction: 'receipt' as const, arrival_date: '2026-01-02', quantity: '3', notes: 'Belum diposting' },
      { reference: 'SJ-1', recipient: 'Puskesmas A', direction: 'dispatch' as const, quantity: '1' },
    ];
    expect(await replaceStockPendingIssues(1, 11, 'token1', movements)).toMatchObject({ ok: true, data: { counted_qty: '12', proposed_reconciled_qty: '10', variance: '0' } });
    const expected = { counted_qty: '12', proposed_receipt_qty: '3', proposed_dispatch_qty: '1', proposed_reconciled_qty: '10', pending_issues: [
      { reference: 'IN-1', direction: 'receipt', arrival_date: '2026-01-02', recipient: 'PT. A', quantity: '3', notes: 'Belum diposting' },
      { reference: 'SJ-1', direction: 'dispatch', recipient: 'Puskesmas A', quantity: '1' },
    ] };
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true, data: { status: 'submitted', lines: [expected] } });
    context.email = 'super@example.com';
    expect(await verifyStockSession(1, 1)).toMatchObject({ ok: true, data: { status: 'verified', lines: [expected] } });
    expect(await returnStockSession(1, 1, true)).toMatchObject({ ok: true, data: { session: { status: 'active', revision: 2, lines: [expected] } } });
    expect(count('stock_count_pending_issues', 'line_id = 11')).toBe(2);
  });

  it('allows only one competing transition against the same submitted revision', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', contributor_history_complete = 1 WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 1000000 WHERE id = 11`);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    context.email = 'super@example.com';
    const outcomes = await Promise.all([verifyStockSession(1, 1), returnStockSession(1, 1, false)]);
    expect(outcomes.filter(result => result.ok)).toHaveLength(1);
    expect(outcomes.filter(result => !result.ok)).toMatchObject([{ status: 409 }]);
  });

  it('requires Review, not Import & Count alone, to change blind mode', async () => {
    sqlite.exec(`INSERT INTO roles (name) VALUES ('operator');
      UPDATE users SET role = 'operator' WHERE email = 'user@example.com';
      UPDATE stock_count_sessions SET created_by = 'user@example.com', locked_by = 'user@example.com' WHERE id = 1`);
    const roleId = Number(sqlite.prepare(`SELECT id FROM roles WHERE name = 'operator'`).get()?.id);
    context.email = 'user@example.com';
    await setRolePermissions(database(), roleId, ['opname:read', 'opname:write']);
    expect(await setStockBlindMode(1, 'token1', false)).toMatchObject({ ok: false, status: 403 });
    await setRolePermissions(database(), roleId, ['opname:read', 'opname:review']);
    expect(await setStockBlindMode(1, 'token1', false)).toMatchObject({ ok: true, data: { blind_mode: false } });
  });

  it('requires Review rather than write permission to change reference reuse', async () => {
    sqlite.exec(`INSERT INTO roles (name) VALUES ('operator');
      UPDATE users SET role = 'operator' WHERE email = 'user@example.com';
      UPDATE stock_count_sessions SET created_by = 'user@example.com', locked_by = 'user@example.com' WHERE id = 1`);
    const roleId = Number(sqlite.prepare(`SELECT id FROM roles WHERE name = 'operator'`).get()?.id);
    const initialReadiness = await getStockExportReadiness(1);
    if (!initialReadiness.ok) throw new Error('expected readiness');
    context.email = 'user@example.com';
    await setRolePermissions(database(), roleId, ['opname:read', 'opname:write']);
    expect(await setStockReferenceReuseAction(1, 11, 'token1', false, '', initialReadiness.data.snapshot_nonce)).toMatchObject({ ok: false, status: 403 });
    await setRolePermissions(database(), roleId, ['opname:read', 'opname:review']);
    expect(await setStockReferenceReuseAction(1, 11, 'token1', false, '', initialReadiness.data.snapshot_nonce)).toMatchObject({ ok: true });
  });
});

describe('legacy result safety', () => {
  it('does not export historical completed sessions as verified results', async () => {
    sqlite.exec(`UPDATE stock_count_lines SET tracking_type = 'none', counted_micros = 1000000 WHERE id = 22;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 22;
      DELETE FROM stock_count_pending_issues WHERE line_id = 22`);
    expect(await getStockExportRows(2)).toMatchObject({ ok: false, status: 409 });
  });
});

describe('pending dispatch recording', () => {
  it('records receipt evidence on an uncounted item without review authority', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com' WHERE id = 1;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    context.email = 'user@example.com';
    const result = await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ-1', recipient: 'Clinic', quantity: '1' }]);
    expect(result).toMatchObject({ ok: true, data: { counted_qty: null, pending_issues: [{ reference: 'SJ-1', recipient: 'Clinic', quantity: '1' }] } });
  });
  it('distinguishes fully dispatched, missing count and an explicit zero', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com', blind_mode = 0 WHERE id = 1;
      UPDATE stock_count_lines SET expected_micros = 10000000 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    context.email = 'user@example.com';
    const record = (quantity: string) => replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ', recipient: 'Clinic', quantity }]);
    expect(await record('6')).toMatchObject({ ok: true, data: { counted_qty: null, quantity_status: 'missing_count', proposed_dispatch_qty: '6', proposed_reconciled_qty: null } });
    expect(await record('10')).toMatchObject({ ok: true, data: { counted_qty: null, quantity_status: 'fully_dispatched', proposed_reconciled_qty: '10' } });
    expect(await correctStockLine(1, 11, 'token1', '0')).toMatchObject({ ok: true, data: { counted_qty: '0', quantity_status: 'reconciled_by_dispatch', proposed_reconciled_qty: '10' } });
  });
  it('retains partial actual tracking while rejecting invalid allocations atomically', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'serial' WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    context.email = 'user@example.com';
    const issue = { reference: 'SJ', recipient: 'Clinic', quantity: '3', tracking_entries: [{ identifier: 'SN-1', quantity: '1', expiration_date: '2028-01-01' }] };
    expect(await replaceStockPendingIssues(1, 11, 'token1', [issue])).toMatchObject({ ok: true, data: { pending_issues: [issue] } });
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ ...issue, tracking_entries: [{ identifier: 'SN-1', quantity: '2' }] }])).toMatchObject({ ok: false, status: 422 });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ pending_issues: [issue] }] } });
  });
  it('retains historical approval evidence when adding a new receipt', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com' WHERE id = 1`);
    context.email = 'user@example.com';
    const result = await replaceStockPendingIssues(1, 11, 'token1', [
      { reference: 'A', quantity: '1', recipient: '' },
      { reference: 'SJ', quantity: '1', recipient: 'Clinic' },
    ]);
    expect(result).toMatchObject({ ok: true, data: { pending_issues: [
      expect.objectContaining({ reference: 'A', recipient: null, approved_by: 'reviewer', approved_at: '2026-01-01T00:00:00Z', recorded_by: null }),
      expect.objectContaining({ reference: 'SJ', recipient: 'Clinic', approved_by: null }),
    ] } });
  });
  it('preserves recorded_by on existing nonlegacy receipts when another operator adds one', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', lock_token = 'token1' WHERE id = 1;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_pending_issues (line_id, reference, quantity_micros, recorded_by, recipient, tracking_entries)
        VALUES (11, 'EXISTING', 1000000, 'original@example.com', 'Clinic', '[]')`);
    context.email = 'admin@example.com';
    const result = await replaceStockPendingIssues(1, 11, 'token1', [
      { reference: 'EXISTING', quantity: '2', recipient: 'Clinic' },
      { reference: 'NEW', quantity: '1', recipient: 'Ward' },
    ]);
    expect(result).toMatchObject({ ok: true, data: { pending_issues: [
      expect.objectContaining({ reference: 'EXISTING', recorded_by: 'original@example.com' }),
      expect.objectContaining({ reference: 'NEW', recorded_by: 'admin@example.com' }),
    ] } });
  });
  it('keeps the original historical receipt inspectable after correction or removal', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com' WHERE id = 1`);
    context.email = 'user@example.com';
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'A', quantity: '2', recipient: 'Clinic' }])).toMatchObject({ ok: true });
    expect(await replaceStockPendingIssues(1, 11, 'token1', [])).toMatchObject({ ok: true });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ pending_issues: [], legacy_dispatch_evidence: [{ reference: 'A', quantity: '1', approved_by: 'reviewer', approved_at: '2026-01-01T00:00:00Z' }] }] } });
  });
  it('rejects duplicate receipt/item, missing evidence, and invalid quantities atomically', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com', blind_mode = 0 WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'none', expected_micros = 10000000 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11;
      INSERT INTO stock_count_lines (id, session_id, line_order, code_key, item_code, item_name, unit, expected_micros) VALUES (12, 1, 1, 'other', 'OTHER', 'Other', 'pcs', 1000000)`);
    context.email = 'user@example.com';
    const issue = { reference: 'SJ-1', recipient: 'Clinic', quantity: '0.000001' };
    expect(await replaceStockPendingIssues(1, 11, 'token1', [issue])).toMatchObject({ ok: true, data: { proposed_dispatch_qty: '0.000001', quantity_status: 'missing_count' } });
    expect(await replaceStockPendingIssues(1, 12, 'token1', [issue])).toMatchObject({ ok: true });
    for (const rejected of [
      [issue, { ...issue, reference: 'sj-1' }],
      [{ ...issue, recipient: ' ' }], [{ ...issue, quantity: '0' }], [{ ...issue, quantity: '0.0000001' }],
      [{ ...issue, expiration_date: '2027-02-29' }], [{ ...issue, tracking_entries: [{ identifier: '-', quantity: '1' }] }],
    ]) expect(await replaceStockPendingIssues(1, 11, 'token1', rejected)).toMatchObject({ ok: false, status: 422 });
    expect(await replaceStockPendingIssues(1, 11, 'bad-token', [])).toMatchObject({ ok: false, status: 409 });
    expect(await getStockReconciliationSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ pending_issues: [issue] }, { pending_issues: [issue] }] } });
  });
  it('distinguishes over-dispatch and a physical count using exact millionths', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com', blind_mode = 0 WHERE id = 1;
      UPDATE stock_count_lines SET expected_micros = 1000000 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    context.email = 'user@example.com';
    const record = (quantity: string) => replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ', recipient: 'Clinic', quantity }]);
    expect(await record('1.000001')).toMatchObject({ ok: true, data: { counted_qty: null, quantity_status: 'missing_count', proposed_reconciled_qty: null } });
    expect(await correctStockLine(1, 11, 'token1', '0')).toMatchObject({ ok: true, data: { quantity_status: 'surplus', variance: '0.000001' } });
    expect(await record('0.000001')).toMatchObject({ ok: true, data: { quantity_status: 'shortage', variance: '-0.999999' } });
    expect(await correctStockLine(1, 11, 'token1', '0.999999')).toMatchObject({ ok: true, data: { quantity_status: 'reconciled_by_dispatch', proposed_reconciled_qty: '1', variance: '0' } });
  });
  it('retains optional real identifier and date on an untracked dispatch', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'none' WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    context.email = 'user@example.com';
    const issue = { reference: 'SJ', recipient: 'Clinic', quantity: '5', tracking_entries: [{ identifier: 'LOT-REAL', quantity: '2', expiration_date: '2028-02-29' }] };
    expect(await replaceStockPendingIssues(1, 11, 'token1', [issue])).toMatchObject({ ok: true, data: { pending_issues: [issue] } });
  });
  it('reveals expected quantities in reconciliation without exposing them in counting', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com', blind_mode = 1 WHERE id = 1;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    context.email = 'user@example.com';
    await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ', recipient: 'Clinic', quantity: '1' }]);
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ expected_qty: null, quantity_status: null }] } });
    expect(await getStockReconciliationSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ expected_qty: '1', quantity_status: 'fully_dispatched', proposed_reconciled_qty: '1' }] } });
  });
  it('rejects repeated serial allocations and incompatible later classification', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com' WHERE id = 1;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    context.email = 'user@example.com';
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'A', recipient: 'Clinic', quantity: '1.5' }])).toMatchObject({ ok: true });
    expect(await setStockTracking(1, 11, 'token1', 'serial')).toMatchObject({ ok: false, status: 422 });
    expect(await replaceStockPendingIssues(1, 11, 'token1', [])).toMatchObject({ ok: true });
    expect(await setStockTracking(1, 11, 'token1', 'serial')).toMatchObject({ ok: true });
    const allocation = [{ identifier: 'SN-1', quantity: '1' }];
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'A', recipient: 'Clinic', quantity: '1', tracking_entries: allocation }, { reference: 'B', recipient: 'Clinic', quantity: '1', tracking_entries: allocation }])).toMatchObject({ ok: false, status: 422 });
  });
  it('rejects conflicting serial evidence in either direction without losing the original', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'user@example.com', created_by = 'user@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'serial', counted_micros = 1000000 WHERE id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    context.email = 'user@example.com';
    const physical = [{ identifier: 'A', quantity: '1', expiration_date: null }];
    const issue = { reference: 'SJ', recipient: 'Clinic', quantity: '1', tracking_entries: [{ identifier: 'a', quantity: '1' }] };
    expect(await replaceStockPendingIssues(1, 11, 'token1', [issue])).toMatchObject({ ok: false, status: 422 });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ tracking_entries: physical, pending_issues: [] }] } });
    const valid = { ...issue, tracking_entries: [{ identifier: 'B', quantity: '1' }] };
    expect(await replaceStockPendingIssues(1, 11, 'token1', [valid])).toMatchObject({ ok: true });
    expect(await recordStockTracking(1, 11, 'token1', { identifier: 'b', quantity: '1', mode: 'count' })).toMatchObject({ ok: false, status: 422 });
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [{ identifier: 'B', quantity: '1' }], physical)).toMatchObject({ ok: false, status: 422 });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '1', tracking_entries: physical, pending_issues: [valid] }] } });
  });
});


describe('serial physical counting', () => {
  it('rejects fractional quantities without changing the count', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', created_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET code_key = 'ITEM', tracking_type = 'serial', counted_micros = 2000000 WHERE id = 11`);
    expect(await scanStockSession(1, 'token1', 'ITEM', '0.5')).toMatchObject({ ok: false, status: 422 });
    expect(await correctStockLine(1, 11, 'token1', '1.5')).toMatchObject({ ok: false, status: 422 });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [expect.objectContaining({ counted_qty: '2' })] } });
  });
});

describe('counting with tracking', () => {
  it('adds tracked units atomically and attaches identifiers without recounting', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', created_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'lot', counted_micros = NULL WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11`);
    const record = (identifier: string, quantity: string, mode: 'count' | 'attach') =>
      recordStockTracking(1, 11, 'token1', { identifier, quantity, mode });
    expect(await record('LOT-A', '3', 'count')).toMatchObject({ ok: true, data: { counted_qty: '3', tracking_entries: [{ identifier: 'LOT-A', quantity: '3' }] } });
    expect(await record('LOT-A', '2', 'count')).toMatchObject({ ok: true, data: { counted_qty: '5', tracking_entries: [{ identifier: 'LOT-A', quantity: '5' }] } });
    expect(await correctStockLine(1, 11, 'token1', '8')).toMatchObject({ ok: true });
    expect(await record('LOT-B', '2', 'attach')).toMatchObject({ ok: true, data: { counted_qty: '8', tracking_entries: [{ identifier: 'LOT-A', quantity: '5' }, { identifier: 'LOT-B', quantity: '2' }] } });
    expect(await record('LOT-C', '2', 'attach')).toMatchObject({ ok: false, status: 422 });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '8', tracking_entries: [{ identifier: 'LOT-A', quantity: '5' }, { identifier: 'LOT-B', quantity: '2' }] }] } });
  });
  it('persists actual expiration dates and rejects conflicting lot dates', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', created_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'lot', counted_micros = NULL WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11`);
    expect(await recordStockTracking(1, 11, 'token1', { identifier: 'LOT-A', quantity: '1', mode: 'count', expiration_date: '2027-02-28' })).toMatchObject({ ok: true, data: { tracking_entries: [{ identifier: 'LOT-A', expiration_date: '2027-02-28' }] } });
    expect(await recordStockTracking(1, 11, 'token1', { identifier: 'LOT-A', quantity: '1', mode: 'count', expiration_date: '2027-02-29' })).toMatchObject({ ok: false, status: 422 });
    expect(await recordStockTracking(1, 11, 'token1', { identifier: 'LOT-A', quantity: '1', mode: 'count', expiration_date: '2028-02-28' })).toMatchObject({ ok: false, status: 409 });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '1', tracking_entries: [{ expiration_date: '2027-02-28' }] }] } });
  });
  it('keeps expiration applicability independent of tracking type and lease protected', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', created_by = 'admin@example.com' WHERE id = 1`);
    expect(await setStockExpirationRequired(1, 11, 'wrong', true)).toMatchObject({ ok: false, status: 409 });
    expect(await setStockExpirationRequired(1, 11, 'token1', true)).toMatchObject({ ok: true, data: { tracking_type: 'unknown', expiration_required: true } });
    expect(await setStockTracking(1, 11, 'token1', 'none')).toMatchObject({ ok: true, data: { tracking_type: 'none', expiration_required: true } });
    expect(await setStockExpirationRequired(1, 11, 'token1', false)).toMatchObject({ ok: true, data: { expiration_required: false } });
  });
  it('rejects duplicate or fractional serials and preserves explicit zero on failure', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', created_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'serial', counted_micros = 0 WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11`);
    const entry = { identifier: '0001', quantity: '1', mode: 'count' as const };
    expect(await recordStockTracking(1, 11, 'bad-token', entry)).toMatchObject({ ok: false, status: 409 });
    expect(await recordStockTracking(1, 11, 'token1', { ...entry, quantity: '0.5' })).toMatchObject({ ok: false, status: 422 });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '0', tracking_entries: [] }] } });
    expect(await recordStockTracking(1, 11, 'token1', entry)).toMatchObject({ ok: true, data: { counted_qty: '1' } });
    expect(await recordStockTracking(1, 11, 'token1', entry)).toMatchObject({ ok: false, status: 422 });
    context.email = 'user@example.com';
    expect(await recordStockTracking(1, 11, 'token1', { ...entry, identifier: '0002' })).toMatchObject({ ok: false, status: 404 });
  });

  it('serializes concurrent lot counts and retains dates through later edits', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', created_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'lot', counted_micros = NULL WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11`);
    const entry = { identifier: 'LOT', quantity: '1', mode: 'count' as const, expiration_date: '2028-01-01' };
    const results = await Promise.all([recordStockTracking(1, 11, 'token1', entry), recordStockTracking(1, 11, 'token1', entry)]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '2', tracking_entries: [{ identifier: 'LOT', quantity: '2', expiration_date: '2028-01-01' }] }] } });
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [{ identifier: 'LOT', quantity: '1', expiration_date: '2028-01-01' }], [{ identifier: 'LOT', quantity: '2', expiration_date: '2028-01-01' }])).toMatchObject({ ok: true, data: { counted_qty: '2', tracking_entries: [{ quantity: '1', expiration_date: '2028-01-01' }] } });
  });

  it('rejects a stale tracking editor instead of overwriting newly counted identifiers', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', created_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'serial', counted_micros = NULL WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11`);
    const stale: Array<{ identifier: string; quantity: string }> = [];
    expect(await recordStockTracking(1, 11, 'token1', { identifier: 'NEW', quantity: '1', mode: 'count' })).toMatchObject({ ok: true });
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [], stale)).toMatchObject({ ok: false, status: 409 });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '1', tracking_entries: [{ identifier: 'NEW' }] }] } });
  });

  it('derives physical quantity only when the operator confirms complete tracking', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', created_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'lot', counted_micros = NULL WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11`);
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [], [], { mode: 'derive', expected_count: null })).toMatchObject({ ok: false, status: 422 });
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [{ identifier: 'A', quantity: '2' }], [], { mode: 'derive', expected_count: null })).toMatchObject({ ok: true, data: { counted_qty: '2' } });
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [{ identifier: 'A', quantity: '3' }], [{ identifier: 'A', quantity: '2' }], { mode: 'derive', expected_count: null })).toMatchObject({ ok: false, status: 409 });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '2', tracking_entries: [{ identifier: 'A', quantity: '2' }] }] } });
  });

  it('records expiry allocations without identifiers or recounting and rejects stale edits', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', created_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'none', expiration_required = 1, counted_micros = 3000000 WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11`);
    const entries = [{ expiration_date: '2028-01-31', quantity: '2' }];
    expect(await replaceStockExpirationEntries(1, 11, 'token1', entries, [])).toMatchObject({ ok: true, data: { counted_qty: '3', expiration_entries: entries } });
    expect(await replaceStockExpirationEntries(1, 11, 'token1', [], [])).toMatchObject({ ok: false, status: 409 });
    expect(await replaceStockExpirationEntries(1, 11, 'token1', [{ expiration_date: '2028-02-30', quantity: '1' }], entries)).toMatchObject({ ok: false, status: 422 });
    expect(await replaceStockExpirationEntries(1, 11, 'token1', [{ expiration_date: '2028-01-31', quantity: '4' }], entries)).toMatchObject({ ok: false, status: 422 });
    expect(await replaceStockExpirationEntries(1, 11, 'bad-token', [], entries)).toMatchObject({ ok: false, status: 409 });
    context.email = 'user@example.com';
    expect(await replaceStockExpirationEntries(1, 11, 'token1', [], entries)).toMatchObject({ ok: false, status: 404 });
    context.email = 'admin@example.com';
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '3', expiration_entries: entries }] } });
  });
});

describe('Last Scan attach rules by Tracking Type', () => {
  const setLine = (trackingType: string, expirationRequired: string, counted = 3000000) => sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com', created_by = 'admin@example.com' WHERE id = 1;
    UPDATE stock_count_lines SET tracking_type = '${trackingType}', expiration_required = ${expirationRequired}, counted_micros = ${counted} WHERE id = 11;
    DELETE FROM stock_count_tracking_entries WHERE line_id = 11;
    DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
  const attach = (identifier: string, quantity = '1', expiration_date: string | null = null) =>
    recordStockTracking(1, 11, 'token1', { identifier, quantity, mode: 'attach', expiration_date });
  const scanEvents = () => (sqlite.prepare('SELECT COUNT(*) AS n FROM stock_count_scan_events WHERE line_id = 11').get() as { n: number }).n;

  it('adds a Lot to its Tracking Entry with its ED on a Lot line, and rejects an ED alone', async () => {
    setLine('lot', '1');
    expect(await attach('LOT-A', '1', '2028-01-31')).toMatchObject({ ok: true, data: { counted_qty: '3', tracking_type: 'lot', tracking_entries: [{ identifier: 'LOT-A', quantity: '1', expiration_date: '2028-01-31' }] } });
    expect(await attach('lot-a', '2', '2028-01-31')).toMatchObject({ ok: true, data: { counted_qty: '3', tracking_entries: [{ identifier: 'LOT-A', quantity: '3' }] } });
    expect(await replaceStockExpirationEntries(1, 11, 'token1', [{ expiration_date: '2028-01-31', quantity: '1' }], [])).toMatchObject({ ok: false, status: 422, message: 'Enter the Lot first: this item is tracked by Lot or Serial' });
    setLine('serial', '1');
    expect(await replaceStockExpirationEntries(1, 11, 'token1', [{ expiration_date: '2028-01-31', quantity: '1' }], [])).toMatchObject({ ok: false, status: 422, message: 'Enter the Lot first: this item is tracked by Lot or Serial' });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '3', expiration_entries: [] }] } });
  });

  it('makes an Unclassified line Lot when a Lot attaches, and sends an ED alone to the expiration list', async () => {
    setLine('unknown', 'NULL');
    const dated = [{ expiration_date: '2028-01-31', quantity: '1' }];
    expect(await replaceStockExpirationEntries(1, 11, 'token1', dated, [])).toMatchObject({ ok: true, data: { tracking_type: 'unknown', expiration_required: true, expiration_entries: dated } });
    expect(await attach('LOT-A', '2', '2028-01-31')).toMatchObject({ ok: true, data: { counted_qty: '3', tracking_type: 'lot', tracking_entries: [{ identifier: 'LOT-A', quantity: '2', expiration_date: '2028-01-31' }] } });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ tracking_type: 'lot' }] } });
    expect(scanEvents()).toBe(1);
  });

  it('accepts a Lot on a None line as a tracking mismatch, and an ED alone on the expiration list', async () => {
    setLine('none', '1');
    const dated = [{ expiration_date: '2028-01-31', quantity: '1' }];
    expect(await replaceStockExpirationEntries(1, 11, 'token1', dated, [])).toMatchObject({ ok: true, data: { tracking_type: 'none', expiration_entries: dated } });
    expect(await attach('LOT-A', '2', '2028-01-31')).toMatchObject({ ok: true, data: { counted_qty: '3', tracking_type: 'none', tracking_entries: [{ identifier: 'LOT-A', quantity: '2' }] } });
    const readiness = await getStockExportReadiness(1);
    expect(readiness).toMatchObject({ ok: true });
    if (!readiness.ok) return;
    expect(readiness.data.lines[0].blockers).toContain('Tracking identifiers conflict with None');
    // The mismatched Lot can be moved or removed, but never derives the count.
    const held = [{ identifier: 'LOT-A', quantity: '2', expiration_date: '2028-01-31' }];
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [], held, { mode: 'derive', expected_count: '3' })).toMatchObject({ ok: false, status: 409 });
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [], held)).toMatchObject({ ok: true, data: { counted_qty: '3', tracking_type: 'none', tracking_entries: [] } });
    expect(scanEvents()).toBe(1);
  });

  it('stores an ED alone on a line set to have no Expiration Date and marks the ED as applying', async () => {
    setLine('none', '0');
    const dated = [{ expiration_date: '2028-01-31', quantity: '1' }];
    expect(await replaceStockExpirationEntries(1, 11, 'token1', dated, [])).toMatchObject({ ok: true, data: { tracking_type: 'none', expiration_required: true, expiration_entries: dated } });
    expect(scanEvents()).toBe(1);
  });

  it('refuses an attach whose ED differs from the Lot\'s stored ED with a 409, keeping the stored entry', async () => {
    setLine('lot', '1');
    expect(await attach('LOT-A', '1', '2028-01-31')).toMatchObject({ ok: true });
    const refused = { ok: false, status: 409, message: 'This Lot already has a different Expiration Date in this session' };
    expect(await attach('lot-a', '1', '2029-01-31')).toMatchObject(refused);
    expect(await attach('LOT-A', '1', null)).toMatchObject(refused);
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '3', tracking_entries: [{ identifier: 'LOT-A', quantity: '1', expiration_date: '2028-01-31' }] }] } });
    // Replace ED: one guarded replace changes the ED for every unit of the Lot.
    const held = [{ identifier: 'LOT-A', quantity: '1', expiration_date: '2028-01-31' }];
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [{ identifier: 'LOT-A', quantity: '2', expiration_date: '2029-01-31' }], [{ ...held[0], quantity: '2' }])).toMatchObject({ ok: false, status: 409 });
    expect(await replaceStockTrackingEntries(1, 11, 'token1', [{ identifier: 'LOT-A', quantity: '2', expiration_date: '2029-01-31' }], held)).toMatchObject({
      ok: true, data: { counted_qty: '3', tracking_entries: [{ identifier: 'LOT-A', quantity: '2', expiration_date: '2029-01-31' }] },
    });
    expect(scanEvents()).toBe(1);
  });

  it('attaches a serial only to qty 1 and only once per item, keeping the scan counted', async () => {
    setLine('serial', '0');
    expect(await attach('SN-1', '2')).toMatchObject({ ok: false, status: 422, message: 'A Serial Number attaches only to a quantity of 1' });
    expect(await attach('SN-1')).toMatchObject({ ok: true, data: { tracking_entries: [{ identifier: 'SN-1', quantity: '1' }] } });
    expect(await attach('sn-1')).toMatchObject({ ok: false, status: 422, message: 'This Serial Number is already recorded for this item' });
    expect(await replaceStockPendingIssues(1, 11, 'token1', [{ reference: 'SJ', recipient: 'Clinic', quantity: '1', tracking_entries: [{ identifier: 'SN-9', quantity: '1' }] }])).toMatchObject({ ok: true });
    expect(await attach('SN-9')).toMatchObject({ ok: false, status: 422, message: 'This Serial Number is already recorded for this item' });
    expect(await getStockSession(1, 'token1')).toMatchObject({ ok: true, data: { lines: [{ counted_qty: '3', tracking_entries: [{ identifier: 'SN-1', quantity: '1' }] }] } });
    expect(scanEvents()).toBe(1);
  });
});

describe('permanent stock session deletion', () => {
  it('preserves known historical actors and cascades contributors on deletion', async () => {
    expect(sqlite.prepare('SELECT actor FROM stock_count_contributors WHERE session_id = 1 ORDER BY actor').all()).toEqual([
      { actor: 'operator' }, { actor: 'other@example.com' },
    ]);
    expect(await deleteStockSession(1, 'active')).toEqual({ ok: true, data: undefined });
    expect(count('stock_count_contributors', 'session_id = 1')).toBe(0);
    expect(count('stock_count_contributors', 'session_id = 2')).toBe(2);
  });

  it('submits a legacy tracked dispatch but refuses its unsafe native export', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET tracking_type = 'lot', counted_micros = 1000000 WHERE id = 11`);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true, data: { status: 'submitted' } });
    expect(await getStockExportRows(1)).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/export is unavailable/i) });
  });

  it('submits a zero unclassified legacy line but refuses its export', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET locked_by = 'admin@example.com' WHERE id = 1;
      UPDATE stock_count_lines SET counted_micros = 0 WHERE id = 11;
      DELETE FROM stock_count_tracking_entries WHERE line_id = 11;
      DELETE FROM stock_count_pending_issues WHERE line_id = 11`);
    expect(await submitStockSession(1, 'token1', 1)).toMatchObject({ ok: true });
    expect(await getStockExportRows(1)).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/export is unavailable/i) });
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
      setStockTracking(1, 11, 'token1', 'none'), replaceStockTrackingEntries(1, 11, 'token1', [], []),
      replaceStockPendingIssues(1, 11, 'token1', []), setStockBlindMode(1, 'token1', false),
      submitStockSession(1, 'token1', 1), takeOverStockSession(1), returnStockSession(2, 1, false), verifyStockSession(2, 1), acquireStockSession(1),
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

  it('keeps native accounting references separate and protects imported source flags', async () => {
    const bindings = { DB: database(), GOOGLE_CLIENT_ID: 'client', JWT_SECRET: 'a'.repeat(32), SUPERADMIN_EMAILS: 'super@example.com' } as WorkerBindings;
    const records = [
      { warehouse_name: 'A', snapshot_at: '2026-12-23T00:00:00Z', source_filename: 'stock.xlsx', company_name: 'PT Contoh' },
      { item_code: '001', item_name: 'Item', unit: 'PCS', expected_qty: '10', snapshot_tracking_type: 'lot', snapshot_expiration_required: '1' },
      { item_code: '002', item_name: 'Other', unit: 'PCS', expected_qty: '2', snapshot_tracking_type: 'lot', snapshot_expiration_required: '' },
      { kind: 'reference', source_filename: 'reference.xlsx', item_code: '001', item_name: 'Item', identity_source: 'manual', source_warehouse: 'A', source_cutoff: '2026-12-23', source_unit: 'PCS' },
      { kind: 'reference_entry', identifier: '0001', quantity: '10', expiration_date: '2027-06-30', source_row: '10' },
      { kind: 'reference', source_filename: 'reference.xlsx', item_code: '002', item_name: 'Other', identity_source: 'report', source_group_row: '20' },
      { kind: 'reference_entry', identifier: 'LOT-B', quantity: '2', expiration_date: '', source_row: '24' },
    ];
    const response = await handleStockImport(new Request('https://example.com/_warehouse/stock-import', { method: 'POST', headers: { 'content-type': 'application/x-ndjson' }, body: records.map((record) => JSON.stringify(record)).join('\n') }), bindings);
    expect(response.status).toBe(201);
    const imported = await response.json() as { session: { id: number }; lock_token: string };
    expect(sqlite.prepare('SELECT company_name FROM stock_count_sessions WHERE id = ?').get(imported.session.id)).toEqual({ company_name: 'PT Contoh' });
    const detail = await getStockSession(imported.session.id, imported.lock_token);
    expect(detail).toMatchObject({ ok: true, data: { lines: [{ expected_qty: null, counted_qty: null, tracking_type: 'lot', expiration_required: true, tracking_entries: [], pending_issues: [] }, { expected_qty: null, counted_qty: null, tracking_entries: [] }] } });
    if (!detail.ok) throw new Error('missing imported session');
    const line = detail.data.lines[0];
    expect(JSON.stringify(detail.data)).not.toContain('0001');
    expect(await getStockReferenceReview(imported.session.id)).toMatchObject({ ok: true, data: { provenance: [{ warehouse: 'A', itemCode: '001', sourceFilename: 'reference.xlsx', identitySource: 'manual', mappedBy: 'admin@example.com', groupRow: 5 }, { itemCode: '002', groupRow: 20 }], comparisons: [{ itemCode: '001', expected: '10', reference: '10', difference: '0', report: { entries: [{ identifier: '0001', expirationDate: '2027-06-30' }] } }, { itemCode: '002', expected: '2', reference: '2', report: { entries: [{ identifier: 'LOT-B', row: 24 }] } }] } });
    expect(await setStockTracking(imported.session.id, line.id, imported.lock_token, 'none')).toMatchObject({ ok: false, status: 409 });
    expect(await setStockExpirationRequired(imported.session.id, line.id, imported.lock_token, false)).toMatchObject({ ok: false, status: 409 });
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
