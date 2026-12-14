import {
  codePointLength,
  formatStockQuantity,
  parseStockQuantity,
  stockCodeKey,
} from './stock-quantity';
import { assertNoMappedFormula, cellKey, cellText, ExcelValidationError, mappedRows, type ExcelField, type ExcelMapping, type ExcelSheet } from './excel-import';

export const MAX_WAREHOUSE_ROWS = 20_000;

export interface ParsedWorkbookResult {
  rows: Blob;
  rowCount: number;
}


export interface MappedStockRow {
  item_code: string;
  item_name: string;
  unit: string;
  expected_qty: string;
}

export function* stockExcelRows(sheet: ExcelSheet, headerRow: number, mapping: ExcelMapping): Generator<{ row: number; value: MappedStockRow }> {
  const seen = new Map<string, number>();
  let count = 0;
  for (const { row, cells } of mappedRows(sheet, headerRow, mapping, 'opname')) {
    if (count >= MAX_WAREHOUSE_ROWS) {
      throw new ExcelValidationError(sheet.name, row, mapping.item_code ?? 0, 'item_code', 'Exceeds 20,000 item rows');
    }
    function fail(field: ExcelField, reason: string, firstRow?: number): never {
      throw new ExcelValidationError(sheet.name, row, mapping[field] ?? 0, field, reason, firstRow);
    }
    function read(field: ExcelField, maxLength?: number): string {
      const column = mapping[field];
      assertNoMappedFormula(sheet, row, column, field);
      const text = column === undefined ? '' : cellText(cells[column - 1]).trim();
      if (!text) fail(field, 'Required');
      if (maxLength !== undefined && codePointLength(text) > maxLength) fail(field, `Exceeds ${maxLength} characters`);
      return text;
    }
    const code = read('item_code', 30);
    if (sheet.nonText.has(cellKey(row, mapping.item_code!))) fail('item_code', 'Must be stored as text');
    const key = stockCodeKey(code);
    const firstRow = seen.get(key);
    if (firstRow !== undefined) fail('item_code', `Duplicate code (first appears on row ${firstRow})`, firstRow);
    seen.set(key, row);
    const name = read('item_name', 240);
    const unit = read('unit', 7);
    const rawQuantity = read('expected_qty');
    let expected: string;
    try { expected = formatStockQuantity(parseStockQuantity(rawQuantity)); }
    catch (error) { fail('expected_qty', error instanceof Error ? error.message : 'Invalid quantity'); }
    count++;
    yield { row, value: { item_code: code, item_name: name, unit, expected_qty: expected! } };
  }
  if (!count) throw new Error('Worksheet has no items');
}

export function serializeStockRows(sheet: ExcelSheet, headerRow: number, mapping: ExcelMapping): ParsedWorkbookResult {
  const lines: string[] = [];
  let rowCount = 0;
  for (const { value } of stockExcelRows(sheet, headerRow, mapping)) {
    lines.push(`${JSON.stringify(value)}\n`);
    rowCount++;
  }
  return { rows: new Blob(lines, { type: 'application/x-ndjson' }), rowCount };
}
