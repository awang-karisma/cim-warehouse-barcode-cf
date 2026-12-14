import { describe, expect, it } from 'vitest';
import writeXlsxFile from 'write-excel-file/universal-single-thread';
import { discoverColumns, readExcelSheet, workbookSheetNames } from './excel-import';

describe('Excel worksheet inspection', () => {
  it('discovers ordered sheets, physical columns and unambiguous stock suggestions', async () => {
    const first = [[{ value: 'Unused', type: String }]];
    const second = [
      [{ value: 'Title', type: String }],
      [],
      ['SKU', 'Item Name', 'Kuantitas', 'Stok dapat dijual', 'Unit'].map((value) => ({ value, type: String })),
      [],
      [{ value: '000123', type: String }, { value: 'Widget', type: String }, null, { value: 9.125, type: Number }, { value: 'Pcs', type: String }],
    ];
    const input = await writeXlsxFile([{ sheet: 'First', data: first }, { sheet: 'Second', data: second }]).toBlob();
    expect(await workbookSheetNames(input)).toEqual(['First', 'Second']);
    const sheet = await readExcelSheet(input, 'Second');
    expect(sheet.rowExtent).toBe(5);
    expect(discoverColumns(sheet, 3, 'opname')).toEqual({
      columns: [
        { column: 1, heading: 'SKU' }, { column: 2, heading: 'Item Name' },
        { column: 3, heading: 'Kuantitas' }, { column: 4, heading: 'Stok dapat dijual' },
        { column: 5, heading: 'Unit' },
      ],
      suggestions: { item_code: 1, item_name: 2, expected_qty: 4, unit: 5 },
    });
    expect(sheet.rows[4][0]).toBe('000123');
    expect(sheet.rows[4][3]).toEqual({ raw: '9.125' });
  });

  it('does not suggest ambiguous headings or quantity for stock', async () => {
    const input = await writeXlsxFile([['SKU', 'SKU', 'Quantity'].map((value) => ({ value, type: String }))]).toBlob();
    const [name] = await workbookSheetNames(input);
    expect(discoverColumns(await readExcelSheet(input, name), 1, 'opname').suggestions).toEqual({});
  });
});
