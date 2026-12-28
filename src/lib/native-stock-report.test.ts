import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { discoverColumns, readExcelSheet, workbookSheetNames } from './excel-import';
import { nativeCompanyName, parseNativeSnapshot } from './native-stock-report';
import { stockExcelRows } from './warehouse-xlsx-parse';

async function sheet(name: string) {
  const bytes = await readFile(new URL(`./__fixtures__/accurate/${name}.xlsx`, import.meta.url));
  const data = new Uint8Array(bytes);
  return readExcelSheet(data, (await workbookSheetNames(data))[0]);
}

describe('native Accurate Snapshot', () => {
  it('splits a combined unit only within the selected native warehouse', () => {
    const rows = [[], ['Kuantitas Barang per Gudang'], ['Per Tgl. 23 Des 2026'], [],
      ['Nama Barang', 'Kode Barang', 'A', '', 'B'], ['', '', 'Kuantitas', 'Multi Unit', 'Multi Unit'],
      ['Widget', '001', '3', '3 PCS', '2 BOX']];
    const report = { name: 'Sheet1', rows, formulas: new Set<string>(), nonText: new Set<string>(), rowExtent: rows.length };
    expect(parseNativeSnapshot(report, 'A', '2026-12-23', 4).rows[0]).toMatchObject({ expected_qty: '3', unit: 'PCS' });
    expect(() => parseNativeSnapshot(report, 'B', '2026-12-23', 4)).toThrow(/warehouse/);
    rows[6][3] = '2 BOX 3 PCS';
    expect(() => parseNativeSnapshot(report, 'A', '2026-12-23', 4)).toThrow(/row 7/);
  });

  it('suggests Multi Unit for mapped stock and reports the source row for invalid pairs', () => {
    const rows = [['Kode Barang', 'Nama Barang', 'Multi Unit'], ['01', 'Widget', '-3 VIAL'], ['02', 'Kit', '0.100000 BOX']];
    const report = { name: 'Sheet1', rows, formulas: new Set<string>(), nonText: new Set<string>(), rowExtent: rows.length };
    const { suggestions } = discoverColumns(report, 1, 'opname');
    expect([...stockExcelRows(report, 1, suggestions)].map(({ value }) => [value.expected_qty, value.unit])).toEqual([['-3', 'VIAL'], ['0.1', 'BOX']]);
    for (const invalid of ['3', 'PCS', '2 BOX 3 PCS', 'abc PCS', '3 TOOLONGUNIT']) {
      rows[2][2] = invalid;
      expect(() => [...stockExcelRows(report, 1, suggestions)]).toThrow(/row 3 column C/);
    }
  });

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

  it('reads the company name from the first report row', async () => {
    expect(nativeCompanyName(await sheet('warehouse-quantity'))).toBe('Test Company');
    const rows = [[], ['Kuantitas Barang per Gudang']];
    expect(nativeCompanyName({ name: 'Sheet1', rows, formulas: new Set<string>(), nonText: new Set<string>(), rowExtent: rows.length })).toBeNull();
  });
});
