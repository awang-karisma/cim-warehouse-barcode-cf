import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as WarehouseSession from '../warehouse-session';
import { readExcelSheet } from '../../lib/excel-import';
import { buildStokOpnameFormWorkbookBlob, parseStokOpnameFormWorkbook } from '../../lib/opname-form';
import { parsePreviousResults, previousHeaders } from '../../lib/previous-results';
import { getStockExportHistory, getStockExportReadiness, issueStockOpnameForm, previewStockSessionReplacement } from '../../lib/stock-functions';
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
  sqlite.exec(`
    INSERT INTO users (email, role) VALUES ('super@example.com', 'user'), ('reader@example.com', 'user'), ('own@example.com', 'user');
    INSERT INTO stock_count_sessions (id, warehouse_name, snapshot_at, source_filename, status, locked_by, lock_token, created_by, workflow_status, revision, verified_revision, verified_by, mutation_nonce, contributor_history_complete)
      VALUES (1, 'WH', '2026-01-01', 'snapshot.xlsx', 'active', 'super@example.com', 'token1', 'super@example.com', 'verified', 1, 1, 'super@example.com', 'nonce-1', 1),
             (2, 'WH2', '2026-01-01', 'other.xlsx', 'active', 'super@example.com', 'token2', 'super@example.com', 'active', 1, NULL, NULL, 'nonce-2', 1);
    INSERT INTO stock_count_lines (id, session_id, line_order, code_key, item_code, item_name, unit, expected_micros, counted_micros, tracking_type, expiration_required, item_notes)
      VALUES (10, 1, 0, '001', '001', 'Item', 'pcs', 10000000, 13000000, 'none', 0, 'Rak 1'),
             (11, 1, 1, '002', '002', 'Lot item', 'box', 10000000, 13000000, 'lot', 0, NULL),
             (12, 1, 2, '003', '003', 'Mixed lots', 'vial', 5000000, 5000000, 'lot', 0, NULL),
             (20, 2, 0, '001', '001', 'Item', 'pcs', 1000000, 1000000, 'none', 0, NULL);
    INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros, expiration_date)
      VALUES (11, 'A', 'A', 13000000, '2027-01-31'), (12, 'lot1', 'LOT1', 2000000, '2027-01-31'), (12, 'lot2', 'LOT2', 3000000, NULL);
    INSERT INTO stock_count_pending_issues (line_id, reference, quantity_micros, recorded_by, recipient, direction, arrival_date)
      VALUES (10, 'SJ-IN-1', 3000000, 'super@example.com', 'PT. A', 'receipt', '2026-01-01'),
             (11, 'SJ-IN-2', 2000000, 'super@example.com', 'PT. B', 'receipt', '2026-01-01');
    INSERT INTO stock_count_previous_results (session_id, data, source_filename, actor)
      VALUES (1, '{"suggestions":{},"brands":{"001":"Merek A","003":"","999":"Di luar tabel"}}', 'november.xlsx', 'super@example.com');
  `);
  context.email = 'super@example.com';
  context.event = {
    request: new Request('https://example.com/', { method: 'POST' }),
    response: { headers: new Headers() },
    locals: { warehouseBindings: { DB: database(), GOOGLE_CLIENT_ID: 'client', JWT_SECRET: 'a'.repeat(32), SUPERADMIN_EMAILS: 'super@example.com' } },
  };
});
afterEach(() => sqlite.close());

async function grant(email: string, permissions: string[]) {
  const role = `role-${email.split('@')[0]}`;
  sqlite.prepare('INSERT OR IGNORE INTO roles (name) VALUES (?)').run(role);
  sqlite.prepare('UPDATE users SET role = ? WHERE email = ?').run(role, email);
  await setRolePermissions(database(), Number(sqlite.prepare('SELECT id FROM roles WHERE name = ?').get(role)?.id), permissions);
}

