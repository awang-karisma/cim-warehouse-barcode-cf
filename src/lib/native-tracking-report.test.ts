import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { readExcelSheet, workbookSheetNames } from './excel-import';
import { parseNativeTracking } from './native-tracking-report';

async function sheet(name: string) {
  const data = new Uint8Array(await readFile(new URL(`./__fixtures__/accurate/${name}.xlsx`, import.meta.url)));
  return readExcelSheet(data, (await workbookSheetNames(data))[0]);
}

describe('native Tracking Reference', () => {
  it('reads identifier balances once and preserves literal identifiers and dates', async () => {
    const [result] = parseNativeTracking(await sheet('stock-by-number'), 'OMP-OPNAME-TEST-20261222', '2026-12-23');
    expect(result.itemCode).toBe('100001');
    expect(result).toMatchObject({ warehouse: 'OMP-OPNAME-TEST-20261222', cutoff: '2026-12-23' });
    expect(result.entries).toEqual([
      { identifier: '-', quantity: '4', expirationDate: null, row: 9 },
      { identifier: 'OMP-LOT-A', quantity: '6', expirationDate: '2027-06-30', row: 10 },
    ]);
  });
  it('does not infer identity from an item name', async () => {
    const [result] = parseNativeTracking(await sheet('stock-by-number-two-warehouses'), 'OMP-OPNAME-TEST-20261222-B', '2026-12-23');
    expect(result.itemCode).toBeNull();
    expect(result).toMatchObject({ warehouse: 'OMP-OPNAME-TEST-20261222-B', cutoff: '2026-12-23' });
    expect(result.entries.map((entry) => entry.identifier)).toEqual(['OMP-SN-003']);
  });
  it('keeps repeated item groups distinct and rejects malformed group boundaries', async () => {
    const report = await sheet('stock-by-number');
    const copy = report.rows.slice(4, 11).map((row) => [...row]);
    copy[0][6] = '100002';
    copy[1][6] = 'Other item';
    copy[5][4] = 'OTHER-LOT';
    report.rows.push(...copy);
    const result = parseNativeTracking(report, 'OMP-OPNAME-TEST-20261222', '2026-12-23');
    expect(result.map((entry) => entry.itemCode)).toEqual(['100001', '100002']);
    expect(result[1].entries.map((entry) => entry.identifier)).toEqual(['-', 'OTHER-LOT']);
    report.rows[report.rows.length - 6][2] = 'unexpected';
    expect(() => parseNativeTracking(report, 'OMP-OPNAME-TEST-20261222', '2026-12-23')).toThrow(/item name/i);
  });
});
