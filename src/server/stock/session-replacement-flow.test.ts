import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as WarehouseSession from '../warehouse-session';
import { readExcelSheet } from '../../lib/excel-import';
import { buildStokOpnameFormWorkbookBlob, parseStokOpnameFormWorkbook, type StokOpnameFormRow } from '../../lib/opname-form';
import {
  getStockExportReadiness,
  getStockExportRows,
  getStockReconciliationReport,
  getStockReconciliationSession,
  getStockSessionReplacementHistory,
  issueStockOpnameForm,
  previewStockSessionReplacement,
  replaceStockSessionFromForm,
} from '../../lib/stock-functions';
import { buildExportWorkbookBlob } from '../../lib/warehouse-xlsx-export';
import { setRolePermissions } from '../auth-repository';

const context = vi.hoisted(() => ({ event: undefined as unknown, email: 'super@example.com' }));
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

const MIGRATIONS = [
  '0001_initial_schema.sql', '0003_stock_catalog_unit.sql', '0004_stock_session_delete_permission.sql', '0005_stock_session_scopes.sql',
  '0007_stock_session_contributors.sql', '0008_stock_tracking_expiration.sql', '0009_native_snapshot_reference.sql', '0010_stock_dispatch_evidence.sql',
  '0011_stock_session_verification.sql', '0012_stock_reference_reuse.sql', '0013_stock_export_history.sql', '0015_previous_results.sql',
  '0016_pending_movements.sql', '0017_session_replacement.sql', '0018_session_replacement_acceptance.sql', '0019_stok_opname_form_history.sql', '0020_session_company_name.sql',
];

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const migration of MIGRATIONS) sqlite.exec(readFileSync(`migrations/${migration}`, 'utf8'));
  // Snapshot 10, physical 13, Pending Receipt 2: Reconciled 11, variance +1, Accurate Import blocked.
  sqlite.exec(`
    INSERT INTO users (email, role) VALUES ('super@example.com', 'user'), ('replacer@example.com', 'user'), ('exporter@example.com', 'user'), ('both@example.com', 'user'), ('own@example.com', 'user');
    INSERT INTO stock_count_sessions (id, warehouse_name, snapshot_at, source_filename, status, locked_by, lock_token, created_by, workflow_status, revision, verified_revision, verified_by, mutation_nonce, contributor_history_complete)
      VALUES (1, 'WH', '2026-01-01', 'snapshot.xlsx', 'active', 'super@example.com', 'token1', 'super@example.com', 'verified', 1, 1, 'super@example.com', 'nonce-1', 1);
    INSERT INTO stock_count_lines (id, session_id, line_order, code_key, item_code, item_name, unit, expected_micros, counted_micros, tracking_type, expiration_required)
      VALUES (10, 1, 0, '001', '001', 'Item', 'pcs', 10000000, 13000000, 'none', 0),
             (11, 1, 1, '002', '002', 'Lot item', 'box', 4000000, 4000000, 'lot', 0);
    INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros) VALUES (11, 'L1', 'l1', 4000000);
    INSERT INTO stock_count_pending_issues (line_id, reference, quantity_micros, recorded_by, recipient, direction, arrival_date)
      VALUES (10, 'SJ-IN-1', 2000000, 'super@example.com', 'PT A', 'receipt', '2026-01-01');
  `);
  context.email = 'super@example.com';
  context.event = {
    request: new Request('https://example.com/', { method: 'POST' }),
    response: { headers: new Headers() },
    locals: { warehouseBindings: { DB: database(), GOOGLE_CLIENT_ID: 'client', JWT_SECRET: 'a'.repeat(32), SUPERADMIN_EMAILS: 'super@example.com' } },
  };
});
afterEach(() => sqlite.close());

const formRows = (): StokOpnameFormRow[] => [
  { no: 1, itemName: 'Item', itemCode: '001', quantity: '10', unit: 'pcs', physicalQty: '13', status: 'TIDAK SESUAI', keterangan: '2 dari PT A', catatan: '', trackingType: 'none' },
  { no: 2, itemName: 'Lot item', itemCode: '002', quantity: '4', unit: 'box', physicalQty: '4', status: 'SESUAI', lot: 'L1 (4)', trackingType: 'lot' },
];

