import { cellKey, cellText, type ExcelSheet } from './excel-import';
import { stockCodeKey } from './stock-quantity';

export interface PreviousResults {
  suggestions: Record<string, { identifier: string; expiration_date: string | null }[]>;
  brands: Record<string, string>;
}

export type PreviousMapping = { code: number; identifiers: number; dates?: number };
const heading = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const uncounted = (text: string) => text.trim().replace(/\s+\(\d+(?:\.\d+)?\)$/, '');

export function previousHeaders(sheet: ExcelSheet, row: number) {
  const headers = (sheet.rows[row - 1] ?? []).map(value => heading(cellText(value)));
  const code = headers.findIndex((name, i) => name === 'kode' || (name === 'kode barang' && headers[i + 1] !== 'nama merek barang')) + 1;
  const identifiers = headers.findIndex(name => ['no. lot', 'nomor unik/produksi', 'nomor seri', 'serial number'].includes(name)) + 1;
  const dates = headers.findIndex(name => ['expired date', 'tanggal kedaluwarsa', 'expiration date'].includes(name)) + 1;
  return { code, identifiers, dates: dates || undefined };
}

function readBrands(sheet: ExcelSheet, brands: Record<string, string>) {
  const first = sheet.rows.findIndex(row => heading(cellText(row[0])) === 'kode barang' && heading(cellText(row[1])) === 'nama merek barang');
  if (first < 0) return;
  for (let i = first + 1; i < sheet.rows.length; i++) {
    const row = sheet.rows[i];
    const code = stockCodeKey(cellText(row[0]));
    const brand = cellText(row[1]).trim();
    if (!code || !brand || brand === '#N/A' || sheet.formulas.has(cellKey(i + 1, 1)) || sheet.formulas.has(cellKey(i + 1, 2))) continue;
    if (Object.hasOwn(brands, code) && brands[code] !== brand) brands[code] = '';
    else brands[code] = brand;
  }
}

export function parsePreviousResults(sheet: ExcelSheet, headerRow: number, mapping: PreviousMapping, codes: string[], lookup?: ExcelSheet) {
  const columns = [mapping.code, mapping.identifiers, ...(mapping.dates ? [mapping.dates] : [])];
  if (!Number.isSafeInteger(headerRow) || headerRow < 1 || headerRow >= sheet.rowExtent || columns.some(column => !Number.isSafeInteger(column) || column < 1) || new Set(columns).size !== columns.length) {
    throw new Error('Choose a header row and distinct item code, identifier and optional date columns');
  }
  const data: PreviousResults = { suggestions: Object.create(null), brands: Object.create(null) };
  readBrands(lookup ?? sheet, data.brands);
  const allowed = new Set(codes.map(stockCodeKey));
  const seen = new Set<string>();
  const preview: { row: number; code: string; issue?: string }[] = [];
  for (let row = headerRow + 1; row <= sheet.rowExtent; row++) {
    const cells = sheet.rows[row - 1] ?? [];
    const code = stockCodeKey(cellText(cells[mapping.code - 1]));
    const raw = cellText(cells[mapping.identifiers - 1]).trim();
    const dateText = mapping.dates ? cellText(cells[mapping.dates - 1]).trim() : '';
    if (!code && !raw && !dateText) continue;
    const entry: (typeof preview)[number] = { row, code };
    preview.push(entry);
    if (data.brands[code] === '') entry.issue = 'Conflicting brands; leaving brand blank';
    if (!allowed.has(code)) { entry.issue = 'Unmatched item code'; continue; }
    if (seen.has(code)) { delete data.suggestions[code]; entry.issue = 'Duplicate item code'; continue; }
    seen.add(code);
    if (columns.some(column => sheet.formulas.has(cellKey(row, column)))) { entry.issue = 'Use values instead of formulas'; continue; }
    if (!raw) { entry.issue = 'No identifiers'; continue; }
    const ids = raw.split(';').map(uncounted);
    const dates = dateText ? dateText.split(';').map(uncounted) : [];
    if (dates.length && dates.length !== ids.length) { entry.issue = 'Match dates to identifiers by position'; continue; }
    const entries: PreviousResults['suggestions'][string] = [];
    const keys = new Set<string>();
    let invalid = false;
    for (let i = 0; i < ids.length; i++) {
      const identifier = ids[i];
      if (!identifier || identifier === '-') continue;
      const key = stockCodeKey(identifier);
      const date = dates[i] || '-';
      if (keys.has(key) || identifier.length > 240 || /[\r\n]/.test(identifier) || (date !== '-' && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date))) {
        entry.issue = 'Invalid or duplicate identifier or expiration date';
        invalid = true;
        break;
      }
      keys.add(key);
      entries.push({ identifier, expiration_date: date === '-' ? null : date });
    }
    if (!invalid && entries.length) data.suggestions[code] = entries;
    else entry.issue ??= 'No usable identifiers';
  }
  return { data, preview };
}
