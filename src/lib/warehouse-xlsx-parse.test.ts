import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import writeXlsxFile from 'write-excel-file/universal-single-thread';
import { buildExportWorkbookBlob } from './warehouse-xlsx-export';
import { discoverColumns, readExcelSheet, workbookSheetNames } from './excel-import';
import { serializeStockRows } from './warehouse-xlsx-parse';

const HEADERS = [
  'No.',
  'Nama Barang',
  'Kode Barang',
  'Kuantitas',
  'Nilai Satuan',
  'Stok dapat dijual',
];

async function parseWarehouseWorkbook(input: Blob | ArrayBuffer | Uint8Array) {
  const names = await workbookSheetNames(input);
  const sheet = await readExcelSheet(input, names.includes('Daftar Gudang') ? 'Daftar Gudang' : names[0]);
  return serializeStockRows(sheet, 1, discoverColumns(sheet, 1, 'opname').suggestions);
}

async function makeWorkbookBytes(
  rows: Array<Array<string | number | null>>,
  sheetName = 'Daftar Gudang',
): Promise<Uint8Array> {
  const matrix = rows.map((r) =>
    r.map((cell) => {
      if (cell === null) return null;
      if (typeof cell === 'number') return { value: cell, type: Number };
      return { value: cell, type: String };
    }),
  );
  const blob = await writeXlsxFile(matrix, { sheet: sheetName }).toBlob();
  return new Uint8Array(await blob.arrayBuffer());
}

