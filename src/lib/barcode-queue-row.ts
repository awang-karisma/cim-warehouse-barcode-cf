import { assertNoMappedFormula, cellKey, cellText, ExcelValidationError, mappedRows, type ExcelField, type ExcelMapping, type ExcelSheet } from './excel-import';
import { validateBarcodeQueueField } from './input-validation';
import { codePointLength } from './stock-quantity';
import type { BarcodeItem } from '~/types';

export type BarcodeQueueRow = Omit<BarcodeItem, 'id'>;

const keys = ['barcode', 'itemName', 'itemNo', 'quantity', 'selected', 'unit'];
export function isBarcodeQueueRow(value: unknown): value is BarcodeQueueRow {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = Object.fromEntries(Object.entries(value));
  if (Object.keys(record).sort().join('\0') !== keys.join('\0')) return false;
  if (typeof record.selected !== 'boolean' || typeof record.itemNo !== 'string' || typeof record.itemName !== 'string' || typeof record.barcode !== 'string' || typeof record.unit !== 'string' || typeof record.quantity !== 'number' || !Number.isSafeInteger(record.quantity) || record.quantity < 1) return false;
  if (validateBarcodeQueueField('itemNo', record.itemNo) || validateBarcodeQueueField('itemName', record.itemName) || validateBarcodeQueueField('barcode', record.barcode) || validateBarcodeQueueField('unit', record.unit)) return false;
  return new TextEncoder().encode(JSON.stringify(record)).byteLength <= 4096;
}

export function* barcodeExcelRows(sheet: ExcelSheet, headerRow: number, mapping: ExcelMapping): Generator<{ row: number; value: BarcodeQueueRow }> {
  let count = 0;
  for (const { row, cells } of mappedRows(sheet, headerRow, mapping, 'barcode')) {
    function value(field: ExcelField): string {
      const column = mapping[field];
      assertNoMappedFormula(sheet, row, column, field);
      return column === undefined ? '' : cellText(cells[column - 1]).trim();
    }
    function fail(field: ExcelField, reason: string): never {
      throw new ExcelValidationError(sheet.name, row, mapping[field] ?? 0, field, reason);
    }
    const code = value('item_code');
    if (!code) fail('item_code', 'Required');
    if (sheet.nonText.has(cellKey(row, mapping.item_code!))) fail('item_code', 'Must be stored as text');
    if (codePointLength(code) > 30) fail('item_code', 'Exceeds 30 characters');
    const name = value('item_name');
    if (!name) fail('item_name', 'Required');
    if (codePointLength(name) > 240) fail('item_name', 'Exceeds 240 characters');
    const rawQuantity = value('quantity');
    let quantity = 1;
    if (rawQuantity) {
      const column = mapping.quantity!;
      const raw = cells[column - 1];
      const numeric = typeof raw === 'object' && raw !== null && 'raw' in raw;
      const match = numeric ? /^(\d+)(?:\.0+)?$/.exec(rawQuantity) : /^(\d+)$/.exec(rawQuantity);
      if (!match) fail('quantity', 'Must be a positive whole number');
      const exact = BigInt(match[1]);
      if (exact < 1n || exact > BigInt(Number.MAX_SAFE_INTEGER)) fail('quantity', 'Must be a positive safe integer');
      quantity = Number(exact);
    }
    const unit = value('unit') || 'Pcs';
    if (codePointLength(unit) > 32) fail('unit', 'Exceeds 32 characters');
    count++;
    yield { row, value: { selected: true, itemNo: code, itemName: name, barcode: code, quantity, unit } };
  }
  if (!count) throw new Error('Worksheet has no items');
}
