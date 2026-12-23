import { readFile } from 'node:fs/promises';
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
  it('reviews and commits a native Snapshot while warning about an unusable optional reference', async () => {
    const snapshot = await readFile(new URL('./__fixtures__/accurate/warehouse-quantity-customized.xlsx', import.meta.url));
    const reference = await readFile(new URL('./__fixtures__/accurate/stock-by-number-two-warehouses.xlsx', import.meta.url));
    const session = new ExcelImportSession();
    const opened = await session.execute({ kind: 'open', file: new File([snapshot], 'stock.xlsx'), destination: 'opname' }) as { sheets: string[] };
    await session.execute({ kind: 'sheet', sheet: opened.sheets[0] });
    const review = await session.execute({ kind: 'native-review', warehouse: 'OMP-OPNAME-TEST-20261222', cutoff: '2026-12-23', reference: new File([reference], 'tracking.xlsx') }) as { rowCount: number; reviewId: number; comparisons: { issues: string[] }[] };
    expect(review.rowCount).toBe(1);
    expect(review.comparisons.some((entry) => entry.issues.some((issue) => /item code/i.test(issue)))).toBe(true);
    const committed = await session.execute({ kind: 'commit-stock', reviewId: review.reviewId }) as { rows: Blob };
    expect(await committed.rows.text()).toContain('100001');
    const mapped = await session.execute({ kind: 'native-review', warehouse: 'OMP-OPNAME-TEST-20261222', cutoff: '2026-12-23', reference: new File([reference], 'tracking.xlsx'), referenceItemCodes: { 5: '100001' } }) as { reviewId: number; comparisons: { itemCode: string | null }[] };
    expect(mapped.comparisons[0].itemCode).toBe('100001');
    const bad = await session.execute({ kind: 'native-review', warehouse: 'OMP-OPNAME-TEST-20261222', cutoff: '2026-12-23', reference: new File([reference], 'tracking.xlsx'), referenceItemCodes: { 5: 'NO-SUCH-ITEM' } }) as { warning: string; reviewId: number };
    expect(bad.warning).toMatch(/not in the Snapshot/);
    const usable = await session.execute({ kind: 'commit-stock', reviewId: bad.reviewId }) as { rows: Blob };
    expect(await usable.rows.text()).not.toContain('reference_entry');
    const malformed = await session.execute({ kind: 'native-review', warehouse: 'OMP-OPNAME-TEST-20261222', cutoff: '2026-12-23', reference: await workbook() }) as { warning: string; reviewId: number };
    expect(malformed.warning).toMatch(/not a supported/i);
    const snapshotOnly = await session.execute({ kind: 'commit-stock', reviewId: malformed.reviewId }) as { rows: Blob };
    expect(await snapshotOnly.rows.text()).toContain('100001');
  });
  it('rejects non-xlsx selection', async () => {
    const session = new ExcelImportSession();
    await expect(session.execute({ kind: 'open', file: new File(['x'], 'stock.csv'), destination: 'opname' })).rejects.toThrow(/\.xlsx/);
  });
});
