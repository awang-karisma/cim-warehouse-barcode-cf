// Seam B (second half): the Accurate import workbooks built from the docs mock
// dataset use the header rows of Accurate's own import templates (committed in
// accurate-import-templates.json) and carry exactly the fixture's items and stock.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cellText, readExcelSheet, workbookSheetNames } from '../../../src/lib/excel-import';
import { bookStockCounts, itemImportWorkbook, openingStockWorkbook, stockOpnameResultWorkbook } from './accurate-imports';
import { loadFixture } from './fixture';

const fixture = loadFixture();
const templates = JSON.parse(readFileSync(new URL('./accurate-import-templates.json', import.meta.url), 'utf8')) as Record<
  'items' | 'openingStock' | 'stockOpnameResult',
  { sheet: string; headers: string[] }
>;

/** The first sheet as header row plus one record per data row, keyed by header. */
async function read(bytes: Uint8Array) {
  const sheet = await readExcelSheet(bytes, (await workbookSheetNames(bytes))[0]);
  const [headers, ...rows] = sheet.rows.map((row) => row.map(cellText));
  const records = rows.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])));
  return { headers, records };
}

const split = (text: string) => (text ? text.split(';') : []);

function toIsoDate(text: string): string {
  const [day, month, year] = text.split('/');
  return `${year}-${month}-${day}`;
}

describe('docs mock dataset as Accurate import workbooks', () => {
  it('lays out Barang & Jasa exactly like the item import template', async () => {
    expect((await read(await itemImportWorkbook(fixture))).headers).toEqual(templates.items.headers);
  });

  it('lays out the opening stock exactly like the Penyesuaian Persediaan import template', async () => {
    expect((await read(await openingStockWorkbook(fixture))).headers).toEqual(templates.openingStock.headers);
  });

  it('lays out counted lines exactly like the Hasil Stok Opname import template', async () => {
    const counts = fixture.app.sessions[0].counts;
    expect((await read(await stockOpnameResultWorkbook(fixture, counts))).headers).toEqual(templates.stockOpnameResult.headers);
  });

  it('imports every fixture item as inventory with its unit and tracking settings', async () => {
    const { records } = await read(await itemImportWorkbook(fixture));
    expect(records.map((record) => ({
      code: record['Kode Barang'],
      name: record['Nama Barang'],
      type: record['Jenis Barang'],
      unit: record['Satuan'],
      serial: record['Menggunakan No. Seri'],
      serialType: record['Tipe Nomor Seri'],
      expiration: record['Pakai tanggal kadaluarsa'],
    }))).toEqual(fixture.items.map((item) => ({
      code: item.code,
      name: item.name,
      type: 'INV',
      unit: item.unit,
      serial: item.tracking === 'none' ? 'TIDAK' : 'YA',
      serialType: { none: '', lot: 'batch_number', serial: 'serial_number' }[item.tracking],
      expiration: item.expirationRequired ? 'YA' : 'TIDAK',
    })));
  });

  it('adds every warehouse balance with its Lot and Serial Numbers and Expiration Dates', async () => {
    const { records } = await read(await openingStockWorkbook(fixture));
    const stock = records.map((record) => {
      const identifiers = split(record['Nomor Unik/Produksi']);
      const quantities = split(record['Kuantitas Nomor Produksi']);
      const dates = split(record['Tanggal Kadaluarsa']);
      return {
        code: record['Kode'],
        warehouse: record['Gudang'],
        type: record['Tipe Penyesuaian'],
        quantity: Number(record['Kuantitas']),
        unitCost: Number(record['Biaya Satuan']),
        numbers: identifiers.map((identifier, index) => ({
          identifier,
          quantity: quantities.length ? Number(quantities[index]) : 1,
          expirationDate: dates.length ? toIsoDate(dates[index]) : null,
        })),
      };
    });
    expect(stock).toEqual(fixture.items.flatMap((item) => fixture.warehouses
      .filter((warehouse) => item.stock[warehouse].quantity > 0)
      .map((warehouse) => ({
        code: item.code,
        warehouse,
        type: 'Penambahan',
        quantity: item.stock[warehouse].quantity,
        unitCost: item.unitCost,
        numbers: item.stock[warehouse].numbers ?? [],
      }))));
  });

  it.each(fixture.app.sessions.map((session) => [session.warehouse, session.counts] as const))(
    'carries the counted lines of %s with their Lot and Serial Numbers',
    async (_warehouse, counts) => {
      const { records } = await read(await stockOpnameResultWorkbook(fixture, counts));
      const tracked = new Map(fixture.items.map((item) => [item.code, item.tracking]));
      expect(records.map((record) => {
        const identifiers = split(record['Nomor Unik/Produksi']);
        const quantities = split(record['Kuantitas Nomor Produksi']);
        return {
          code: record['Kode'],
          quantity: Number(record['Kuantitas']),
          identifiers,
          quantities: quantities.length ? quantities.map(Number) : identifiers.map(() => 1),
        };
      })).toEqual(counts.map((count) => {
        const numbers = tracked.get(count.code) === 'none' ? [] : (count.numbers ?? []);
        return {
          code: count.code,
          quantity: count.quantity,
          identifiers: numbers.map((number) => number.identifier),
          quantities: numbers.map((number) => number.quantity),
        };
      }));
    },
  );

  it('counts the book stock of a warehouse with no differences', () => {
    const warehouse = fixture.warehouses[0];
    expect(bookStockCounts(fixture, warehouse).reduce((sum, count) => sum + count.quantity, 0)).toBe(
      fixture.items.reduce((sum, item) => sum + item.stock[warehouse].quantity, 0),
    );
  });
});
