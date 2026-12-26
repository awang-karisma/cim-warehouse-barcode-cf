// Accurate Online import workbooks built from the docs mock dataset, in the
// layout of Accurate's own import templates (header rows committed in
// accurate-import-templates.json, downloaded from the import screens):
// - Barang & Jasa → Impor dari Excel (`item-import-id.xlsx`): the items;
// - Penyesuaian Persediaan → Rincian → Impor Barang (`item-adjustment-id.xlsx`):
//   the opening stock per warehouse, with Lot and Serial Numbers and Expiration Dates;
// - Hasil Stok Opname → Ambil → Impor dari Excel (`stock-opname-result-list-id.xlsx`):
//   the counted lines of one Stock Opname.
import { readFileSync } from 'node:fs';
import writeXlsxFile, { type Row } from 'write-excel-file/universal-single-thread';
import type { MockCount, MockFixture, MockItem, StockBalance } from './fixture.ts';

type Cell = string | number | null;
type TemplateName = 'items' | 'openingStock' | 'stockOpnameResult';

interface Template {
  /** Path of the template on Accurate's server, for reference. */
  template: string;
  sheet: string;
  headers: string[];
}

export const IMPORT_TEMPLATES = JSON.parse(
  readFileSync(new URL('./accurate-import-templates.json', import.meta.url), 'utf8'),
) as Record<TemplateName, Template>;

/** Category given to every item; the fixture has none and Accurate requires one. */
export const ITEM_CATEGORY = 'Umum';

/** Lays records out under the template's header row; text stays text, so codes like "180258" are not numbers. */
async function workbook(name: TemplateName, records: Record<string, Cell>[]): Promise<Uint8Array> {
  const { headers, sheet } = IMPORT_TEMPLATES[name];
  for (const record of records) {
    const unknown = Object.keys(record).filter((key) => !headers.includes(key));
    if (unknown.length) throw new Error(`not a column of Accurate's ${name} import template: ${unknown.join(', ')}`);
  }
  const cell = (value: Cell | undefined) =>
    value == null || value === '' ? null : typeof value === 'number' ? { value, type: Number } : { value, type: String };
  const rows: Row[] = [headers.map((header) => cell(header)), ...records.map((record) => headers.map((header) => cell(record[header])))];
  const blob = await writeXlsxFile(rows, { sheet }).toBlob();
  return new Uint8Array(await blob.arrayBuffer());
}

const yesNo = (value: boolean) => (value ? 'YA' : 'TIDAK');

/** dd/mm/yyyy, the date format of Accurate's imports. */
function accurateDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

/** Barang & Jasa import: every fixture item as inventory, with its unit, cost and tracking settings. */
export function itemImportWorkbook(fixture: MockFixture): Promise<Uint8Array> {
  return workbook('items', fixture.items.map((item) => ({
    'Kategori Barang': ITEM_CATEGORY,
    'Kode Barang': item.code,
    'Nama Barang': item.name,
    'Jenis Barang': 'INV',
    'Satuan': item.unit,
    'Satuan Beli': item.unit,
    'Harga Beli': item.unitCost,
    'Menggunakan No. Seri': yesNo(item.tracking !== 'none'),
    'Tipe Nomor Seri': item.tracking === 'lot' ? 'batch_number' : item.tracking === 'serial' ? 'serial_number' : null,
    'Pakai tanggal kadaluarsa': yesNo(item.expirationRequired),
  })));
}

function numberColumns(item: MockItem, balance: StockBalance): Record<string, Cell> {
  const numbers = balance.numbers ?? [];
  if (item.tracking === 'none' || numbers.length === 0) return {};
  return {
    'No. Seri/Produksi Aktif': 'YA',
    'Merupakan No. Produksi': item.tracking === 'lot' ? 'YA' : null,
    'Nomor Unik/Produksi': numbers.map((number) => number.identifier).join(';'),
    // A Serial Number is always one unit; Accurate takes quantities for Lots only.
    'Kuantitas Nomor Produksi': item.tracking === 'lot' ? numbers.map((number) => number.quantity).join(';') : null,
    'Tanggal Kadaluarsa': item.expirationRequired
      ? numbers.map((number) => (number.expirationDate ? accurateDate(number.expirationDate) : '')).join(';')
      : null,
  };
}

/** Penyesuaian Persediaan lines adding every warehouse balance of every item (the opening stock). */
export function openingStockWorkbook(fixture: MockFixture): Promise<Uint8Array> {
  return workbook('openingStock', fixture.items.flatMap((item) => fixture.warehouses
    .filter((warehouse) => item.stock[warehouse].quantity > 0)
    .map((warehouse) => ({
      'Nama Barang': item.name,
      'Kode': item.code,
      'Unit': item.unit,
      'Kuantitas': item.stock[warehouse].quantity,
      'Biaya Satuan': item.unitCost,
      'Gudang': warehouse,
      'Tipe Penyesuaian': 'Penambahan',
      ...numberColumns(item, item.stock[warehouse]),
    }))));
}

/** Every item's book stock in one warehouse, as counted lines: a count with no differences. */
export function bookStockCounts(fixture: MockFixture, warehouse: string): MockCount[] {
  return fixture.items
    .filter((item) => item.stock[warehouse].quantity > 0)
    .map((item) => ({ code: item.code, quantity: item.stock[warehouse].quantity, numbers: item.stock[warehouse].numbers }));
}

/** Hasil Stok Opname lines for the given counts (Accurate's Hasil import has no Expiration Date column). */
export function stockOpnameResultWorkbook(fixture: MockFixture, counts: readonly MockCount[]): Promise<Uint8Array> {
  const items = new Map(fixture.items.map((item) => [item.code, item]));
  return workbook('stockOpnameResult', counts.map((count) => {
    const item = items.get(count.code);
    if (!item) throw new Error(`count for unknown item ${count.code}`);
    const numbers = numberColumns(item, { quantity: count.quantity, numbers: count.numbers });
    delete numbers['Tanggal Kadaluarsa'];
    return { 'Nama Barang': item.name, 'Kode': item.code, 'Unit': item.unit, 'Kuantitas': count.quantity, ...numbers };
  }));
}
