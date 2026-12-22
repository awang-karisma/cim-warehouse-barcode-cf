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

  it('blocks unclassified zero and dispatches without actual tracking allocations', () => {
    const base = { id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'PCS', expected_qty: '0', counted_qty: '0', variance: '0', tracking_entries: [], pending_issues: [] };
    expect(() => buildExportRows([{ ...base, tracking_type: 'unknown' }])).toThrow(/classification/i);
    expect(() => buildExportRows([{ ...base, tracking_type: 'lot', pending_issues: [{ reference: 'DO', quantity: '1', approved_by: 'rev', approved_at: '2026-01-01', recipient: null, notes: null, expiration_date: null, recorded_by: null, tracking_entries: [] }] }])).toThrow(/tracking/i);
    expect(() => buildExportRows([{ ...base, tracking_type: 'serial', counted_qty: '1', tracking_entries: [{ identifier: '-', quantity: '1' }] }])).toThrow(/tracking entry/i);
    expect(() => buildExportRows([{ ...base, tracking_type: 'lot', counted_qty: '2', tracking_entries: [{ identifier: 'LOT-A', quantity: '1' }] }])).toThrow(/physical count/i);
  });

  it('builds Accurate rows with complete allocations', () => {
    const rows = buildExportRows([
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
        pending_issues: [],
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
        pending_issues: [],
      },
    ]);

    expect(rows).toEqual([
      ['None Item', 'NONE-1', 'PCS', '5', 'TIDAK', '', '', ''],
      ['Lot Item', 'LOT-1', 'PCS', '11', 'YA', 'YA', 'abc123;abc124;abc125', '2;3;6'],
      ['Serial Item', 'SER-1', 'PCS', '3', 'YA', '', 'abcde1;abcde2;abcde3', ''],
    ]);

  });
});
