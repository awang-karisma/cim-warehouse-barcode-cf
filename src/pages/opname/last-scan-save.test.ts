import { describe, expect, it } from 'vitest';
import type { StockCountLine } from '~/types';
import { planLastScanSave } from './last-scan-save';

const line = (over: Partial<StockCountLine> = {}): StockCountLine => ({
  id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', expiration_required: true,
  expected_qty: null, counted_qty: '5', variance: null, tracking_entries: [], expiration_entries: [], pending_issues: [], ...over,
});

describe('planLastScanSave', () => {
  it('attaches a first Lot with its ED without counting again', () => {
    expect(planLastScanSave({ line: line(), qty: '2', previous: null, lot: ' LOT-A ', expirationDate: '2028-01-31' })).toEqual({
      ok: true,
      target: { kind: 'lot', identifier: 'LOT-A', expiration_date: '2028-01-31' },
      ops: [{ kind: 'record', entry: { identifier: 'LOT-A', quantity: '2', mode: 'attach', expiration_date: '2028-01-31' } }],
    });
  });

  it('adds an ED without a Lot to the expiration list', () => {
    const current = line({ tracking_type: 'none', expiration_entries: [{ expiration_date: '2028-01-31', quantity: '1' }] });
    expect(planLastScanSave({ line: current, qty: '2', previous: null, lot: '', expirationDate: '2028-01-31' })).toEqual({
      ok: true,
      target: { kind: 'expiration', expiration_date: '2028-01-31' },
      ops: [{ kind: 'expiration', entries: [{ expiration_date: '2028-01-31', quantity: '3' }], expected: [{ expiration_date: '2028-01-31', quantity: '1' }] }],
    });
  });

  it('does nothing with both fields empty or when the target is unchanged', () => {
    expect(planLastScanSave({ line: line(), qty: '1', previous: null, lot: '', expirationDate: null })).toEqual({ ok: true, target: null, ops: [] });
    const previous = { kind: 'lot' as const, identifier: 'LOT-A', expiration_date: null };
    expect(planLastScanSave({ line: line(), qty: '1', previous, lot: 'lot-a', expirationDate: null })).toMatchObject({ ok: true, ops: [] });
  });

  it('moves the scan from the previous Lot to the new one in one replace', () => {
    const current = line({ tracking_entries: [{ identifier: 'LOT-A', quantity: '3', expiration_date: null }, { identifier: 'LOT-B', quantity: '1', expiration_date: '2028-01-31' }] });
    const previous = { kind: 'lot' as const, identifier: 'LOT-A', expiration_date: null };
    expect(planLastScanSave({ line: current, qty: '2', previous, lot: 'LOT-B', expirationDate: '2028-01-31' })).toEqual({
      ok: true,
      target: { kind: 'lot', identifier: 'LOT-B', expiration_date: '2028-01-31' },
      ops: [{
        kind: 'tracking',
        entries: [{ identifier: 'LOT-A', quantity: '1', expiration_date: null }, { identifier: 'LOT-B', quantity: '3', expiration_date: '2028-01-31' }],
        expected: current.tracking_entries,
      }],
    });
  });

  it('changes the ED of a Lot that only this scan holds', () => {
    const current = line({ tracking_entries: [{ identifier: 'LOT-A', quantity: '2', expiration_date: '2028-01-31' }] });
    const previous = { kind: 'lot' as const, identifier: 'LOT-A', expiration_date: '2028-01-31' };
    expect(planLastScanSave({ line: current, qty: '2', previous, lot: 'LOT-A', expirationDate: '2029-01-31' })).toMatchObject({
      ok: true, ops: [{ kind: 'tracking', entries: [{ identifier: 'LOT-A', quantity: '2', expiration_date: '2029-01-31' }] }],
    });
  });

  it('rejects moving onto a Lot that has a different ED', () => {
    const current = line({ tracking_entries: [{ identifier: 'LOT-A', quantity: '3', expiration_date: '2028-01-31' }] });
    const previous = { kind: 'lot' as const, identifier: 'LOT-A', expiration_date: '2028-01-31' };
    expect(planLastScanSave({ line: current, qty: '1', previous, lot: 'LOT-A', expirationDate: '2029-01-31' })).toEqual({ ok: false, error: 'lotExpirationConflict' });
  });

  it('moves the scan between expiration dates', () => {
    const current = line({ tracking_type: 'none', expiration_entries: [{ expiration_date: '2028-01-31', quantity: '2' }] });
    const previous = { kind: 'expiration' as const, expiration_date: '2028-01-31' };
    expect(planLastScanSave({ line: current, qty: '2', previous, lot: '', expirationDate: '2028-02-29' })).toMatchObject({
      ok: true, ops: [{ kind: 'expiration', entries: [{ expiration_date: '2028-02-29', quantity: '2' }], expected: [{ expiration_date: '2028-01-31', quantity: '2' }] }],
    });
  });

  it('releases the previous target when both fields are cleared, and across kinds releases before attaching', () => {
    const current = line({ tracking_entries: [{ identifier: 'LOT-A', quantity: '1', expiration_date: null }] });
    const previous = { kind: 'lot' as const, identifier: 'LOT-A', expiration_date: null };
    expect(planLastScanSave({ line: current, qty: '1', previous, lot: '', expirationDate: null })).toEqual({
      ok: true, target: null, ops: [{ kind: 'tracking', entries: [], expected: current.tracking_entries }],
    });
    const dated = line({ tracking_type: 'unknown', expiration_entries: [{ expiration_date: '2028-01-31', quantity: '1' }] });
    expect(planLastScanSave({ line: dated, qty: '1', previous: { kind: 'expiration', expiration_date: '2028-01-31' }, lot: 'LOT-A', expirationDate: '2028-01-31' })).toMatchObject({
      ok: true, ops: [{ kind: 'expiration', entries: [] }, { kind: 'record', entry: { identifier: 'LOT-A', mode: 'attach' } }],
    });
  });

  it('refuses to move units the previous target no longer holds', () => {
    const current = line({ tracking_entries: [{ identifier: 'LOT-A', quantity: '1', expiration_date: null }] });
    const previous = { kind: 'lot' as const, identifier: 'LOT-A', expiration_date: null };
    expect(planLastScanSave({ line: current, qty: '2', previous, lot: 'LOT-B', expirationDate: null })).toEqual({ ok: false, error: 'trackingChanged' });
    expect(planLastScanSave({ line: line(), qty: '1', previous, lot: 'LOT-B', expirationDate: null })).toEqual({ ok: false, error: 'trackingChanged' });
  });
});
