// One-time seed of the docs Data Usaha in Accurate Online, from the docs mock
// dataset. It runs inside the docs Data Usaha only (accurate.ts opens and checks
// it first) and is the only step allowed to save. It fills Accurate through its
// own Excel imports and creates once the records the docs show:
// - warehouses (Accurate has no warehouse import, so through the Gudang form);
// - items (Barang & Jasa → Impor dari Excel);
// - opening stock with Lot and Serial Numbers and Expiration Dates (one
//   Penyesuaian Persediaan, Rincian → Impor Barang);
// - a Perintah Stok Opname in Dalam Penghitungan (Hasil from the counting
//   session's counts) and one Selesai (Hasil equal to the book stock, so
//   processing leaves the stock as in the fixture);
// - the modified Kuantitas Barang per Gudang report, memorized.
//
// "Already seeded?" is read back from Accurate on every run, record by record
// (warehouse names, item codes, the fixed Keterangan of each seeded record, the
// memorized report name), so a second run adds nothing and an interrupted seed
// finishes only what it left out.
import type { Locator, Page } from 'playwright';
import { bookStockCounts, itemImportWorkbook, openingStockWorkbook, stockOpnameResultWorkbook } from './mock-data/accurate-imports.ts';
import { loadFixture, type MockCount, type MockFixture } from './mock-data/fixture.ts';

/** Fixed names and Keterangan that mark the records the seed created. Never change them: they are the seeded check. */
export const SEED_RECORDS = {
  openingStock: 'Saldo awal mock data docs',
  countingOrder: 'Stok opname contoh untuk dokumentasi (Dalam Penghitungan)',
  processedOrder: 'Stok opname contoh untuk dokumentasi (Selesai)',
  countingResult: 'Hasil hitung sementara untuk dokumentasi',
  processedResult: 'Hasil hitung lengkap untuk dokumentasi',
  snapshotReport: 'Kuantitas Barang per Gudang (Snapshot)',
} as const;

const PERSON_IN_CHARGE = 'Kepala Gudang';
/** Beban Selisih Stok, required by Proses Opname: Accurate's default "Beban Operasional Lainnya". */
const STOCK_VARIANCE_ACCOUNT = '600020';
/** Kolom Data added to Kuantitas Barang per Gudang, as the docs list them: [search, folder, field, Baris Analisa label]. */
const SNAPSHOT_COLUMNS = [
  ['Kode Barang', null, 'Kode Barang', 'Kode Barang'],
  ['Satuan', 'Satuan', 'Nama', 'Nama Satuan'],
  ['No. Seri', null, 'No. Seri', 'No. Seri'],
  ['Tipe Nomor Seri', null, 'Tipe Nomor Seri', 'Tipe Nomor Seri'],
  ['kadaluarsa', null, 'Pakai tanggal kadaluarsa', 'Pakai tanggal kadaluarsa'],
] as const;

export type OrderStatus = 'Menunggu Eksekusi' | 'Dalam Penghitungan' | 'Selesai' | (string & {});

/** What the docs Data Usaha holds, as far as the seed is concerned. */
export interface SeedState {
  warehouses: string[];
  itemCodes: string[];
  /** Keterangan of every Penyesuaian Persediaan. */
  adjustments: string[];
  orders: { number: string; description: string; status: OrderStatus }[];
  memorizedReports: string[];
}

export type SeedStep =
  | { kind: 'warehouses'; names: string[] }
  | { kind: 'items'; codes: string[] }
  | { kind: 'opening-stock' }
  | { kind: 'create-order'; warehouse: string; description: string }
  | { kind: 'start-counting'; description: string }
  | { kind: 'process-order'; description: string }
  | { kind: 'snapshot-report' };

interface SeedOrder {
  description: string;
  warehouse: string;
  resultDescription: string;
  counts: MockCount[];
  processed: boolean;
}

/** The two Perintah Stok Opname the docs show, tied to the app's counting and verified sessions. */
function seedOrders(fixture: MockFixture): SeedOrder[] {
  const session = (state: 'counting' | 'verified') => {
    const found = fixture.app.sessions.find((candidate) => candidate.state === state);
    if (!found) throw new Error(`the mock dataset has no ${state} session`);
    return found;
  };
  const counting = session('counting');
  const verified = session('verified');
  return [
    { description: SEED_RECORDS.countingOrder, warehouse: counting.warehouse, resultDescription: SEED_RECORDS.countingResult, counts: counting.counts, processed: false },
    {
      description: SEED_RECORDS.processedOrder,
      warehouse: verified.warehouse,
      resultDescription: SEED_RECORDS.processedResult,
      counts: bookStockCounts(fixture, verified.warehouse),
      processed: true,
    },
  ];
}

