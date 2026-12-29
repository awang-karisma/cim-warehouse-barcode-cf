import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  CreateRolePayloadSchema,
  NonNegativeStockQuantitySchema,
  PageDesignPayloadSchema,
  PendingIssuesSchema,
  TrackingEntriesSchema,
  validateBarcodeQueueField,
} from './input-validation';

describe('shared input validation', () => {
  it('rejects blank and overlong role fields', () => {
    expect(v.safeParse(CreateRolePayloadSchema, { name: '  ', description: '', permissions: [] }).success).toBe(false);
    expect(v.safeParse(CreateRolePayloadSchema, { name: 'x'.repeat(65), description: '', permissions: [] }).success).toBe(false);
    expect(v.safeParse(CreateRolePayloadSchema, { name: 'operator', description: 'x'.repeat(501), permissions: [] }).success).toBe(false);
  });

  it('accepts valid quantities and rejects negative, malformed, and over-precision values', () => {
    expect(v.safeParse(NonNegativeStockQuantitySchema, '0').success).toBe(true);
    expect(v.safeParse(NonNegativeStockQuantitySchema, '12.345678').success).toBe(true);
    expect(v.safeParse(NonNegativeStockQuantitySchema, '-1').success).toBe(false);
    expect(v.safeParse(NonNegativeStockQuantitySchema, '1.1234567').success).toBe(false);
  });

  it('validates tracking and pending movement entries before submit', () => {
    expect(v.safeParse(TrackingEntriesSchema, [{ identifier: 'LOT-1', quantity: '2', expiration_date: '2026-12-29' }]).success).toBe(true);
    expect(v.safeParse(TrackingEntriesSchema, [{ identifier: '', quantity: '2', expiration_date: null }]).success).toBe(false);
    expect(v.safeParse(PendingIssuesSchema, [{ reference: 'DO-1', quantity: '1', recipient: 'Customer', direction: 'receipt', arrival_date: null, notes: null, expiration_date: null, tracking_entries: [] }]).success).toBe(true);
    expect(v.safeParse(PendingIssuesSchema, [{ reference: 'DO-1', quantity: '0', recipient: 'Customer' }]).success).toBe(false);
  });

  it('rejects invalid barcode queue edits', () => {
    expect(validateBarcodeQueueField('itemNo', 'SKU-1')).toBeUndefined();
    expect(validateBarcodeQueueField('itemNo', '')).toBeDefined();
    expect(validateBarcodeQueueField('itemNo', 'x'.repeat(31))).toBeDefined();
    expect(validateBarcodeQueueField('quantity', '2')).toBeUndefined();
    expect(validateBarcodeQueueField('quantity', '1.5')).toBeDefined();
  });

  it('rejects malformed barcode design payloads', () => {
    const result = v.safeParse(PageDesignPayloadSchema, {
      name: 'Label', paper: 'A4', paper_width_mm: 210, paper_height_mm: 297,
      label_width_mm: 38, label_height_mm: 19, cols: 5, rows: 14,
      gap_x_mm: 2, gap_y_mm: 1, margin_top_mm: 6, margin_left_mm: 5,
      label_layout: '{not-json}',
    });
    expect(result.success).toBe(false);
  });
});