async function issue() {
  const issued = await issueStockOpnameForm(1, 1, 'nonce-1');
  if (!issued.ok) throw new Error(issued.message);
  return issued.data.identity;
}

async function replace(rows: StokOpnameFormRow[]) {
  const identity = await issue();
  const form = { companyName: 'WH', sessionDate: '2026-01-01', identity, rows };
  const preview = await previewStockSessionReplacement(1, form);
  if (!preview.ok) throw new Error(preview.message);
  const result = await replaceStockSessionFromForm(1, form, { typedSessionId: '1', revision: preview.data.revision, nonce: identity.snapshotNonce, rowsHash: preview.data.rowsHash });
  if (!result.ok) throw new Error(result.message);
  return result.data;
}

describe('accepted Session Replacement result', () => {
  it('blocks the Accurate Import before replacement (Snapshot 10, physical 13, receipt 2)', async () => {
    const readiness = await getStockExportReadiness(1);
    if (!readiness.ok) throw new Error(readiness.message);
    expect(readiness.data.ready).toBe(false);
    expect(readiness.data.lines[0].blockers).toContainEqual(expect.stringContaining('Unresolved difference 1 pcs'));
  });

  it('exports the accepted 13, not 10 or 11, and keeps SESUAI and Keterangan', async () => {
    const accepted = formRows();
    accepted[0] = { ...accepted[0], status: 'sesuai ', keterangan: 'Selisih diterima', catatan: 'Dihitung ulang' };
    const replaced = await replace(accepted);
    expect(replaced.toRevision).toBe(2);

    const readiness = await getStockExportReadiness(1);
    if (!readiness.ok) throw new Error(readiness.message);
    expect(readiness.data.lines[0].blockers).toEqual([]);
    expect(readiness.data.ready).toBe(true);
    const rows = await getStockExportRows(1, 2, readiness.data.snapshot_nonce);
    expect(rows).toMatchObject({ ok: true, data: { rows: [['Item', '001', 'pcs', '13', 'TIDAK', '', '', ''], ['Lot item', '002', 'box', '4', 'YA', 'YA', 'L1', '4']] } });

    const session = await getStockReconciliationSession(1);
    if (!session.ok) throw new Error(session.message);
    expect(session.data.lines[0]).toMatchObject({
      counted_qty: '13', proposed_reconciled_qty: '13', variance: '0', quantity_status: 'accepted', item_notes: 'Dihitung ulang',
      accepted_result: { quantity: '13', status: 'SESUAI', keterangan: 'Selisih diterima', revision: 2, snapshot_difference: '3', actor: 'super@example.com' },
    });
    // The receipt stays as read-only evidence but is never applied again.
    expect(session.data.lines[0].pending_issues).toHaveLength(1);
  });

  it('marks replaced results in the Reconciliation Report instead of presenting them as observations', async () => {
    await replace(formRows().map((row) => ({ ...row, status: 'SESUAI' })));
    const readiness = await getStockExportReadiness(1);
    if (!readiness.ok) throw new Error(readiness.message);
    const report = await getStockReconciliationReport(1, 2, readiness.data.snapshot_nonce);
    if (!report.ok) throw new Error(report.message);
    expect(report.data.rows[0]).toMatchObject({ physical_quantity_state: 'replaced', reconciled_qty: '13', variance: '0', quantity_status: 'accepted', allocation_provenance: 'replacement', blockers: '' });
    expect(report.data.metadata.result_source).toContain('Session Replacement');
  });

  it('lets an ordinary edit after return to counting end the acceptance for that line', async () => {
    await replace(formRows().map((row) => ({ ...row, status: 'SESUAI' })));
    sqlite.exec(`UPDATE stock_count_pending_issues SET quantity_micros = 1000000 WHERE line_id = 10`);
    const session = await getStockReconciliationSession(1);
    if (!session.ok) throw new Error(session.message);
    expect(session.data.lines[0]).toMatchObject({ proposed_reconciled_qty: '12', quantity_status: 'surplus', accepted_result: null });
    expect(session.data.lines[1]).toMatchObject({ quantity_status: 'accepted' });
  });

  it('counts only the corrected row when another item has a dated Lot', async () => {
    sqlite.exec(`UPDATE stock_count_tracking_entries SET expiration_date = '2027-06-30' WHERE line_id = 11`);
    const issued = await issueStockOpnameForm(1, 1, 'nonce-1');
    if (!issued.ok) throw new Error(issued.message);
    const form = await parseStokOpnameFormWorkbook(await buildStokOpnameFormWorkbookBlob(issued.data));
    form.rows[0].status = 'SESUAI';
    const preview = await previewStockSessionReplacement(1, form);
    if (!preview.ok) throw new Error(preview.message);
    expect(preview.data.changedCount).toBe(1);
    expect(preview.data.after[1]).toMatchObject({ tracking: [{ expirationDate: '2027-06-30' }], expiration: [] });

    form.rows[1].expiredDate = '2027-07-01';
    expect(await previewStockSessionReplacement(1, form)).toMatchObject({ ok: true, data: { changedCount: 2 } });
  });

  it('ignores redundant Lot expiration totals in older replacement history', async () => {
    sqlite.exec(`UPDATE stock_count_tracking_entries SET expiration_date = '2027-06-30' WHERE line_id = 11`);
    const rows = formRows();
    rows[0].status = 'SESUAI';
    rows[1].expiredDate = '2027-06-30 (4)';
    await replace(rows);
    sqlite.exec(`UPDATE stock_count_session_replacements SET after_json = json_set(after_json,
      '$[1].expiration', json('[{"expirationDate":"2027-06-30","quantity":"4"}]'))`);
    expect(await getStockSessionReplacementHistory(1)).toMatchObject({
      ok: true, data: [{ changedCount: 1, changes: [{ itemCode: '001' }] }],
    });
  });

  it('round-trips a downloaded form through Excel helpers into the Accurate workbook', async () => {
    const identity = await issue();
    const downloaded = await buildStokOpnameFormWorkbookBlob({ companyName: 'WH', sessionDate: '2026-01-01', identity, rows: formRows() });
    const edited = await parseStokOpnameFormWorkbook(downloaded);
    // Simulate an operator edit in Excel: accept the counted 13 and reorder rows.
    edited.rows = [{ ...edited.rows[1] }, { ...edited.rows[0], status: 'SESUAI', keterangan: 'Diterima' }];
    const reupload = await parseStokOpnameFormWorkbook(await buildStokOpnameFormWorkbookBlob({ companyName: 'WH', sessionDate: '2026-01-01', identity: edited.identity, rows: edited.rows }));
    const preview = await previewStockSessionReplacement(1, reupload);
    if (!preview.ok) throw new Error(preview.message);
    expect(preview.data).toMatchObject({ revision: 1, changedCount: 1, previousAccurateDownloads: 0 });
    const replaced = await replaceStockSessionFromForm(1, reupload, { typedSessionId: '1', revision: 1, nonce: identity.snapshotNonce, rowsHash: preview.data.rowsHash });
    expect(replaced).toMatchObject({ ok: true });

    const readiness = await getStockExportReadiness(1);
    if (!readiness.ok) throw new Error(readiness.message);
    const rows = await getStockExportRows(1, 2, readiness.data.snapshot_nonce);
    if (!rows.ok) throw new Error(rows.message);
    const sheet = await readExcelSheet(await buildExportWorkbookBlob(rows.data.rows), 'Hasil Stok Opname');
    expect(sheet.rows[0]).toEqual(['Nama Barang', 'Kode', 'Unit', 'Kuantitas', 'No. Seri/Produksi Aktif', 'Merupakan No. Produksi', 'Nomor Unik/Produksi', 'Kuantitas Nomor Produksi']);
    expect(sheet.rows[1]).toEqual(['Item', '001', 'pcs', { raw: '13' }, 'TIDAK', null, null, null]);
    expect(sheet.rows[2]).toEqual(['Lot item', '002', 'box', { raw: '4' }, 'YA', 'YA', 'L1', '4']);
    expect(sheet.rows.flat()).not.toContain('-');
    expect(sheet.rows.every((row) => row.length === 8)).toBe(true);
  });
});

