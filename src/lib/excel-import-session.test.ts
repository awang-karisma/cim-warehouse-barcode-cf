import { describe, expect, it } from 'vitest';
import writeXlsxFile from 'write-excel-file/universal-single-thread';
import { ExcelImportSession } from './excel-import-session';

async function workbook(): Promise<File> {
  const rows = [
    ['SKU', 'Item Name', 'Unit', 'Expected Quantity'].map((value) => ({ value, type: String })),
    [{ value: '000123', type: String }, { value: 'Widget', type: String }, { value: 'PCS', type: String }, { value: 9.125, type: Number }],
  ];
  const blob = await writeXlsxFile(rows, { sheet: 'Stock' }).toBlob();
  return new File([blob], 'stock.xlsx');
}

describe('workbook review session', () => {
  it('reviews then commits only the current validated mapping', async () => {
    const session = new ExcelImportSession();
    expect(await session.execute({ kind: 'open', file: await workbook(), destination: 'opname' })).toEqual({ sheets: ['Stock'] });
    expect(await session.execute({ kind: 'sheet', sheet: 'Stock' })).toEqual({ rowExtent: 2 });
    expect(await session.execute({ kind: 'headers', headerRow: 1 })).toMatchObject({ suggestions: { item_code: 1, item_name: 2, unit: 3, expected_qty: 4 } });
    const result = await session.execute({ kind: 'review', mapping: { item_code: 1, item_name: 2, unit: 3, expected_qty: 4 } });
    expect(result).toEqual({ rowCount: 1, preview: [{ row: 2, value: { item_code: '000123', item_name: 'Widget', unit: 'PCS', expected_qty: '9.125' } }], reviewId: 1 });
    const committed = await session.execute({ kind: 'commit-stock', reviewId: 1 });
    expect(committed).toMatchObject({ rowCount: 1 });
    await session.execute({ kind: 'headers', headerRow: 1 });
    await expect(session.execute({ kind: 'commit-stock', reviewId: 1 })).rejects.toThrow(/no longer current/);
  });
  it('rejects non-xlsx selection', async () => {
    const session = new ExcelImportSession();
    await expect(session.execute({ kind: 'open', file: new File(['x'], 'stock.csv'), destination: 'opname' })).rejects.toThrow(/\.xlsx/);
  });
});
