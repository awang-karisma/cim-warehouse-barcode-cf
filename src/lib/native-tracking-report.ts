import { cellKey, cellText, type ExcelSheet } from './excel-import';
import { nativeCutoff } from './native-stock-report';
import { formatStockQuantity, parseStockQuantity } from './stock-quantity';

export interface NativeTrackingEntry {
  identifier: string;
  quantity: string;
  expirationDate: string | null;
  row: number;
}
export interface NativeTrackingReport {
  itemCode: string | null;
  itemName: string;
  groupRow: number;
  warehouse?: string;
  cutoff?: string;
  entries: NativeTrackingEntry[];
}

/** Parse only repeated copies of the observed item-header / warehouse-detail layout. */
export function parseNativeTracking(sheet: ExcelSheet, warehouse: string, cutoff: string): NativeTrackingReport[] {
  if (!(sheet.rows[1] ?? []).some((value) => cellText(value).trim() === 'Stok Nomor Seri/Produksi per Gudang')) throw new Error('Not a supported Accurate stock-by-number report');
  if (nativeCutoff(sheet) !== cutoff) throw new Error('Tracking Reference cutoff does not match the Snapshot');
  const reports: NativeTrackingReport[] = [];
  let i = 4;
  while (i < sheet.rows.length) {
    const label = cellText(sheet.rows[i]?.[2]).trim();
    if (label !== 'Kode Barang' && label !== 'Nama Barang') {
      if (!reports.length) throw new Error(`Unrecognized item heading on row ${i + 1}`);
      const row = sheet.rows[i] ?? [];
      if (cellText(row[3]).trim() || cellText(row[4]).trim() || cellText(row[8]).trim()) throw new Error(`Unexpected Tracking Reference data on row ${i + 1}`);
      i++;
      continue;
    }
    const groupRow = i + 1;
    let itemCode: string | null = null;
    let itemName = '';
    if (sheet.formulas.has(cellKey(i + 1, 3)) || sheet.formulas.has(cellKey(i + 1, 7))) throw new Error(`Formula in item identity on row ${i + 1}`);
    if (label === 'Kode Barang') {
      if (sheet.nonText.has(cellKey(i + 1, 7))) throw new Error('Tracking Reference item code must be stored as text');
      itemCode = cellText(sheet.rows[i]?.[6]).trim() || null;
      i++;
      if (sheet.formulas.has(cellKey(i + 1, 3)) || sheet.formulas.has(cellKey(i + 1, 7))) throw new Error(`Formula in item identity on row ${i + 1}`);
      if (cellText(sheet.rows[i]?.[2]).trim() !== 'Nama Barang') throw new Error(`Missing item name on row ${i + 1}`);
      itemName = cellText(sheet.rows[i]?.[6]).trim();
      i++;
    } else {
      itemName = cellText(sheet.rows[i]?.[6]).trim();
      i++;
      if (!cellText(sheet.rows[i]?.[2]).trim() && cellText(sheet.rows[i + 1]?.[4]).trim() === 'No Seri/Produksi') i++;
    }
    if (!itemName || cellText(sheet.rows[i]?.[4]).trim() !== 'No Seri/Produksi' || cellText(sheet.rows[i]?.[8]).trim() !== 'Kuantitas') throw new Error(`Unrecognized Tracking Reference columns near row ${i + 1}`);
    i++;
    const entries: NativeTrackingEntry[] = [];
    let group = '';
    let found = false;
    while (i < sheet.rows.length) {
      const row = sheet.rows[i] ?? [];
      const nextLabel = cellText(row[2]).trim();
      if (nextLabel === 'Kode Barang' || nextLabel === 'Nama Barang') break;
      const sectionText = cellText(row[1]).trim();
      if (sectionText && !/^(ACCURATE Accounting System Report|Tercetak pada |Halaman \d+)/i.test(sectionText)) throw new Error(`Unrecognized report section on row ${i + 1}`);
      if (cellText(row[6]).trim()) throw new Error(`Unrecognized item identity on row ${i + 1}`);
      if (nextLabel) throw new Error(`Unrecognized item heading on row ${i + 1}`);
      const groupCell = cellText(row[3]).trim();
      const identifier = cellText(row[4]).trim();
      if (groupCell) { group = groupCell; if (group === warehouse.trim()) found = true; }
      if (identifier && !group) throw new Error(`Tracking detail without warehouse on row ${i + 1}`);
      if (identifier && group === warehouse.trim()) {
        if (sheet.nonText.has(cellKey(i + 1, 5))) throw new Error(`Tracking identifier must be stored as text on row ${i + 1}`);
        for (const col of [5, 9, 11]) if (sheet.formulas.has(cellKey(i + 1, col))) throw new Error(`Formula in Tracking Reference row ${i + 1}`);
        let quantity: string;
        try { quantity = formatStockQuantity(parseStockQuantity(cellText(row[8]).trim())); } catch { throw new Error(`Invalid Tracking Reference quantity on row ${i + 1}`); }
        const dateCell = row[10];
        let expirationDate: string | null = null;
        if (dateCell instanceof Date) expirationDate = dateCell.toISOString().slice(0, 10);
        else if (cellText(dateCell).trim()) {
          const serial = Number(cellText(dateCell));
          if (!Number.isSafeInteger(serial) || serial < 1 || serial > 2958465) throw new Error(`Invalid expiration date on row ${i + 1}`);
          expirationDate = new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toISOString().slice(0, 10);
        }
        entries.push({ identifier, quantity, expirationDate, row: i + 1 });
      }
      i++;
    }
    if (!found) throw new Error(`Selected warehouse is not present in the Tracking Reference item group on row ${groupRow}`);
    reports.push({ itemCode, itemName, groupRow, entries, warehouse: warehouse.trim(), cutoff: nativeCutoff(sheet) });
  }
  return reports;
}
