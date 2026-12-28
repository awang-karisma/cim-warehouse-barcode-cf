import { describe, expect, it } from 'vitest';
import type { ExcelCell, ExcelSheet } from './excel-import';
import { parsePreviousResults } from './previous-results';

function sheet(rows: ExcelCell[][], name = 'Previous Results'): ExcelSheet {
  return { name, rows, formulas: new Set(), nonText: new Set(), rowExtent: rows.length };
}

describe('parsePreviousResults', () => {
  it('matches the C-column table by code, independently of the A:B brand lookup', () => {
    const source = sheet([
      ['Kode Barang', 'Nama Merek Barang', 'No.', 'Nama Barang', 'Kode Barang', 'Expired Date', 'No. Lot'],
      ['0002', 'Brand Two', 1, 'First item', ' 0001 ', '2027-01-01 (2);- (3)', 'lot1 (2);lot2 (3)'],
      ['0001', 'Brand One', 2, 'Second item', 'AbC', '', 'SN1;SN2'],
      ['abc', 'Brand ABC', 3, 'Unknown item', 'missing', '', 'unknown-lot'],
      ['unused', 'Extra Brand'],
    ]);
    const result = parsePreviousResults(source, 1, { code: 5, identifiers: 7, dates: 6 }, ['0001', 'ABC', '0002']);

    expect(result.data.suggestions).toEqual({
      '0001': [
        { identifier: 'lot1', expiration_date: '2027-01-01' },
        { identifier: 'lot2', expiration_date: null },
      ],
      ABC: [
        { identifier: 'SN1', expiration_date: null },
        { identifier: 'SN2', expiration_date: null },
      ],
    });
    expect(result.data.brands).toEqual({ '0001': 'Brand One', '0002': 'Brand Two', ABC: 'Brand ABC', UNUSED: 'Extra Brand' });
    expect(result.preview).toEqual(expect.arrayContaining([
      expect.objectContaining({ row: 2, code: '0001' }),
      expect.objectContaining({ row: 3, code: expect.stringMatching(/^abc$/i) }),
      expect.objectContaining({ row: 4, code: expect.stringMatching(/^missing$/i), issue: expect.any(String) }),
    ]));
  });

  it('uses a separate Merek Barang sheet, matches codes case-insensitively and flags conflicting brands', () => {
    const source = sheet([
      ['Nama Barang', 'Kode Barang', 'Nomor Unik/Produksi'],
      ['First', '0001', 'LOT-A'],
      ['Second', 'abc', 'LOT-B'],
    ]);
    const lookup = sheet([
      ['Kode Barang', 'Nama Merek Barang'],
      ['ABC', 'Brand A'],
      ['0001', 'Brand One'],
      ['abc', 'Brand B'],
    ], 'Merek Barang');
    const result = parsePreviousResults(source, 1, { code: 2, identifiers: 3 }, ['0001', 'ABC'], lookup);

    expect(result.data.suggestions).toEqual({
      '0001': [{ identifier: 'LOT-A', expiration_date: null }],
      ABC: [{ identifier: 'LOT-B', expiration_date: null }],
    });
    expect(result.data.brands['0001']).toBe('Brand One');
    expect(result.data.brands.ABC || '').toBe('');
    expect(result.preview).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: expect.stringMatching(/^abc$/i), issue: expect.any(String) }),
    ]));
  });

  it('ignores dash identifiers while retaining the matching date positions', () => {
    const source = sheet([
      ['Kode Barang', 'No. Lot', 'Expired Date'],
      ['001', '-;lot1 (2);lot2 (3)', '2026-01-01;2027-01-01 (2);- (3)'],
      ['002', '-', '-'],
    ]);
    const result = parsePreviousResults(source, 1, { code: 1, identifiers: 2, dates: 3 }, ['001', '002']);

    expect(result.data.suggestions['001']).toEqual([
      { identifier: 'lot1', expiration_date: '2027-01-01' },
      { identifier: 'lot2', expiration_date: null },
    ]);
    expect(result.data.suggestions['002'] ?? []).toEqual([]);
    expect(result.data.brands).toEqual({});
  });
});
