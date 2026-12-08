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
});