function readZipEntries(zipBytes: Uint8Array): Record<string, Uint8Array> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  let eocdOffset = -1;
  for (let i = zipBytes.byteLength - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('EOCD not found');
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const entries: Record<string, Uint8Array> = {};
  let pos = cdOffset;
  while (pos < cdOffset + cdSize) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const lfhOffset = view.getUint32(pos + 42, true);
    const name = new TextDecoder().decode(zipBytes.subarray(pos + 46, pos + 46 + nameLen));
    const lfhNameLen = view.getUint16(lfhOffset + 26, true);
    const lfhExtraLen = view.getUint16(lfhOffset + 28, true);
    const dataStart = lfhOffset + 30 + lfhNameLen + lfhExtraLen;
    const compData = zipBytes.subarray(dataStart, dataStart + compSize);
    entries[name] = method === 0 ? new Uint8Array(compData) : new Uint8Array(inflateRawSync(compData));
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function writeZipEntries(entries: Record<string, Uint8Array>): Uint8Array {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const cdChunks: Uint8Array[] = [];
  let offset = 0;
  let count = 0;

  for (const [name, raw] of Object.entries(entries)) {
    const nameBytes = encoder.encode(name);
    const comp = new Uint8Array(deflateRawSync(raw));
    const crc = crc32(raw) >>> 0;

    const lfh = new ArrayBuffer(30);
    const lv = new DataView(lfh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 8, true); // deflate
    lv.setUint32(14, crc, true);
    lv.setUint32(18, comp.byteLength, true);
    lv.setUint32(22, raw.byteLength, true);
    lv.setUint16(26, nameBytes.byteLength, true);
    localChunks.push(new Uint8Array(lfh), nameBytes, comp);

    const cd = new ArrayBuffer(46);
    const cv = new DataView(cd);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, comp.byteLength, true);
    cv.setUint32(24, raw.byteLength, true);
    cv.setUint16(28, nameBytes.byteLength, true);
    cv.setUint32(42, offset, true);
    cdChunks.push(new Uint8Array(cd), nameBytes);

    offset += 30 + nameBytes.byteLength + comp.byteLength;
    count++;
  }

  const cdSize = cdChunks.reduce((s, c) => s + c.byteLength, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, count, true);
  ev.setUint16(10, count, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const all = [...localChunks, ...cdChunks, new Uint8Array(eocd)];
  const total = all.reduce((s, c) => s + c.byteLength, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of all) {
    out.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return out;
}

function patchZipXml(
  xlsxBytes: Uint8Array,
  replacer: (files: Record<string, Uint8Array>) => void,
): Uint8Array {
  const files = readZipEntries(xlsxBytes);
  replacer(files);
  return writeZipEntries(files);
}

describe('parseWarehouseWorkbook & buildExportWorkbookBlob', () => {
  it('preserves leading zeros from shared/inline/rich-text strings and numeric quantities', async () => {
    const base = await makeWorkbookBytes([
      HEADERS,
      ['1', 'Barang Satu', '000123', 1, 'UNIT', 9],
      ['2', 'Barang Dua', 'CIM-002', '15.250000', 'PCS', 2],
    ]);

    const rich = patchZipXml(base, (files) => {
      const sheetKey = 'xl/worksheets/sheet1.xml';
      const xml = new TextDecoder().decode(files[sheetKey]);
      const replaced = xml.replace(
        /<c r="C2"[^>]*>.*?<\/c>/,
        '<c r="C2" t="inlineStr"><is><r><t>000</t></r><r><t>123</t></r></is></c>',
      );
      files[sheetKey] = new TextEncoder().encode(replaced);
    });

    const parsed = await parseWarehouseWorkbook(rich);
    expect(parsed.rowCount).toBe(2);
    const lines = (await parsed.rows.text()).trim().split('\n').map((l) => JSON.parse(l));
    expect(lines).toEqual([
      { item_code: '000123', item_name: 'Barang Satu', unit: 'UNIT', expected_qty: '1' },
      { item_code: 'CIM-002', item_name: 'Barang Dua', unit: 'PCS', expected_qty: '15.25' },
    ]);
  });

  it('rejects numeric SKU in column C with row and column location', async () => {
    const bytes = await makeWorkbookBytes([
      HEADERS,
      ['1', 'Barang Satu', 12345, 1, 'PCS', 9],
    ]);
    await expect(parseWarehouseWorkbook(bytes)).rejects.toThrow(
      /row 2 column C.*text/,
    );
  });

  it('rejects formulas in mapped stock columns', async () => {
    for (const colLetter of ['B', 'C', 'D', 'E'] as const) {
      const base = await makeWorkbookBytes([
        HEADERS,
        ['1', 'Barang Satu', 'SKU-1', 1, 'PCS', 9],
      ]);
      const withFormula = patchZipXml(base, (files) => {
        const sheetKey = 'xl/worksheets/sheet1.xml';
        const xml = new TextDecoder().decode(files[sheetKey]);
        const targetRe = new RegExp(`<c r="${colLetter}2"[^>]*>.*?<\\/c>`);
        files[sheetKey] = new TextEncoder().encode(
          xml.replace(
            targetRe,
            `<c r="${colLetter}2" t="str"><f>1+1</f><v>2</v></c>`,
          ),
        );
      });
      await expect(parseWarehouseWorkbook(withFormula)).rejects.toThrow(
        /row 2 column [BCDE].*Paste Values/,
      );
    }
  });

  it('imports explicitly mapped reordered headers on row 3', async () => {
    const bytes = await makeWorkbookBytes([
      ['Title'], [], ['My Unit', 'My Stock', 'SKU', 'Description'], [],
      ['PCS', 9.125, '000123', 'Test SKU'],
    ]);
    const sheet = await readExcelSheet(bytes, 'Daftar Gudang');
    const result = serializeStockRows(sheet, 3, { unit: 1, expected_qty: 2, item_code: 3, item_name: 4 });
    expect(await result.rows.text()).toBe('{"item_code":"000123","item_name":"Test SKU","unit":"PCS","expected_qty":"9.125"}\n');
  });

  it('ignores lookup-only rows but validates partial items at their original row numbers', async () => {
    const rows = [
      ['Kode Barang', 'Nama Merek Barang'],
      ['A', 'Brand', 'No.', 'Nama Barang', 'Kode Barang', 'Merk Barang', 'Kuantitas', 'Satuan'],
      ['B', 'Brand', 1, 'Widget', '000123', 'Brand', -3, 'PCS'],
      ['C', 'Brand'],
    ];
    const sheet = await readExcelSheet(await makeWorkbookBytes(rows), 'Daftar Gudang');
    const { suggestions } = discoverColumns(sheet, 2, 'opname');
    const result = serializeStockRows(sheet, 2, suggestions);
    expect(await result.rows.text()).toBe('{"item_code":"000123","item_name":"Widget","unit":"PCS","expected_qty":"-3"}\n');
    const partial = await readExcelSheet(await makeWorkbookBytes([...rows, ['D', 'Brand', 2, 'Missing code']]), 'Daftar Gudang');
    expect(() => serializeStockRows(partial, 2, suggestions)).toThrow(/row 5 column E.*Required/);
  });

  it('rejects case/trim duplicate item codes', async () => {
    const dup = await makeWorkbookBytes([
      HEADERS,
      ['1', 'Barang 1', ' sku-1 ', 1, 'PCS', 1],
      ['2', 'Barang 2', 'SKU-1', 1, 'PCS', 2],
    ]);
    await expect(parseWarehouseWorkbook(dup)).rejects.toThrow(
      /row 3 column C.*first appears on row 2/,
    );
  });

  it('rejects compressed files over 8 MiB and decompressed XML over 64 MiB', async () => {
    const bigBlob = new Blob([new Uint8Array(8 * 1024 * 1024 + 1)]);
    await expect(parseWarehouseWorkbook(bigBlob)).rejects.toThrow(/8 MiB/);

    const base = await makeWorkbookBytes([
      HEADERS,
      ['1', 'Barang 1', 'SKU-1', 1, 'PCS', 1],
    ]);
    const bigXml = patchZipXml(base, (files) => {
      files['xl/extra.xml'] = new TextEncoder().encode('x'.repeat(64 * 1024 * 1024 + 100));
    });
    expect(bigXml.byteLength).toBeLessThan(8 * 1024 * 1024);
    await expect(parseWarehouseWorkbook(bigXml)).rejects.toThrow(/64 MiB/);
  });

  it('reports an uncached formula in a mapped trailing data column', async () => {
    const bytes = await makeWorkbookBytes([
      ['SKU', 'Item Name', 'Unit', 'Expected Quantity'],
      ['000123', 'Widget', 'PCS', 2],
    ]);
    const patched = patchZipXml(bytes, (files) => {
      const key = 'xl/worksheets/sheet1.xml';
      const xml = new TextDecoder().decode(files[key]);
      files[key] = new TextEncoder().encode(xml.replace(/<c r="D2"[^>]*>.*?<\/c>/, '<c r="D2"><f>1+1</f></c>'));
    });
    const sheet = await readExcelSheet(patched, 'Daftar Gudang');
    expect(() => serializeStockRows(sheet, 1, { item_code: 1, item_name: 2, unit: 3, expected_qty: 4 })).toThrow(/row 2 column D.*Paste Values/);
  });

  it('retains an uncached formula in an otherwise empty trailing row', async () => {
    const bytes = await makeWorkbookBytes([
      ['SKU', 'Item Name', 'Unit', 'Expected Quantity'],
      ['000123', 'Widget', 'PCS', 2],
    ]);
    const patched = patchZipXml(bytes, (files) => {
      const key = 'xl/worksheets/sheet1.xml';
      const xml = new TextDecoder().decode(files[key]);
      files[key] = new TextEncoder().encode(xml.replace('</sheetData>', '<row r="3"><c r="D3"><f>1+1</f></c></row></sheetData>'));
    });
    const sheet = await readExcelSheet(patched, 'Daftar Gudang');
    expect(sheet.rowExtent).toBe(3);
    expect(() => serializeStockRows(sheet, 1, { item_code: 1, item_name: 2, unit: 3, expected_qty: 4 })).toThrow(/row 3 column A.*Required/);
  });


  it('writes canonical decimal strings as exact numeric XML cells without float rounding', async () => {
    const blob = await buildExportWorkbookBlob([
      ['Item Big', 'BIG-1', 'PCS', '9007199254.740993', 'TIDAK', '', '', ''],
      ['Zero Item', 'ZERO-1', 'PCS', '0', '', '', '', ''],
    ]);
    const files = readZipEntries(new Uint8Array(await blob.arrayBuffer()));
    const workbookXml = new TextDecoder().decode(files['xl/workbook.xml']);
    expect(workbookXml).toContain('Hasil Stok Opname');
    const sheetXml = new TextDecoder().decode(files['xl/worksheets/sheet1.xml']);
    expect(sheetXml).toContain('<v>9007199254.740993</v>');
    expect(sheetXml).toContain('<v>0</v>');
  });
});