/** The steps that bring the docs Data Usaha from `state` to fully seeded; empty when nothing is missing. */
export function seedPlan(state: SeedState, fixture: MockFixture): SeedStep[] {
  const steps: SeedStep[] = [];
  const names = fixture.warehouses.filter((name) => !state.warehouses.includes(name));
  if (names.length) steps.push({ kind: 'warehouses', names });
  const codes = fixture.items.map((item) => item.code).filter((code) => !state.itemCodes.includes(code));
  if (codes.length) steps.push({ kind: 'items', codes });
  if (!state.adjustments.includes(SEED_RECORDS.openingStock)) steps.push({ kind: 'opening-stock' });
  for (const order of seedOrders(fixture)) {
    const status = state.orders.find((candidate) => candidate.description === order.description)?.status;
    if (!status) steps.push({ kind: 'create-order', warehouse: order.warehouse, description: order.description });
    if (!status || status === 'Menunggu Eksekusi') steps.push({ kind: 'start-counting', description: order.description });
    if (order.processed && status !== 'Selesai') steps.push({ kind: 'process-order', description: order.description });
  }
  if (!state.memorizedReports.includes(SEED_RECORDS.snapshotReport)) steps.push({ kind: 'snapshot-report' });
  return steps;
}

export function describeStep(step: SeedStep): string {
  switch (step.kind) {
    case 'warehouses': return `create Gudang ${step.names.join(', ')}`;
    case 'items': return `import ${step.codes.length} Barang & Jasa`;
    case 'opening-stock': return `import the opening stock (Penyesuaian Persediaan "${SEED_RECORDS.openingStock}")`;
    case 'create-order': return `create Perintah Stok Opname "${step.description}" for ${step.warehouse}`;
    case 'start-counting': return `import Hasil Stok Opname for "${step.description}"`;
    case 'process-order': return `Proses Opname "${step.description}"`;
    case 'snapshot-report': return `memorize report "${SEED_RECORDS.snapshotReport}"`;
  }
}

/** Turned on by the seed around its own steps; accurate.ts aborts every write while it is off. */
export interface WriteSwitch {
  seeding: boolean;
}

/**
 * Seeds the open docs Data Usaha when anything is missing, then checks Accurate
 * holds everything. Returns the steps it ran (none on an already seeded Data Usaha).
 * Throws when a step fails; the caller turns that into a warning.
 */
export async function seedDocsDataUsaha(app: Page, writes: WriteSwitch, fixture: MockFixture = loadFixture()): Promise<string[]> {
  const steps = seedPlan(await readSeedState(app), fixture);
  const done: string[] = [];
  if (steps.length === 0) return done;
  writes.seeding = true;
  try {
    await finishFirstRunSetup(app);
    for (const step of steps) {
      const label = describeStep(step);
      console.log(`Accurate seed: ${label}`);
      try {
        await runStep(app, step, fixture);
      } catch (error) {
        throw new Error(`${label}: ${firstLine(error)}`, { cause: error });
      }
      done.push(label);
    }
  } finally {
    writes.seeding = false;
  }
  const left = seedPlan(await readSeedState(app), fixture);
  if (left.length) throw new Error(`Accurate still lacks: ${left.map(describeStep).join('; ')}`);
  return done;
}

// ---------------------------------------------------------------------------
// Reading the seed state through the screens' own list requests.