function counts() {
  return {
    issuances: Number(sqlite.prepare('SELECT COUNT(*) AS count FROM stock_count_session_replacement_issuances').get()?.count),
    history: Number(sqlite.prepare(`SELECT COUNT(*) AS count FROM stock_count_export_history WHERE output_type = 'stok_opname_form'`).get()?.count),
  };
}

async function issued() {
  const result = await issueStockOpnameForm(1, 1, 'nonce-1');
  if (!result.ok) throw new Error(result.message);
  return result.data;
}

function zipText(bytes: Uint8Array): string {
  // Decompress every entry so the test can inspect formulas and sheet names.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let text = '';
  for (let pos = 0; pos + 30 < bytes.length;) {
    if (view.getUint32(pos, true) !== 0x04034b50) break;
    const method = view.getUint16(pos + 8, true);
    const size = view.getUint32(pos + 18, true);
    const nameLength = view.getUint16(pos + 26, true);
    const extraLength = view.getUint16(pos + 28, true);
    const start = pos + 30 + nameLength + extraLength;
    const data = bytes.subarray(start, start + size);
    text += new TextDecoder().decode(method === 0 ? data : inflateRawSync(data));
    pos = start + size;
  }
  return text;
}

describe('Stok Opname Form issued from the server result', () => {
  it('builds every row on the server from the verified result', async () => {
    const form = await issued();
    expect(form).toMatchObject({ companyName: 'WH', sessionDate: '2026-01-01', filename: 'stok-opname-1-revision-1.xlsx', identity: { sessionId: '1', revision: 1, itemCodes: ['001', '002', '003'] } });
    expect(form.rows).toEqual([
      { no: 1, itemName: 'Item', itemCode: '001', quantity: '10', unit: 'pcs', physicalQty: '10', status: 'SESUAI', expiredDate: '', lot: '', keterangan: '3 dari PT. A', catatan: 'Rak 1', trackingType: 'none' },
      { no: 2, itemName: 'Lot item', itemCode: '002', quantity: '10', unit: 'box', physicalQty: '13', status: 'TIDAK SESUAI', expiredDate: '2027-01-31 (13)', lot: 'A (13)', keterangan: '2 dari PT. B\nSelisih +1 box', catatan: '', trackingType: 'lot' },
      { no: 3, itemName: 'Mixed lots', itemCode: '003', quantity: '5', unit: 'vial', physicalQty: '5', status: 'SESUAI', expiredDate: '2027-01-31 (2);- (3)', lot: 'lot1 (2);lot2 (3)', keterangan: '', catatan: '', trackingType: 'lot' },
    ]);
    // Conflicting brands stay blank; codes beyond the item table are carried forward.
    expect(form.brands).toEqual([{ itemCode: '001', brand: 'Merek A' }, { itemCode: '999', brand: 'Di luar tabel' }]);
  });

  it('uses the company name recorded from the Snapshot report in the heading', async () => {
    sqlite.exec(`UPDATE stock_count_sessions SET company_name = 'PT Contoh' WHERE id = 1`);
    expect((await issued()).companyName).toBe('PT Contoh');
  });

  it('records the form download in export history', async () => {
    await issued();
    expect(counts()).toEqual({ issuances: 1, history: 1 });
    const history = await getStockExportHistory(1);
    expect(history).toMatchObject({ ok: true, data: [{ revision: 1, output_type: 'stok_opname_form', actor: 'super@example.com' }] });
  });

  it('is available while the Accurate Import is blocked', async () => {
    const readiness = await getStockExportReadiness(1);
    expect(readiness).toMatchObject({ ok: true, data: { ready: false } });
    expect(await issueStockOpnameForm(1, 1, 'nonce-1')).toMatchObject({ ok: true });
  });

  it('rejects stale, unverified, forbidden and invisible requests without recording them', async () => {
    expect(await issueStockOpnameForm(1, 2, 'nonce-1')).toMatchObject({ ok: false, status: 409 });
    expect(await issueStockOpnameForm(1, 1, 'nonce-old')).toMatchObject({ ok: false, status: 409 });
    expect(await issueStockOpnameForm(2, 1, 'nonce-2')).toMatchObject({ ok: false, status: 409 });
    await grant('reader@example.com', ['opname:read-all']);
    context.email = 'reader@example.com';
    expect(await issueStockOpnameForm(1, 1, 'nonce-1')).toMatchObject({ ok: false, status: 403 });
    await grant('own@example.com', ['opname:read', 'opname:export']);
    context.email = 'own@example.com';
    expect(await issueStockOpnameForm(1, 1, 'nonce-1')).toMatchObject({ ok: false, status: 404 });
    expect(counts()).toEqual({ issuances: 0, history: 0 });
  });

  it('writes the lookup sheet, the VLOOKUP and the result values into the workbook', async () => {
    const form = await issued();
    const blob = await buildStokOpnameFormWorkbookBlob(form);
    const xml = zipText(new Uint8Array(await blob.arrayBuffer()));
    expect(xml).toContain('name="Merek Barang"');
    expect(xml).toContain(`<f>=IFERROR(VLOOKUP(C4,'Merek Barang'!$A:$B,2,FALSE),"")</f>`);
    const main = await readExcelSheet(blob, 'Stok Opname Form');
    expect(main.rows[0][0]).toBe('WH');
    expect(main.rows[2]).toEqual(['No.', 'Nama Barang', 'Kode Barang', 'Merk Barang', 'Kuantitas', 'Satuan', 'Fisik', 'Sesuai/Tidak Sesuai', 'Expired Date', 'No. Lot', 'Keterangan', 'Catatan']);
    expect(main.rows[4].slice(6, 11)).toEqual(['13', 'TIDAK SESUAI', '2027-01-31 (13)', 'A (13)', '2 dari PT. B\nSelisih +1 box']);
    const lookup = await readExcelSheet(blob, 'Merek Barang');
    expect(lookup.rows).toEqual([['Kode Barang', 'Nama Merek Barang'], ['001', 'Merek A'], ['999', 'Di luar tabel']]);
    const parsed = await parseStokOpnameFormWorkbook(blob);
    expect(parsed.identity).toEqual(form.identity);
  });

  it('round-trips through Previous Results as identifier and date suggestions only', async () => {
    const blob = await buildStokOpnameFormWorkbookBlob(await issued());
    const main = await readExcelSheet(blob, 'Stok Opname Form');
    const lookup = await readExcelSheet(blob, 'Merek Barang');
    const mapping = previousHeaders(main, 3);
    expect(mapping).toMatchObject({ code: 3, identifiers: 10, dates: 9 });
    const { data, preview } = parsePreviousResults(main, 3, mapping, ['001', '002', '003'], lookup);
    expect(data.suggestions).toEqual({
      '002': [{ identifier: 'A', expiration_date: '2027-01-31' }],
      '003': [{ identifier: 'lot1', expiration_date: '2027-01-31' }, { identifier: 'lot2', expiration_date: null }],
    });
    // Old counts, statuses and movement prose never become data.
    expect(JSON.stringify(data)).not.toMatch(/\(13\)|SESUAI|dari PT/);
    expect(data.brands).toMatchObject({ '001': 'Merek A', '999': 'Di luar tabel' });
    expect(preview.map((entry) => entry.row)).toEqual([4, 5, 6]);
  });

  it('accepts the downloaded form for Session Replacement review', async () => {
    const parsed = await parseStokOpnameFormWorkbook(await buildStokOpnameFormWorkbookBlob(await issued()));
    parsed.rows = parsed.rows.map((row) => ({ ...row, status: 'SESUAI' }));
    expect(await previewStockSessionReplacement(1, parsed)).toMatchObject({ ok: true });
  });
});
