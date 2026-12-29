import { describe, expect, it } from 'vitest';
import { barcodeExcelRows, isBarcodeQueueRow } from './barcode-queue-row';
import type { ExcelSheet } from './excel-import';

const mapping = { item_code: 1, item_name: 2, quantity: 3, unit: 4 };
function sheet(rows: ExcelSheet['rows'], formulas: string[] = [], nonText: string[] = []): ExcelSheet {
  return { name: 'Items', rows, rowExtent: rows.length, formulas: new Set(formulas), nonText: new Set(nonText) };
}
const header = ['SKU', 'Item Name', 'Qty', 'Unit'];

describe('barcode Excel rows', () => {
  it('preserves duplicate text codes and applies optional defaults', () => {
    const input = sheet([header, ['00123', ' Alpha ', { raw: '2.0' }, 'Box'], ['00123', 'Beta', null, null]]);
    expect([...barcodeExcelRows(input, 1, mapping)]).toEqual([
      { row: 2, value: { selected: true, itemNo: '00123', itemName: 'Alpha', barcode: '00123', quantity: 2, unit: 'Box' } },
      { row: 3, value: { selected: true, itemNo: '00123', itemName: 'Beta', barcode: '00123', quantity: 1, unit: 'Pcs' } },
    ]);
  });
  it('rejects numeric codes, fractional quantities and mapped formulas at their coordinates', () => {
    expect(() => [...barcodeExcelRows(sheet([header, [{ raw: '123' }, 'Name']], [], ['2:1']), 1, mapping)]).toThrow(/row 2 column A.*text/);
    expect(() => [...barcodeExcelRows(sheet([header, ['00123', 'Name', { raw: '1.5' }]]), 1, mapping)]).toThrow(/row 2 column C/);
    expect(() => [...barcodeExcelRows(sheet([header, ['00123', 'Name']], ['2:4']), 1, mapping)]).toThrow(/row 2 column D.*Paste Values/);
  });
  it('checks the exact durable wire shape', () => {
    expect(isBarcodeQueueRow({ selected: false, itemNo: 'SKU-1', itemName: 'Item', barcode: 'SKU-1', quantity: 1, unit: 'Pcs' })).toBe(true);
    expect(isBarcodeQueueRow({ selected: true, itemNo: '', itemName: '', barcode: '', quantity: 1, unit: '', price: 0 })).toBe(false);
  });
});