function snapshot() {
  return {
    session: sqlite.prepare('SELECT revision, verified_revision, mutation_nonce FROM stock_count_sessions WHERE id = 1').get(),
    lines: sqlite.prepare('SELECT id, counted_micros, item_notes, accepted_micros FROM stock_count_lines ORDER BY id').all(),
    tracking: sqlite.prepare('SELECT line_id, identifier, quantity_micros FROM stock_count_tracking_entries ORDER BY id').all(),
    replacements: Number(sqlite.prepare('SELECT COUNT(*) AS count FROM stock_count_session_replacements').get()?.count),
  };
}

async function grant(email: string, permissions: string[]) {
  const role = `role-${email.split('@')[0]}`;
  sqlite.prepare('INSERT OR IGNORE INTO roles (name) VALUES (?)').run(role);
  sqlite.prepare('UPDATE users SET role = ? WHERE email = ?').run(role, email);
  await setRolePermissions(database(), Number(sqlite.prepare('SELECT id FROM roles WHERE name = ?').get(role)?.id), permissions);
}

const accepted = () => formRows().map((row) => ({ ...row, status: 'SESUAI' }));

describe('Session Replacement rejects invalid forms without writes', () => {
  it('rejects forged, foreign, stale and replayed identities', async () => {
    const identity = await issue();
    const before = snapshot();
    const form = (overrides: Partial<typeof identity>) => ({ companyName: 'WH', sessionDate: '2026-01-01', identity: { ...identity, ...overrides }, rows: accepted() });
    expect(await previewStockSessionReplacement(1, form({ signature: identity.signature.slice(0, -2) + 'xx' }))).toMatchObject({ ok: false, status: 409 });
    expect(await previewStockSessionReplacement(1, form({ sessionId: '2' }))).toMatchObject({ ok: false, status: 409, message: 'Form belongs to another session' });
    expect(await previewStockSessionReplacement(1, form({ revision: 0 }))).toMatchObject({ ok: false, status: 409 });
    expect(await previewStockSessionReplacement(1, form({ itemCodes: ['001'] }))).toMatchObject({ ok: false, status: 409 });
    // A signature made with another secret is not an issuance.
    expect(await previewStockSessionReplacement(1, form({ signature: 'AAAA' }))).toMatchObject({ ok: false, status: 409 });
    expect(snapshot()).toEqual(before);

    await replace(accepted());
    // The old form is now stale and its issuance used: it can never be replayed.
    expect(await previewStockSessionReplacement(1, form({}))).toMatchObject({ ok: false, status: 409 });
    expect(await previewStockSessionReplacement(1, form({ revision: 2, snapshotNonce: undefined }))).toMatchObject({ ok: false, status: 409 });
    expect(snapshot().replacements).toBe(1);
  });

  it('reports every invalid row with its Excel row number and item code', async () => {
    const identity = await issue();
    const workbook = await buildStokOpnameFormWorkbookBlob({ companyName: 'WH', sessionDate: '2026-01-01', identity, rows: [
      { ...accepted()[0], itemName: 'Renamed item', status: 'TIDAK SESUAI' },
      { ...accepted()[1], lot: 'L1 (3)' },
      { ...accepted()[1] },
      { no: 4, itemName: 'Extra', itemCode: '999', quantity: '1', unit: 'pcs', physicalQty: '1', status: 'SESUAI' },
    ] });
    const parsed = await parseStokOpnameFormWorkbook(workbook);
    expect(parsed.rows.map((row) => row.sourceRow)).toEqual([4, 5, 6, 7]);
    const before = snapshot();
    const result = await previewStockSessionReplacement(1, parsed);
    expect(result).toMatchObject({ ok: false, status: 400, message: 'Session replacement form is invalid' });
    if (result.ok) throw new Error('expected rejection');
    expect(result.details).toEqual([
      { row: 4, code: '001', message: 'Immutable item fields were changed' },
      { row: 5, code: '002', message: 'Lot quantities must sum to physical quantity' },
      { row: 6, code: '002', message: 'Duplicate item code' },
      { row: 7, code: '999', message: 'Unknown item code' },
    ]);
    const missing = await previewStockSessionReplacement(1, { ...parsed, rows: [parsed.rows[2]] });
    if (missing.ok) throw new Error('expected rejection');
    expect(missing.details).toContainEqual({ code: '001', message: 'Item is missing from form' });
    expect(snapshot()).toEqual(before);
  });

  it('rejects statuses other than SESUAI, unsafe formulas and dash identifiers', async () => {
    const identity = await issue();
    const before = snapshot();
    const check = async (row: Partial<StokOpnameFormRow>, message: string) => {
      const rows = accepted();
      rows[1] = { ...rows[1], ...row };
      const result = await previewStockSessionReplacement(1, { companyName: 'WH', sessionDate: '2026-01-01', identity, rows });
      if (result.ok) throw new Error('expected rejection');
      expect(result.details).toContainEqual({ row: 5, code: '002', message });
    };
    await check({ status: '' }, 'Every row must be marked SESUAI');
    await check({ status: 'TIDAK SESUAI' }, 'Every row must be marked SESUAI');
    await check({ catatan: '=HYPERLINK("x")' }, 'Unsafe formula or control character');
    await check({ lot: '- (4)' }, 'Invalid tracking identifier');
    await check({ physicalQty: null }, 'Physical quantity is required');
    await check({ lot: 'L1 (4)', expiredDate: '2027-01-01 (3)' }, 'Expiration quantity conflicts with its Lot');
    expect(snapshot()).toEqual(before);
  });

  it('requires the typed session ID and the reviewed content', async () => {
    const identity = await issue();
    const form = { companyName: 'WH', sessionDate: '2026-01-01', identity, rows: accepted() };
    const preview = await previewStockSessionReplacement(1, form);
    if (!preview.ok) throw new Error(preview.message);
    const before = snapshot();
    expect(await replaceStockSessionFromForm(1, form, { typedSessionId: '2', revision: 1, rowsHash: preview.data.rowsHash })).toMatchObject({ ok: false, status: 400 });
    const edited = { ...form, rows: [{ ...form.rows[0], physicalQty: '12' }, form.rows[1]] };
    expect(await replaceStockSessionFromForm(1, edited, { typedSessionId: '1', revision: 1, rowsHash: preview.data.rowsHash })).toMatchObject({ ok: false, status: 409, message: 'Reviewed form content changed; preview it again' });
    expect(snapshot()).toEqual(before);
  });
});