async function post<T>(app: Page, path: string, params: Record<string, string> = {}): Promise<T> {
  const body = await app.evaluate(async ([path, params]) => {
    const dsi = new URL(location.href).searchParams.get('_dsi') ?? '';
    const response = await fetch(path, {
      method: 'POST',
      body: new URLSearchParams({ _dsi: dsi, ...params }),
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    return response.text();
  }, [path, params] as const);
  const parsed = JSON.parse(body) as { s?: boolean; d?: unknown };
  if (!parsed.s) throw new Error(`Accurate refused ${path}`);
  return parsed.d as T;
}

const LIST = { 'sp.pageSize': '100' };

export async function readSeedState(app: Page): Promise<SeedState> {
  const [warehouses, items, adjustments, orders, reports] = await Promise.all([
    post<{ name: string }[]>(app, '/accurate/inventory/search-warehouse.do', LIST),
    post<{ no: string }[]>(app, '/accurate/inventory/search-item.do', { ...LIST, 'sp.pageSize': '1000' }),
    post<{ description: string | null }[]>(app, '/accurate/inventory/search-item-adjustment.do', LIST),
    post<{ number: string; description: string | null; statusName: string }[]>(app, '/accurate/inventory/search-stock-opname-order.do', LIST),
    post<{ reportIndex: { name: string; childList?: { reportList?: { name: string }[] }[] }[] }>(app, '/accurate/report/search-report.do'),
  ]);
  const memorized = reports.reportIndex.find((category) => category.name === 'Memorize');
  return {
    warehouses: warehouses.map((warehouse) => warehouse.name),
    itemCodes: items.map((item) => item.no),
    adjustments: adjustments.map((adjustment) => adjustment.description ?? ''),
    orders: orders.map((order) => ({ number: order.number, description: order.description ?? '', status: order.statusName })),
    memorizedReports: (memorized?.childList ?? []).flatMap((child) => (child.reportList ?? []).map((report) => report.name)),
  };
}

async function waitForState(app: Page, what: string, done: (state: SeedState) => boolean, timeout = 60_000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    await failOnErrorDialog(app);
    if (done(await readSeedState(app))) return;
    if (Date.now() > deadline) throw new Error(`Accurate did not show ${what} in time`);
    await app.waitForTimeout(2000);
  }
}

// ---------------------------------------------------------------------------
// Steps, through Accurate's own screens.

async function runStep(app: Page, step: SeedStep, fixture: MockFixture) {
  switch (step.kind) {
    case 'warehouses': return createWarehouses(app, step.names);
    case 'items': return importItems(app, { ...fixture, items: fixture.items.filter((item) => step.codes.includes(item.code)) }, step.codes);
    case 'opening-stock': return importOpeningStock(app, fixture);
    case 'create-order': return createOrder(app, step.warehouse, step.description);
    case 'start-counting': return startCounting(app, fixture, step.description);
    case 'process-order': return processOrder(app, step.description);
    case 'snapshot-report': return memorizeSnapshotReport(app, fixture);
  }
}

async function createWarehouses(app: Page, names: string[]) {
  const module = await openModule(app, 'accurate__inventory__warehouse');
  for (const name of names) {
    await newForm(module);
    const input = module.locator('input[name=name]:visible');
    await input.fill(name);
    await input.press('Tab');
    await save(app, module);
    await waitForState(app, `Gudang ${name}`, (state) => state.warehouses.includes(name));
  }
}

async function importItems(app: Page, fixture: MockFixture, codes: string[]) {
  const module = await openModule(app, 'accurate__inventory__item-import');
  await module.locator('input[type=file]').first().setInputFiles(xlsx('barang-dan-jasa.xlsx', await itemImportWorkbook(fixture)));
  await module.getByRole('button', { name: 'Unggah' }).click();
  // Pemetaan Kolom Data: the template headers map themselves. Each wizard step
  // name shows twice (step list and heading), and every step has a Lanjutkan.
  await shown(module, 'Pemetaan Kolom Data', false).waitFor({ timeout: 60_000 });
  await module.getByRole('button', { name: /Lanjutkan/ }).filter({ visible: true }).first().click();
  await shown(module, 'Konfirmasi Impor Data', false).waitFor({ timeout: 60_000 });
  await module.getByRole('button', { name: /Lanjutkan/ }).filter({ visible: true }).first().click();
  await shown(module, 'Hasil Impor Data', false).waitFor({ timeout: 120_000 });
  const result = await module.innerText();
  if (!result.includes(`${codes.length} Data Berhasil Diproses`)) throw new Error(`item import: ${result.replace(/\s+/g, ' ').trim()}`);
  await waitForState(app, 'the imported items', (state) => codes.every((code) => state.itemCodes.includes(code)));
}

async function importOpeningStock(app: Page, fixture: MockFixture) {
  const module = await openModule(app, 'accurate__inventory__item-adjustment');
  await newForm(module);
  await module.locator('a[title="Rincian Barang"]:visible').click().catch(() => {});
  await module.locator('button[name=btnGetFrom]:visible', { hasText: 'Rincian' }).click();
  await app.locator('.dropdown-menu:visible').getByText('Impor Barang').click();
  const lines = fixture.items.reduce((sum, item) => sum + fixture.warehouses.filter((name) => item.stock[name].quantity > 0).length, 0);
  await importIntoForm(app, xlsx('saldo-awal.xlsx', await openingStockWorkbook(fixture)), `${lines} berhasil terimpor, 0 gagal`);
  await describeForm(module, SEED_RECORDS.openingStock);
  await save(app, module);
  await waitForState(app, 'the opening stock', (state) => state.adjustments.includes(SEED_RECORDS.openingStock));
}

async function createOrder(app: Page, warehouse: string, description: string) {
  const module = await openModule(app, 'accurate__inventory__stock-opname-order');
  await newForm(module);
  await module.locator('input[name=personCharged]:visible').fill(PERSON_IN_CHARGE);
  await pick(app, module.locator('input[name=warehouse]:visible'), warehouse, exactly(warehouse));
  // Dikerjakan oleh: the test account's only user, who may then enter the Hasil.
  const users = module.locator('input[name=userList]:visible');
  await users.locator('xpath=..').locator('button, .btn-search, i').last().click();
  const options = app.locator('ul.lookup-search-result:visible li');
  await options.first().waitFor({ timeout: 15_000 });
  if ((await options.count()) !== 1) throw new Error(`expected one user for Dikerjakan oleh, found ${await options.count()}`);
  await options.first().click();
  const text = module.locator('textarea[name=description]:visible');
  await text.fill(description);
  await text.press('Tab');
  await save(app, module);
  await waitForState(app, `Perintah Stok Opname "${description}"`, (state) => state.orders.some((order) => order.description === description));
}

async function startCounting(app: Page, fixture: MockFixture, description: string) {
  const order = seedOrders(fixture).find((candidate) => candidate.description === description);
  const number = (await readSeedState(app)).orders.find((candidate) => candidate.description === description)?.number;
  if (!order || !number) throw new Error(`Perintah Stok Opname "${description}" not found`);
  const module = await openModule(app, 'accurate__inventory__stock-opname-result');
  await newForm(module);
  await pick(app, module.locator('input[name=order]:visible'), number, new RegExp(escapeRegExp(number)));
  await app.waitForTimeout(2000);
  await module.locator('a[title="Rincian Barang"]:visible').click();
  await module.locator('button[name=btnGetFrom]:visible').click();
  await app.locator('.dropdown-menu:visible').getByText('Impor dari Excel').click();
  const workbook = xlsx('hasil-stok-opname.xlsx', await stockOpnameResultWorkbook(fixture, order.counts));
  await importIntoForm(app, workbook, `${order.counts.length} baris barang. ${order.counts.length} berhasil terimpor`);
  await describeForm(module, order.resultDescription);
  await save(app, module);
  await waitForState(app, `"${description}" in Dalam Penghitungan`, (state) =>
    state.orders.some((candidate) => candidate.description === description && candidate.status !== 'Menunggu Eksekusi'));
}

async function processOrder(app: Page, description: string) {
  await setStockVarianceAccount(app);
  const number = (await readSeedState(app)).orders.find((candidate) => candidate.description === description)?.number;
  if (!number) throw new Error(`Perintah Stok Opname "${description}" not found`);
  const module = await openModule(app, 'accurate__inventory__stock-opname-order');
  await showList(module);
  await module.locator('.slick-row').filter({ hasText: number }).first().click();
  const process = module.locator('button[name=btnProcessAdjustment]:visible');
  await process.waitFor({ timeout: 30_000 });
  await process.click();
  await app.locator('.window:visible').filter({ hasText: 'Proses Opname akan' }).getByRole('button', { name: 'Ya' }).click();
  await waitForState(app, `"${description}" Selesai`, (state) =>
    state.orders.some((candidate) => candidate.description === description && candidate.status === 'Selesai'), 120_000);
}

/** Preferensi → Akun Perkiraan → Persediaan → Beban Selisih Stok, which Proses Opname needs. */
async function setStockVarianceAccount(app: Page) {
  const module = await openModule(app, 'accurate__company__preferences');
  await shown(module, 'Akun Perkiraan').click();
  await shown(module, 'Persediaan').click();
  await shown(module, 'Beban Selisih Stok').waitFor();
  if (await varianceAccountSet(module)) return;
  const input = module.getByPlaceholder('Cari/Pilih Akun Perkiraan...').filter({ visible: true }).first();
  await pick(app, input, STOCK_VARIANCE_ACCOUNT, new RegExp(STOCK_VARIANCE_ACCOUNT));
  await module.getByRole('button', { name: /Simpan/ }).filter({ visible: true }).click();
  await app.waitForTimeout(3000);
  await failOnErrorDialog(app);
}

async function varianceAccountSet(module: Locator): Promise<boolean> {
  const text = await module.innerText();
  const after = text.slice(text.indexOf('Beban Selisih Stok'));
  return after.slice(0, after.indexOf('Pekerjaan Pesanan')).includes(`[${STOCK_VARIANCE_ACCOUNT}]`);
}

/** Daftar Laporan → Gudang → Kuantitas Barang per Gudang, modified as the docs describe, then Memorize. */
async function memorizeSnapshotReport(app: Page, fixture: MockFixture) {
  const module = await openModule(app, 'accurate__report__report');
  await module.getByText('Gudang', { exact: true }).first().click();
  await module.getByText('Kuantitas Barang per Gudang', { exact: true }).filter({ visible: true }).first().click();
  const parameters = app.locator('.window:visible').filter({ hasText: 'Parameter Laporan' });
  await parameters.waitFor({ timeout: 30_000 });
  await pick(app, parameters.getByPlaceholder('Cari/Pilih...').filter({ visible: true }).nth(0), 'Semua', /Semua Kategori/);
  for (const warehouse of fixture.warehouses) {
    // Visible lookups once Kategori is chosen: Cabang, then Gudang.
    await pick(app, parameters.getByPlaceholder('Cari/Pilih...').filter({ visible: true }).nth(1), warehouse, exactly(warehouse));
  }
  await parameters.getByRole('button', { name: 'Tampilkan' }).click();
  const modify = app.locator('button[data-bind*="Modifikasi"]:visible');
  await modify.waitFor({ timeout: 60_000 });
  await app.locator('.window-overlay:visible').waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {});
  await modify.click();
  const dialog = app.locator('.window:visible').filter({ hasText: 'Kolom Digunakan' });
  await dialog.waitFor({ timeout: 60_000 });

  // Kolom Data: double-click each field in the tree to add it.
  const search = dialog.getByPlaceholder('Ketik dan [Enter]');
  for (const [query, folder, field] of SNAPSHOT_COLUMNS) {
    await search.fill(query);
    await search.press('Enter');
    await app.waitForTimeout(1500);
    let scope: Locator = dialog;
    if (folder) {
      scope = dialog.locator('li.jstree-closed, li.jstree-open').filter({ has: app.locator(':scope > a', { hasText: exactly(folder) }) }).first();
      if (await scope.evaluate((element) => element.classList.contains('jstree-closed'))) {
        await scope.locator(':scope > ins').click();
        await app.waitForTimeout(1500);
      }
    }
    await scope.locator('li.jstree-leaf > a').filter({ hasText: exactly(field) }).first().dblclick();
    await app.waitForTimeout(1000);
  }
  const used = await dialog.innerText();
  for (const [, , , label] of SNAPSHOT_COLUMNS) if (!used.includes(label)) throw new Error(`Kolom Data lacks ${label}`);

  // Analisa → Baris Analisa: each added field as a row, without its total.
  await dialog.locator('a.popup', { hasText: 'Analisa' }).click();
  await app.waitForTimeout(1000);
  const addRow = dialog.getByText('Baris Analisa', { exact: true }).locator('xpath=following::button[1]');
  for (const [, , , label] of SNAPSHOT_COLUMNS) {
    await addRow.click();
    const row = app.locator('.window:visible').filter({ hasText: 'Tampilkan total' });
    await row.waitFor({ timeout: 30_000 });
    await row.locator('select[name=name]').selectOption({ label });
    const total = row.locator('input[name=showTotal]');
    if (await total.isChecked()) await total.locator('xpath=..').click();
    await row.locator('button[name=btnSave]').click();
    await row.waitFor({ state: 'hidden', timeout: 10_000 });
  }
  await dialog.getByRole('button', { name: 'Simpan' }).last().click();
  await dialog.waitFor({ state: 'hidden', timeout: 60_000 });
  await app.locator('.window-overlay:visible').waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {});
  await failOnErrorDialog(app);

  await app.locator('button[data-bind*="Memorize"]:visible').click();
  const memorize = app.locator('.window:visible').filter({ has: app.locator('input[name=usedAllUser]') });
  await memorize.waitFor({ timeout: 30_000 });
  await memorize.locator('input[name=name]').fill(SEED_RECORDS.snapshotReport);
  await memorize.locator('textarea[name=description]').fill('Kuantitas Barang per Gudang dengan Kode Barang, Satuan dan kolom nomor seri untuk impor Snapshot');
  await memorize.locator('button[name=btnNext]').click();
  await waitForState(app, `report "${SEED_RECORDS.snapshotReport}"`, (state) => state.memorizedReports.includes(SEED_RECORDS.snapshotReport));
}

