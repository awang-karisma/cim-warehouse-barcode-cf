import { cellKey, cellText, type ExcelSheet } from './excel-import';
import { formatStockQuantity, parseStockQuantity, stockCodeKey } from './stock-quantity';
import { splitStockQuantity, type MappedStockRow } from './warehouse-xlsx-parse';

export interface NativeSnapshotRow extends MappedStockRow {
  trackingType: 'unknown' | 'none' | 'lot' | 'serial';
  expirationRequired: boolean | null;
}

const text = (value: unknown) => cellText(value as Parameters<typeof cellText>[0]).trim();
const months: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', mei: '05', may: '05', jun: '06', jul: '07', agu: '08', ags: '08', aug: '08', sep: '09', okt: '10', oct: '10', nov: '11', des: '12', dec: '12' };

/** The company name Accurate prints in the first row of a native report, if any. */
export function nativeCompanyName(sheet: ExcelSheet): string | null {
  return (sheet.rows[0] ?? []).map(text).find(Boolean) ?? null;
}

export function nativeCutoff(sheet: ExcelSheet): string {
  const heading = (sheet.rows[2] ?? []).map(text).find(Boolean) ?? '';
  const match = /^Per Tgl\.\s+(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/i.exec(heading);
  if (!match || !months[match[2].toLowerCase()]) throw new Error('Unrecognized Accurate report cutoff');
  const date = `${match[3]}-${months[match[2].toLowerCase()]}-${match[1].padStart(2, '0')}`;
  if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error('Invalid Accurate report cutoff');
  return date;
}

export function parseNativeSnapshot(sheet: ExcelSheet, warehouse: string, cutoff: string, combinedColumn?: number): { rows: NativeSnapshotRow[] } {
  const title = (sheet.rows[1] ?? []).map(text).find(Boolean);
  if (title !== 'Kuantitas Barang per Gudang') throw new Error('Not a supported Accurate warehouse quantity report');
  if (nativeCutoff(sheet) !== cutoff) throw new Error('Snapshot cutoff does not match the report');
  const headers = (sheet.rows[4] ?? []).map(text);
  const subheaders = (sheet.rows[5] ?? []).map(text);
  const unique = (name: string) => {
    const indexes = headers.flatMap((value, index) => value === name ? [index] : []);
    if (indexes.length !== 1) throw new Error(`Missing or ambiguous ${name}. Customize the Accurate report: add Kode Barang and Satuan → Nama as row-analysis fields (without totals).`);
    return indexes[0];
  };
  const nameColumn = unique('Nama Barang');
  const codeColumn = unique('Kode Barang');
  const unitColumn = combinedColumn === undefined ? unique('Nama Satuan') : -1;
  const choices: number[] = [];
  let heading = '';
  for (let index = 0; index < Math.max(headers.length, subheaders.length); index++) {
    if (headers[index]) heading = headers[index];
    if (combinedColumn === undefined ? headers[index] === warehouse.trim() && subheaders[index] === 'Kuantitas'
      : index + 1 === combinedColumn && heading === warehouse.trim() && !/^total\b/i.test(heading) && /^multi unit$/i.test(subheaders[index])) choices.push(index);
  }
  if (choices.length !== 1 || !warehouse.trim()) throw new Error('Select exactly one warehouse shown in the report');
  const quantityColumn = choices[0];
  const trackingColumn = headers.indexOf('No. Seri');
  const typeColumn = headers.indexOf('Tipe Nomor Seri');
  const expiryColumn = headers.indexOf('Pakai tanggal kadaluarsa');
  const rows: NativeSnapshotRow[] = [];
  const seen = new Set<string>();
  for (let index = 6; index < sheet.rows.length; index++) {
    const cells = sheet.rows[index];
    const name = text(cells[nameColumn]);
    if (name === 'Total Nama Barang') continue;
    const code = text(cells[codeColumn]);
    let unit = text(cells[unitColumn]);
    const qty = text(cells[quantityColumn]);
    if (![name, code, unit, qty].some(Boolean)) continue;
    if (!name || !code || (unitColumn >= 0 && !unit) || !qty) throw new Error(`Incomplete Snapshot item on row ${index + 1}`);
    for (const column of [nameColumn, codeColumn, unitColumn, quantityColumn]) if (sheet.formulas.has(cellKey(index + 1, column + 1))) throw new Error(`Formula in Snapshot row ${index + 1}`);
    if (sheet.nonText.has(cellKey(index + 1, codeColumn + 1))) throw new Error(`Item code must be stored as text on row ${index + 1}`);
    const key = stockCodeKey(code);
    if (seen.has(key)) throw new Error(`Duplicate Snapshot item code ${code}`);
    seen.add(key);
    let quantity: string;
    try {
      if (combinedColumn === undefined) quantity = formatStockQuantity(parseStockQuantity(qty));
      else ({ quantity, unit } = splitStockQuantity(qty));
    } catch (error) {
      throw new Error(`Invalid Snapshot quantity on row ${index + 1}: ${error instanceof Error ? error.message : 'Check quantity and unit'}`);
    }
    const tracking = text(cells[trackingColumn]).toLowerCase();
    const type = text(cells[typeColumn]).toLowerCase();
    const expiry = text(cells[expiryColumn]).toLowerCase();
    const trackingType = tracking === 'tidak' ? 'none' : tracking === 'ya' && type === 'nomor produksi' ? 'lot' : tracking === 'ya' && type === 'nomor unik' ? 'serial' : 'unknown';
    rows.push({ item_code: code, item_name: name, unit, expected_qty: quantity, trackingType, expirationRequired: expiry === 'ya' ? true : expiry === 'tidak' ? false : null });
  }
  if (!rows.length) throw new Error('Snapshot contains no items');
  return { rows };
}
