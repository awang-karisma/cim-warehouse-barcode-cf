// Loads the docs mock dataset into the local app the way a user would: the
// Snapshot and Tracking Reference workbooks through the Stock Opname import form,
// the print queue through the Barcode page's Excel import, and counts, Pending
// Dispatches, submission and verification through the app's own server
// functions. Nothing writes the database directly.
import type { Browser, BrowserContext, Page } from 'playwright';
import type * as OpnameForm from '../../src/lib/opname-form.ts';
import writeXlsxFile from 'write-excel-file/universal-single-thread';
import { snapshotReport, trackingReferenceReport } from './mock-data/accurate-reports.ts';
import { loadFixture, type MockFixture, type MockSession } from './mock-data/fixture.ts';
import { VIEWPORT, xlsxFile } from './shared.ts';

type StockFunctions = typeof import('../../src/lib/stock-functions.ts');
export interface SeededApp {
  storageState: Awaited<ReturnType<BrowserContext['storageState']>>;
  forms?: Awaited<ReturnType<typeof replacementForms>>;
}

const SNAPSHOT_FILE = 'kuantitas-barang-per-gudang.xlsx';
const TIMEOUT_MS = 30_000;

/** Issue once during seeding; capture steps only preview the edited files. */
async function replacementForms(page: Page, id: number, fixture: MockFixture, session: MockSession) {
  const item = fixture.items.find(item => item.code === 'LFN485')!;
  const lot = item.stock[session.warehouse].numbers![0];
  const files = await page.evaluate(async ({ id, apiPath, formPath, code, lot, dispatches }) => {
    const api = await import(/* @vite-ignore */ apiPath) as StockFunctions;
    const { buildStokOpnameFormWorkbookBlob } = await import(/* @vite-ignore */ formPath) as typeof OpnameForm;
    const ready = await api.getStockExportReadiness(id);
    if (!ready.ok) throw new Error(ready.message);
    const issued = await api.issueStockOpnameForm(id, ready.data.revision, ready.data.snapshot_nonce);
    if (!issued.ok) throw new Error(issued.message);
    const form = issued.data;
    for (const row of form.rows) {
      row.status = 'SESUAI';
      // Use short document references so all before/after rows fit in the dialog.
      const dispatch = dispatches.find(dispatch => dispatch.code === row.itemCode);
      row.keterangan = dispatch && row.itemCode !== code ? `SJ ${dispatch.reference.split('/').at(-1)}` : '';
    }
    const row = form.rows.find(row => row.itemCode === code)!;
    row.physicalQty = String(lot.quantity + 1);
    row.lot = `${lot.identifier} (${row.physicalQty})`;
    row.catatan = 'Hitung ulang';
    const files: number[][] = [];
    for (const count of [lot.quantity, lot.quantity + 1]) {
      row.expiredDate = `${lot.expirationDate} (${count})`;
      const blob = await buildStokOpnameFormWorkbookBlob(form);
      files.push(Array.from(new Uint8Array(await blob.arrayBuffer())));
    }
    return files;
  }, { id, code: item.code, lot, dispatches: session.pendingDispatches, apiPath: '/src/lib/stock-functions.ts', formPath: '/src/lib/opname-form.ts' });
  return {
    invalid: xlsxFile('replacement-invalid.xlsx', Uint8Array.from(files[0])),
    preview: xlsxFile('replacement-preview.xlsx', Uint8Array.from(files[1])),
  };
}

export async function seedApp(browser: Browser, baseUrl: string, fixture: MockFixture = loadFixture(), issueForms = false): Promise<SeededApp> {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'en-US' });
  context.setDefaultTimeout(TIMEOUT_MS);
  try {
    const page = await context.newPage();
    const snapshot = await snapshotReport(fixture);
    let forms: SeededApp['forms'];
    for (const session of fixture.app.sessions) {
      const created = await importSnapshot(page, baseUrl, fixture, session, snapshot);
      await recordSession(page, fixture, session, created);
      if (issueForms && session.state === 'verified') forms = await replacementForms(page, created.id, fixture, session);
    }
    await importPrintQueue(page, baseUrl, fixture);
    return { storageState: await context.storageState({ indexedDB: true }), forms };
  } finally {
    await context.close();
  }
}

