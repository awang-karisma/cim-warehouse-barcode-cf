// Accurate Online report workbooks built from the docs mock dataset, laid out
// cell for cell like Accurate's own Excel exports (see the samples in
// src/lib/__fixtures__/accurate/): the customized Kuantitas Barang per Gudang
// report (Snapshot) and Stok Nomor Seri/Produksi per Gudang (Tracking Reference).
import writeXlsxFile, { type Row } from 'write-excel-file/universal-single-thread';
import type { MockFixture } from './fixture.ts';

type Cell = string | number | null;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Per Tgl. 30 Nov 2026", the cutoff heading of every Accurate report. */
function cutoffHeading(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `Per Tgl. ${day} ${MONTHS[month - 1]} ${year}`;
}

function printedOn(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `Tercetak pada ${day} ${MONTHS_EN[month - 1]} ${year} - 17:00`;
}

function excelSerial(date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

function daysLeft(cutoff: string, date: string | null): number {
  return date ? Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${cutoff}T00:00:00Z`)) / 86_400_000) : 0;
}

function row(width: number, cells: Record<number, Cell>): Cell[] {
  return Array.from({ length: width }, (_, index) => cells[index] ?? null);
}

/** Text stays text (item codes must not turn into numbers); numbers stay numbers. */
async function workbook(rows: Cell[][], sheet: string): Promise<Uint8Array> {
  const data: Row[] = rows.map((cells) => cells.map((value) =>
    value === null ? null : typeof value === 'number' ? { value, type: Number } : { value, type: String }));
  const blob = await writeXlsxFile(data, { sheet }).toBlob();
  return new Uint8Array(await blob.arrayBuffer());
}

/** Kuantitas Barang per Gudang for every warehouse, with Kode Barang, Satuan and tracking columns added. */
export async function snapshotReport(fixture: MockFixture): Promise<Uint8Array> {
  const { warehouses, items } = fixture;
  const width = 8 + warehouses.length * 2 + 3;
  const total = 8 + warehouses.length * 2;
  const rows: Cell[][] = [
    row(width, { 2: fixture.company }),
    row(width, { 2: 'Kuantitas Barang per Gudang' }),
    row(width, { 2: cutoffHeading(fixture.cutoff) }),
    row(width, { 2: `Cabang : [Semua Cabang], Gudang : ${warehouses.join(', ')}` }),
    row(width, {
      0: 'Nama Barang', 3: 'Kode Barang', 4: 'Nama Satuan', 5: 'No. Seri', 6: 'Tipe Nomor Seri', 7: 'Pakai tanggal kadaluarsa',
      ...Object.fromEntries(warehouses.map((name, index) => [8 + index * 2, name])),
      [total]: 'Total Nama Gudang',
    }),
    row(width, {
      ...Object.fromEntries(warehouses.flatMap((_, index) => [[8 + index * 2, 'Kuantitas'], [9 + index * 2, 'Total Biaya']])),
      [total]: 'Kuantitas', [total + 2]: 'Total Biaya',
    }),
  ];
  const sums = Array<number>(warehouses.length * 2).fill(0);
  for (const item of items) {
    const values = warehouses.flatMap((name) => {
      const quantity = item.stock[name].quantity;
      return [quantity, quantity * item.unitCost];
    });
    values.forEach((value, index) => (sums[index] += value));
    rows.push(rowWithTotals(width, total, {
      0: item.name, 3: item.code, 4: item.unit,
      5: item.tracking === 'none' ? 'Tidak' : 'Ya',
      6: item.tracking === 'lot' ? 'Nomor Produksi' : item.tracking === 'serial' ? 'Nomor Unik' : null,
      7: item.expirationRequired ? 'Ya' : 'Tidak',
    }, values));
  }
  rows.push(rowWithTotals(width, total, { 0: 'Total Nama Barang' }, sums));
  return workbook(rows, 'Kuantitas Barang per Gudang');
}

function rowWithTotals(width: number, total: number, cells: Record<number, Cell>, values: number[]): Cell[] {
  const quantity = values.filter((_, index) => index % 2 === 0).reduce((a, b) => a + b, 0);
  const cost = values.filter((_, index) => index % 2 === 1).reduce((a, b) => a + b, 0);
  return row(width, { ...cells, ...Object.fromEntries(values.map((value, index) => [8 + index, value])), [total]: quantity, [total + 2]: cost });
}

/** Stok Nomor Seri/Produksi per Gudang for one warehouse, with Kode Barang shown, for every Lot and Serial Number item. */
export async function trackingReferenceReport(fixture: MockFixture, warehouse: string): Promise<Uint8Array> {
  const width = 16;
  const rows: Cell[][] = [
    row(width, { 1: fixture.company }),
    row(width, { 1: 'Stok Nomor Seri/Produksi per Gudang' }),
    row(width, { 1: cutoffHeading(fixture.cutoff) }),
    row(width, { 1: `Gudang : ${warehouse}` }),
  ];
  for (const item of fixture.items) {
    const balance = item.stock[warehouse];
    if (item.tracking === 'none' || !balance.numbers?.length) continue;
    rows.push(
      row(width, { 2: 'Kode Barang', 5: ':', 6: item.code }),
      row(width, { 2: 'Nama Barang', 5: ':', 6: item.name }),
      row(width, { 4: 'No Seri/Produksi', 8: 'Kuantitas', 10: 'Tgl Kadaluarsa', 13: 'Sisa Hari(Kadaluarsa)' }),
      row(width, { 3: warehouse }),
      ...balance.numbers.map((number) => row(width, {
        4: number.identifier,
        8: number.quantity,
        10: number.expirationDate ? excelSerial(number.expirationDate) : null,
        13: daysLeft(fixture.cutoff, number.expirationDate),
      })),
      row(width, { 8: balance.quantity }),
      row(width, {}),
    );
  }
  rows.push(
    row(width, { 1: 'ACCURATE Accounting System Report' }),
    row(width, {}),
    row(width, { 1: printedOn(fixture.cutoff) }),
    row(width, { 1: 'Halaman 1', 15: 'dari 1' }),
  );
  return workbook(rows, 'Stok Nomor Seri atau Produksi p');
}