/** A new Data Usaha first asks for its basic setup (Menyiapkan Data Usaha); accept Accurate's defaults once. */
async function finishFirstRunSetup(app: Page) {
  const done = app.locator('button[name="btnDone"]:visible');
  if ((await done.count()) === 0) return;
  console.log('Accurate seed: finish the first-run setup of the docs Data Usaha');
  await done.first().click();
  await done.first().waitFor({ state: 'detached', timeout: 120_000 }).catch(() => done.first().waitFor({ state: 'hidden' }));
}

// ---------------------------------------------------------------------------
// Screen helpers.

export async function openModule(app: Page, module: string): Promise<Locator> {
  await app.evaluate((hash) => {
    location.hash = hash;
  }, `#${module}`);
  // Accurate reopens the last session's tabs; bring an already open one to the front.
  const tab = app.locator(`a[href="#module-${module}"]:visible`);
  if (await tab.count()) await tab.first().click();
  const container = app.locator(`#module-${module}`);
  await container.waitFor({ state: 'visible', timeout: 60_000 });
  await app.waitForTimeout(2500);
  return container;
}

/** The first visible element with this text. */
function shown(scope: Locator, text: string, exact = true): Locator {
  return scope.getByText(text, { exact }).filter({ visible: true }).first();
}

async function newForm(module: Locator) {
  await module.getByText('Data Baru', { exact: true }).first().click();
  await module.page().waitForTimeout(1000);
}

