import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { readExcelSheet, workbookSheetNames } from './excel-import';
import { parseNativeSnapshot } from './native-stock-report';

async function sheet(name: string) {
  const bytes = await readFile(new URL(`./__fixtures__/accurate/${name}.xlsx`, import.meta.url));
  const data = new Uint8Array(bytes);
  return readExcelSheet(data, (await workbookSheetNames(data))[0]);
}

describe('native Accurate Snapshot', () => {
  it('selects one warehouse without counting totals or losing text codes', async () => {
    const report = parseNativeSnapshot(await sheet('warehouse-quantity-two-warehouses'), 'OMP-OPNAME-TEST-20261222-B', '2026-12-23');
    expect(report.rows.map(({ item_code, expected_qty }) => [item_code, expected_qty])).toEqual([['100001', '0'], ['100002', '1']]);
    const leading = parseNativeSnapshot(await sheet('synthetic-leading-zero-quantity'), 'OMP-OPNAME-TEST-20261222', '2026-12-23');
    expect(leading.rows[0].item_code).toBe('00100001');
  });

  it('explains that the default report must be customized', async () => {
    const report = await sheet('warehouse-quantity');
    expect(() => parseNativeSnapshot(report, 'OMP-OPNAME-TEST-20261222', '2026-12-23')).toThrow(/customiz/i);
  });
});
