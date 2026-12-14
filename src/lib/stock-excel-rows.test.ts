import { describe, expect, it } from 'vitest';
import writeXlsxFile from 'write-excel-file/universal-single-thread';
import { readExcelSheet, workbookSheetNames } from './excel-import';
import { serializeStockRows } from './warehouse-xlsx-parse';
import type { ExcelSheet } from './excel-import';

const mapping = { unit: 1, expected_qty: 2, item_code: 3, item_name: 4 };
function sheet(rows: ExcelSheet['rows'], formulas: string[] = [], nonText: string[] = []): ExcelSheet {
  return { name: 'Second', rows, rowExtent: rows.length, formulas: new Set(formulas), nonText: new Set(nonText) };
}
const header = ['My Unit', 'My Stock', 'SKU', 'Description'];

describe('mapped stock rows', () => {
  it('uses physical coordinates and emits canonical trimmed values', async () => {
    const result = serializeStockRows(sheet([['Title'], [], header, [], [' PCS ', { raw: '9.125000' }, ' 000123 ', ' Test SKU ']]), 3, mapping);
    expect(result.rowCount).toBe(1);
    expect(await result.rows.text()).toBe('{"item_code":"000123","item_name":"Test SKU","unit":"PCS","expected_qty":"9.125"}\n');
  });
  it('reports duplicate and mapped formula locations', () => {
    const rows = [header, ['PCS', { raw: '1' }, ' sku-1 ', 'A'], ['PCS', { raw: '2' }, 'SKU-1', 'B']];
    expect(() => serializeStockRows(sheet(rows), 1, mapping)).toThrow(/row 3 column C.*first appears on row 2/);
    expect(() => serializeStockRows(sheet(rows, ['2:2']), 1, mapping)).toThrow(/row 2 column B.*Paste Values/);
    expect(() => serializeStockRows(sheet(rows, [], ['2:3']), 1, mapping)).toThrow(/row 2 column C.*text/);
  });
  it('reads reordered columns on the second worksheet without shifting blank rows', async () => {
    const first = [[{ value: 'Unrelated', type: String }]];
    const second = [
      [{ value: 'Warehouse', type: String }], [],
      header.map((value) => ({ value, type: String })), [],
      [{ value: 'PCS', type: String }, { value: 9.125, type: Number }, { value: '000123', type: String }, { value: 'Test SKU', type: String }],
    ];
    const file = await writeXlsxFile([{ sheet: 'First', data: first }, { sheet: 'Second', data: second }]).toBlob();
    expect(await workbookSheetNames(file)).toEqual(['First', 'Second']);
    const parsed = serializeStockRows(await readExcelSheet(file, 'Second'), 3, mapping);
    expect(await parsed.rows.text()).toBe('{"item_code":"000123","item_name":"Test SKU","unit":"PCS","expected_qty":"9.125"}\n');
  });
  it('rejects the 20,001st nonblank item at its physical row', () => {
    const rows: ExcelSheet['rows'] = [header];
    for (let i = 1; i <= 20_001; i++) rows.push(['PCS', { raw: '1' }, `SKU-${i}`, 'Name']);
    expect(() => serializeStockRows(sheet(rows), 1, mapping)).toThrow(/row 20002 column C.*20,000/);
  });
});