async function showList(module: Locator) {
  await module.locator('button[name=btnToggleList]').click();
  await module.page().waitForTimeout(1500);
  await module.locator('button[name=btnRefresh]:visible').click();
  await module.page().waitForTimeout(2500);
}

async function save(app: Page, module: Locator) {
  await module.locator('i#btnSave:visible').click();
  await app.waitForTimeout(3000);
  await failOnErrorDialog(app);
}

async function describeForm(module: Locator, description: string) {
  await module.locator('a[title="Info lainnya"]:visible').click();
  const text = module.locator('textarea[name=description]:visible');
  await text.fill(description);
  await text.press('Tab');
}

/** Ambil/Rincian → Impor: picks the workbook in the import dialog and checks Accurate's count of imported lines. */
async function importIntoForm(app: Page, file: XlsxFile, expected: string) {
  const dialog = app.locator('.window:visible').filter({ hasText: 'Pilih file Excel' });
  await dialog.waitFor({ timeout: 30_000 });
  const chooser = app.waitForEvent('filechooser', { timeout: 15_000 });
  await dialog.getByText('Pilih file Excel').click();
  await (await chooser).setFiles(file);
  const info = app.locator('.window:visible').filter({ hasText: 'berhasil terimpor' });
  await info.waitFor({ timeout: 60_000 });
  const text = (await info.innerText()).replace(/\s+/g, ' ');
  if (!text.includes(expected)) throw new Error(`import: ${text}`);
  await info.getByRole('button', { name: 'OK' }).click();
}

async function pick(app: Page, input: Locator, query: string, option: RegExp) {
  await input.click();
  await input.fill('');
  await input.pressSequentially(query, { delay: 30 });
  const hit = app.locator('ul.lookup-search-result:visible li').filter({ hasText: option }).first();
  await hit.waitFor({ timeout: 15_000 });
  await hit.click();
  await app.waitForTimeout(600);
}

/** Accurate reports a refused save in a "Terjadi Permasalahan" dialog. */
async function failOnErrorDialog(app: Page) {
  const dialog = app.locator('.window:visible').filter({ hasText: 'Terjadi Permasalahan' });
  if (await dialog.count()) {
    const text = (await dialog.first().innerText()).replace(/\s+/g, ' ').trim();
    await dialog.first().getByRole('button', { name: 'OK' }).click().catch(() => {});
    throw new Error(`Accurate: ${text}`);
  }
}

interface XlsxFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

function xlsx(name: string, bytes: Uint8Array): XlsxFile {
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(bytes) };
}

function exactly(text: string): RegExp {
  return new RegExp(`^\\s*${escapeRegExp(text)}\\s*$`);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function firstLine(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).split('\n')[0].trim();
}
