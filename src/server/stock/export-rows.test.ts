import { describe, expect, it } from 'vitest';
import {
  formatStockQuantity,
  parseStockQuantity,
  stockCodeKey,
} from '../../lib/stock-quantity';
import { buildExportRows } from './export-rows';

describe('stock quantity & buildExportRows', () => {
  it('parses and formats exact decimals according to Go rules', () => {
    expect(parseStockQuantity('000123')).toBe(123_000_000n);
    expect(parseStockQuantity('1.')).toBe(1_000_000n);
    expect(parseStockQuantity('-2.5')).toBe(-2_500_000n);
    expect(parseStockQuantity('9007199254.740993')).toBe(9007199254_740993n);
    expect(formatStockQuantity(9007199254_740993n)).toBe('9007199254.740993');
    expect(formatStockQuantity(0n)).toBe('0');

    expect(() => parseStockQuantity('+1')).toThrow();
    expect(() => parseStockQuantity('.1')).toThrow();
    expect(() => parseStockQuantity('1e5')).toThrow();
    expect(() => parseStockQuantity('1.1234567')).toThrow();
    expect(() => parseStockQuantity('١٢')).toThrow();
  });

  it('normalizes code keys per code point without case expansion', () => {
    expect(stockCodeKey(' cim-0025 ')).toBe('CIM-0025');
    expect(stockCodeKey('ß')).toBe('ß');
    expect(stockCodeKey('𐐷')).toBe('𐐏');
  });

  it('builds exact Accurate export rows and rejects oversized serial placeholders before allocation', () => {
    const rows = buildExportRows([
      {
        id: 1,
        item_code: 'PMP001',
        item_name: 'Confirmed Zero',
        unit: 'PCS',
        tracking_type: 'unknown',
        expected_qty: '0',
        counted_qty: '0',
        variance: '0',
        tracking_entries: [],
        pending_issues: [],
      },
      {
        id: 2,
        item_code: 'NONE-1',
        item_name: 'None Item',
        unit: 'PCS',
        tracking_type: 'none',
        expected_qty: '5',
        counted_qty: '5',
        variance: '0',
        tracking_entries: [],
        pending_issues: [],
      },
      {
        id: 3,
        item_code: 'LOT-1',
        item_name: 'Lot Item',
        unit: 'PCS',
        tracking_type: 'lot',
        expected_qty: '11',
        counted_qty: '11',
        variance: '0',
        tracking_entries: [
          { identifier: 'abc123', quantity: '2' },
          { identifier: 'abc124', quantity: '3' },
          { identifier: 'abc125', quantity: '6' },
        ],
        pending_issues: [
          { reference: 'DO-1', quantity: '2', approved_by: 'rev', approved_at: '2026-01-01T00:00:00Z' },
        ],
      },
      {
        id: 4,
        item_code: 'SER-1',
        item_name: 'Serial Item',
        unit: 'PCS',
        tracking_type: 'serial',
        expected_qty: '3',
        counted_qty: '3',
        variance: '0',
        tracking_entries: [
          { identifier: 'abcde1', quantity: '1' },
          { identifier: 'abcde2', quantity: '1' },
          { identifier: 'abcde3', quantity: '1' },
        ],
        pending_issues: [
          { reference: 'DO-2', quantity: '2', approved_by: 'rev', approved_at: '2026-01-01T00:00:00Z' },
        ],
      },
    ]);

    expect(rows).toEqual([
      ['Confirmed Zero', 'PMP001', 'PCS', '0', '', '', '', ''],
      ['None Item', 'NONE-1', 'PCS', '5', 'TIDAK', '', '', ''],
      ['Lot Item', 'LOT-1', 'PCS', '13', 'YA', 'YA', 'abc123;abc124;abc125;-', '2;3;6;2'],
      ['Serial Item', 'SER-1', 'PCS', '5', 'YA', '', 'abcde1;abcde2;abcde3;-;-', ''],
    ]);

    expect(() =>
      buildExportRows([
        {
          id: 5,
          item_code: 'BIG-SER',
          item_name: 'Serial Oversize',
          unit: 'PCS',
          tracking_type: 'serial',
          expected_qty: '0',
          counted_qty: '0',
          variance: '0',
          tracking_entries: [],
          pending_issues: [
            {
              reference: 'dispatch',
              quantity: '999000000000',
              approved_by: 'rev',
              approved_at: '2026-01-01T00:00:00Z',
            },
          ],
        },
      ]),
    ).toThrow(/Excel cell limit/);
  });
});