describe('Session Replacement races and permissions', () => {
  it('lets only one of two concurrent replacements commit', async () => {
    const first = await issue();
    const second = await issue();
    const forms = [first, second].map((identity) => ({ companyName: 'WH', sessionDate: '2026-01-01', identity, rows: accepted() }));
    const previews = await Promise.all(forms.map((form) => previewStockSessionReplacement(1, form)));
    const results = await Promise.all(forms.map((form, index) => {
      const preview = previews[index];
      if (!preview.ok) throw new Error(preview.message);
      return replaceStockSessionFromForm(1, form, { typedSessionId: '1', revision: 1, nonce: form.identity.snapshotNonce, rowsHash: preview.data.rowsHash });
    }));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({ ok: false, status: 409 });
    expect(snapshot()).toMatchObject({ session: { revision: 2, verified_revision: 2 }, replacements: 1 });
  });

  it('rejects a replacement after the revision moved on since the preview', async () => {
    const identity = await issue();
    const form = { companyName: 'WH', sessionDate: '2026-01-01', identity, rows: accepted() };
    const preview = await previewStockSessionReplacement(1, form);
    if (!preview.ok) throw new Error(preview.message);
    sqlite.exec(`UPDATE stock_count_sessions SET revision = 2, verified_revision = 2, mutation_nonce = 'nonce-2' WHERE id = 1`);
    const before = snapshot();
    expect(await replaceStockSessionFromForm(1, form, { typedSessionId: '1', revision: 1, nonce: identity.snapshotNonce, rowsHash: preview.data.rowsHash })).toMatchObject({ ok: false, status: 409 });
    expect(snapshot()).toEqual(before);
  });

  it('keeps opname:replace and opname:export independent and enforced on the server', async () => {
    const identity = await issue();
    const form = { companyName: 'WH', sessionDate: '2026-01-01', identity, rows: accepted() };
    await grant('exporter@example.com', ['opname:read-all', 'opname:export']);
    await grant('replacer@example.com', ['opname:read-all', 'opname:replace']);
    await grant('own@example.com', ['opname:read', 'opname:replace']);

    context.email = 'exporter@example.com';
    expect(await previewStockSessionReplacement(1, form)).toMatchObject({ ok: false, status: 403 });
    expect(await replaceStockSessionFromForm(1, form, { typedSessionId: '1', revision: 1, rowsHash: 'x' })).toMatchObject({ ok: false, status: 403 });

    // Replace authority needs session visibility too.
    context.email = 'own@example.com';
    expect(await previewStockSessionReplacement(1, form)).toMatchObject({ ok: false, status: 404 });

    context.email = 'replacer@example.com';
    expect(await issueStockOpnameForm(1, 1, 'nonce-1')).toMatchObject({ ok: false, status: 403 });
    const preview = await previewStockSessionReplacement(1, form);
    if (!preview.ok) throw new Error(preview.message);
    const replaced = await replaceStockSessionFromForm(1, form, { typedSessionId: '1', revision: 1, nonce: identity.snapshotNonce, rowsHash: preview.data.rowsHash });
    expect(replaced).toMatchObject({ ok: true, data: { toRevision: 2 } });
    expect(await getStockExportReadiness(1)).toMatchObject({ ok: false, status: 403 });
    context.email = 'super@example.com';
    const readiness = await getStockExportReadiness(1);
    if (!readiness.ok) throw new Error(readiness.message);
    context.email = 'replacer@example.com';
    expect(await getStockExportRows(1, 2, readiness.data.snapshot_nonce)).toMatchObject({ ok: false, status: 403 });

    // The replaced result is immediately exportable for an operator with opname:export.
    context.email = 'exporter@example.com';
    expect(await getStockExportRows(1, 2, readiness.data.snapshot_nonce)).toMatchObject({ ok: true, data: { rows: [['Item', '001', 'pcs', '13', 'TIDAK', '', '', ''], expect.anything()] } });
  });

  it('rechecks permission at commit after access is revoked', async () => {
    const identity = await issue();
    const form = { companyName: 'WH', sessionDate: '2026-01-01', identity, rows: accepted() };
    await grant('replacer@example.com', ['opname:read-all', 'opname:replace']);
    context.email = 'replacer@example.com';
    const preview = await previewStockSessionReplacement(1, form);
    if (!preview.ok) throw new Error(preview.message);
    await grant('replacer@example.com', ['opname:read-all']);
    const before = snapshot();
    expect(await replaceStockSessionFromForm(1, form, { typedSessionId: '1', revision: 1, nonce: identity.snapshotNonce, rowsHash: preview.data.rowsHash })).toMatchObject({ ok: false, status: 403 });
    expect(snapshot()).toEqual(before);
  });

  it('shows previous Accurate downloads in the preview', async () => {
    sqlite.exec(`INSERT INTO stock_count_export_history (session_id, revision, output_type, actor) VALUES (1, 1, 'accurate_import', 'super@example.com')`);
    const identity = await issue();
    const preview = await previewStockSessionReplacement(1, { companyName: 'WH', sessionDate: '2026-01-01', identity, rows: accepted() });
    expect(preview).toMatchObject({ ok: true, data: { previousAccurateDownloads: 1, changedCount: 1, before: [{ resultQty: '11', status: 'TIDAK SESUAI', movements: [{ direction: 'receipt', reference: 'SJ-IN-1', quantity: '2' }] }, expect.anything()], after: [{ resultQty: '13', status: 'SESUAI' }, expect.anything()] } });
  });
});

