import { describe, expect, it } from 'vitest';
import { parseStockImport } from './import-ndjson';

function chunkedStream(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(chunks[i++]);
    },
  });
}

describe('parseStockImport (streamed NDJSON)', () => {
  it('handles split multi-byte UTF-8 across chunks, multiple records per chunk, and no final LF', async () => {
    const encoder = new TextEncoder();
    const meta = JSON.stringify({
      warehouse_name: 'Gudang Utama',
      snapshot_at: '2026-08-11T10:00:00+07:00',
      source_filename: 'C:\\fakepath\\daftar.xlsx',
    });
    const row1 = JSON.stringify({
      item_code: 'SKU-1',
      item_name: 'Barang € — 测试 🚀',
      unit: 'PCS',
      expected_qty: '9.500000',
    });
    const row2 = JSON.stringify({
      item_code: 'SKU-2',
      item_name: 'Barang Dua',
      unit: 'BOX',
      expected_qty: '1',
    });

    const fullBytes = encoder.encode(`${meta}\n${row1}\n${row2}`);
    // Split at every 5 bytes so multi-byte UTF-8 and record boundaries are split arbitrarily
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < fullBytes.byteLength; i += 5) {
      chunks.push(fullBytes.subarray(i, Math.min(i + 5, fullBytes.byteLength)));
    }

    const res = await parseStockImport(chunkedStream(chunks));
    expect(res.metadata).toEqual({
      warehouse_name: 'Gudang Utama',
      snapshot_at: '2026-08-11T03:00:00Z',
      source_filename: 'daftar.xlsx',
    });
    expect(res.chunks).toHaveLength(1);
    const parsedRows = JSON.parse(res.chunks[0]) as unknown[][];
    expect(parsedRows).toEqual([
      [0, 'SKU-1', 'SKU-1', 'Barang € — 测试 🚀', 'PCS', '9500000'],
      [1, 'SKU-2', 'SKU-2', 'Barang Dua', 'BOX', '1000000'],
    ]);
  });

  it('accepts native source flags and separate reference entries without making physical counts', async () => {
    const records = [
      { warehouse_name: 'A', snapshot_at: '2026-12-23T00:00:00Z', source_filename: 'stock.xlsx' },
      { item_code: '001', item_name: 'Item', unit: 'PCS', expected_qty: '10', snapshot_tracking_type: 'lot', snapshot_expiration_required: '1' },
      { kind: 'reference', source_filename: 'reference.xlsx', item_code: '001', item_name: 'Item' },
      { kind: 'reference_entry', identifier: '0001', quantity: '10', expiration_date: '2027-06-30', source_row: '10' },
    ];
    const result = await parseStockImport(chunkedStream([new TextEncoder().encode(records.map((record) => JSON.stringify(record)).join('\n'))]));
    expect(JSON.parse(result.chunks[0])[0]).toEqual([0, '001', '001', 'Item', 'PCS', '10000000', 'lot', 1]);
    expect(JSON.parse(result.references[0].entries[0])[0]).toEqual(['0001', '10000000', '2027-06-30', 10]);
  });

  it('rejects oversized lines (>4 KiB) with 413 and final-row duplicate with 422', async () => {
    const encoder = new TextEncoder();
    const meta = JSON.stringify({
      warehouse_name: 'W',
      snapshot_at: '2026-08-11T00:00:00Z',
      source_filename: 'a.xlsx',
    });
    const hugeRow = JSON.stringify({
      item_code: 'A',
      item_name: 'x'.repeat(4200),
      unit: 'PCS',
      expected_qty: '1',
    });
    await expect(
      parseStockImport(chunkedStream([encoder.encode(`${meta}\n${hugeRow}\n`)])),
    ).rejects.toMatchObject({ status: 413 });

    const r1 = JSON.stringify({
      item_code: 'dup-1',
      item_name: 'First',
      unit: 'PCS',
      expected_qty: '1',
    });
    const r2 = JSON.stringify({
      item_code: ' DUP-1 ',
      item_name: 'Second',
      unit: 'PCS',
      expected_qty: '2',
    });
    await expect(
      parseStockImport(chunkedStream([encoder.encode(`${meta}\n${r1}\n${r2}`)])),
    ).rejects.toMatchObject({ status: 422 });
  });

  it('rejects blank internal records', async () => {
    const encoder = new TextEncoder();
    const meta = JSON.stringify({
      warehouse_name: 'W',
      snapshot_at: '2026-08-11T00:00:00Z',
      source_filename: 'a.xlsx',
    });
    const r1 = JSON.stringify({
      item_code: 'A',
      item_name: 'Item',
      unit: 'PCS',
      expected_qty: '1',
    });
    await expect(
      parseStockImport(chunkedStream([encoder.encode(`${meta}\n\n${r1}\n`)])),
    ).rejects.toMatchObject({ status: 422 });
  });

  it('accepts an optional company name from the native report heading', async () => {
    const encoder = new TextEncoder();
    const meta = JSON.stringify({ warehouse_name: 'A', snapshot_at: '2026-12-23T00:00:00Z', source_filename: 'stock.xlsx', company_name: '  PT Contoh  ' });
    const row = JSON.stringify({ item_code: 'SKU-1', item_name: 'Barang', unit: 'PCS', expected_qty: '1' });
    const res = await parseStockImport(chunkedStream([encoder.encode(`${meta}\n${row}\n`)]));
    expect(res.metadata).toEqual({ warehouse_name: 'A', snapshot_at: '2026-12-23T00:00:00Z', source_filename: 'stock.xlsx', company_name: 'PT Contoh' });
    const blank = JSON.stringify({ warehouse_name: 'A', snapshot_at: '2026-12-23T00:00:00Z', source_filename: 'stock.xlsx', company_name: ' ' });
    expect((await parseStockImport(chunkedStream([encoder.encode(`${blank}\n${row}\n`)]))).metadata).not.toHaveProperty('company_name');
    const extra = JSON.stringify({ warehouse_name: 'A', snapshot_at: '2026-12-23T00:00:00Z', source_filename: 'stock.xlsx', other: 'x' });
    await expect(parseStockImport(chunkedStream([encoder.encode(`${extra}\n${row}\n`)]))).rejects.toThrow(/unexpected fields/);
  });
});