async function importSnapshot(page: Page, baseUrl: string, fixture: MockFixture, session: MockSession, snapshot: Uint8Array) {
  await page.goto(new URL('/opname', baseUrl).href, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Import warehouse snapshot', exact: true }).first().click();
  await page.locator('#opname-import-snapshot-at').fill(`${fixture.cutoff}T17:00`);
  await page.locator('#excel-import-file').setInputFiles(xlsxFile(SNAPSHOT_FILE, snapshot));
  await page.getByText('Accurate warehouse report detected').waitFor();
  await page.getByLabel('Choose warehouse from report').selectOption(session.warehouse);
  await page.getByLabel('Tracking Reference (optional)').setInputFiles(
    xlsxFile(`stok-nomor-seri-${slug(session.warehouse)}.xlsx`, await trackingReferenceReport(fixture, session.warehouse)));
  await page.getByRole('button', { name: 'Review report', exact: true }).click();
  await page.getByText(`Rows ready to import: ${fixture.items.length}`).waitFor();
  const [res] = await Promise.all([
    page.waitForResponse((candidate) => candidate.url().endsWith('/_warehouse/stock-import')),
    page.getByRole('button', { name: 'Import snapshot', exact: true }).click(),
  ]);
  const body = await res.json() as { session?: { id: number }; lock_token?: string; error?: string };
  if (!res.ok() || !body.session || !body.lock_token) throw new Error(`Snapshot import for ${session.warehouse} failed: ${body.error ?? res.status()}`);
  return { id: body.session.id, token: body.lock_token };
}

/** Counts, Pending Dispatches and the session state, through the app's server functions. */
async function recordSession(page: Page, fixture: MockFixture, session: MockSession, created: { id: number; token: string }) {
  const items = Object.fromEntries(fixture.items.map((item) => [item.code, { tracking: item.tracking }]));
  await page.evaluate(async ({ module, id, token, session, items }) => {
    const api = await import(/* @vite-ignore */ module) as StockFunctions;
    const unwrap = <T,>(result: { ok: true; data: T } | { ok: false; status: number; message: string }, step: string): T => {
      if (!result.ok) throw new Error(`${step}: ${result.status} ${result.message}`);
      return result.data;
    };
    const detail = unwrap(await api.getStockSession(id, token), 'load session');
    const lineId = (code: string) => {
      const line = detail.lines.find((candidate) => candidate.item_code === code);
      if (!line) throw new Error(`item ${code} is not in the Snapshot`);
      return line.id;
    };
    for (const count of session.counts) {
      if (items[count.code].tracking === 'none') {
        unwrap(await api.scanStockSession(id, token, count.code, String(count.quantity)), `count ${count.code}`);
        continue;
      }
      for (const number of count.numbers ?? []) {
        unwrap(await api.recordStockTracking(id, lineId(count.code), token, {
          identifier: number.identifier, quantity: String(number.quantity), mode: 'count', expiration_date: number.expirationDate,
        }), `count ${count.code} ${number.identifier}`);
      }
    }
    for (const dispatch of session.pendingDispatches) {
      unwrap(await api.replaceStockPendingIssues(id, lineId(dispatch.code), token, [{
        reference: dispatch.reference,
        quantity: String(dispatch.quantity),
        recipient: dispatch.recipient,
        notes: dispatch.notes,
        expiration_date: null,
        ...(dispatch.numbers ? { tracking_entries: dispatch.numbers.map((number) => ({ identifier: number.identifier, quantity: String(number.quantity), expiration_date: number.expirationDate })) } : {}),
      }]), `Pending Dispatch ${dispatch.reference}`);
    }
    if (session.state === 'counting') return;
    const current = unwrap(await api.getStockSession(id, token), 'reload session');
    const submitted = unwrap(await api.submitStockSession(id, token, current.revision), 'submit');
    if (session.state === 'verified') unwrap(await api.verifyStockSession(id, submitted.revision), 'verify');
  }, { module: '/src/lib/stock-functions.ts', id: created.id, token: created.token, session, items });
}

/** The mock print queue as an Excel list, the way a user would import it on the Barcode page. */
export async function printQueueWorkbook(fixture: MockFixture = loadFixture()) {
  const byCode = new Map(fixture.items.map((item) => [item.code, item]));
  const rows = fixture.app.printQueue.map(({ code, quantity }) => {
    const item = byCode.get(code)!;
    return [item.code, item.name, quantity, item.unit];
  });
  const blob = await writeXlsxFile([
    ['Kode Barang', 'Nama Barang', 'Kuantitas', 'Satuan'].map((value) => ({ value, type: String })),
    ...rows.map(([code, name, quantity, unit]) => [
      { value: String(code), type: String }, { value: String(name), type: String }, { value: Number(quantity), type: Number }, { value: String(unit), type: String },
    ]),
  ], { sheet: 'Antrean Cetak' }).toBlob();
  return { rowCount: rows.length, file: xlsxFile('antrean-cetak.xlsx', new Uint8Array(await blob.arrayBuffer())) };
}

async function importPrintQueue(page: Page, baseUrl: string, fixture: MockFixture) {
  const { rowCount, file } = await printQueueWorkbook(fixture);
  await page.goto(new URL('/barcode', baseUrl).href, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Import Excel', exact: true }).click();
  await page.locator('#excel-import-file').setInputFiles(file);
  await page.getByText(`Rows ready to import: ${rowCount}`).waitFor();
  await page.getByRole('button', { name: 'Append to queue', exact: true }).last().click();
  await page.getByText(`Imported ${rowCount} rows.`).waitFor();
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
