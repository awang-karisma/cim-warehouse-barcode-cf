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

  it('returns the conflict details when a correction moves onto a Lot that has a different ED', () => {
    const current = line({ tracking_entries: [{ identifier: 'LOT-A', quantity: '3', expiration_date: '2028-01-31' }] });
    const previous = { kind: 'lot' as const, identifier: 'LOT-A', expiration_date: '2028-01-31' };
    expect(planLastScanSave({ line: current, qty: '1', previous, lot: 'LOT-A', expirationDate: '2029-01-31' })).toEqual({
      ok: false,
      error: 'lotExpirationConflict',
      conflict: { identifier: 'LOT-A', existing_expiration_date: '2028-01-31', existing_quantity: '2', expiration_date: '2029-01-31' },
    });
  });

  describe('Lot that already has a different ED', () => {
    const held = [{ identifier: 'LOT-A', quantity: '3', expiration_date: '2028-01-31' }];

    it('returns the conflict for a first save, with the units already on the Lot', () => {
      expect(planLastScanSave({ line: line({ tracking_entries: held }), qty: '2', previous: null, lot: 'lot-a', expirationDate: '2029-01-31' })).toEqual({
        ok: false,
        error: 'lotExpirationConflict',
        conflict: { identifier: 'LOT-A', existing_expiration_date: '2028-01-31', existing_quantity: '3', expiration_date: '2029-01-31' },
      });
      expect(planLastScanSave({ line: line({ tracking_entries: held }), qty: '2', previous: null, lot: 'LOT-A', expirationDate: null })).toMatchObject({
        ok: false, conflict: { existing_expiration_date: '2028-01-31', expiration_date: null },
      });
    });

    it('keeps the stored ED: attaches with it', () => {
      expect(planLastScanSave({ line: line({ tracking_entries: held }), qty: '2', previous: null, lot: 'lot-a', expirationDate: '2029-01-31', expirationChoice: 'keep' })).toEqual({
        ok: true,
        target: { kind: 'lot', identifier: 'lot-a', expiration_date: '2028-01-31' },
        ops: [{ kind: 'record', entry: { identifier: 'lot-a', quantity: '2', mode: 'attach', expiration_date: '2028-01-31' } }],
      });
    });

    it('replaces the ED for all units of the Lot plus this scan in one guarded replace', () => {
      const current = line({ tracking_entries: [...held, { identifier: 'LOT-B', quantity: '1', expiration_date: null }] });
      expect(planLastScanSave({ line: current, qty: '2', previous: null, lot: 'LOT-A', expirationDate: '2029-01-31', expirationChoice: 'replace' })).toEqual({
        ok: true,
        target: { kind: 'lot', identifier: 'LOT-A', expiration_date: '2029-01-31' },
        ops: [{
          kind: 'tracking',
          entries: [{ identifier: 'LOT-A', quantity: '5', expiration_date: '2029-01-31' }, { identifier: 'LOT-B', quantity: '1', expiration_date: null }],
          expected: current.tracking_entries,
        }],
      });
    });

    it('on a correction, keep moves the units onto the Lot with its ED and replace changes it', () => {
      const current = line({ tracking_entries: [...held, { identifier: 'LOT-B', quantity: '2', expiration_date: null }] });
      const previous = { kind: 'lot' as const, identifier: 'LOT-B', expiration_date: null };
      expect(planLastScanSave({ line: current, qty: '2', previous, lot: 'LOT-A', expirationDate: '2029-01-31', expirationChoice: 'keep' })).toEqual({
        ok: true,
        target: { kind: 'lot', identifier: 'LOT-A', expiration_date: '2028-01-31' },
        ops: [{ kind: 'tracking', entries: [{ identifier: 'LOT-A', quantity: '5', expiration_date: '2028-01-31' }], expected: current.tracking_entries }],
      });
      expect(planLastScanSave({ line: current, qty: '2', previous, lot: 'LOT-A', expirationDate: '2029-01-31', expirationChoice: 'replace' })).toMatchObject({
        ok: true,
        target: { kind: 'lot', identifier: 'LOT-A', expiration_date: '2029-01-31' },
        ops: [{ kind: 'tracking', entries: [{ identifier: 'LOT-A', quantity: '5', expiration_date: '2029-01-31' }] }],
      });
    });

    it('does nothing when keeping brings a correction back to where it already is', () => {
      const previous = { kind: 'lot' as const, identifier: 'LOT-A', expiration_date: '2028-01-31' };
      expect(planLastScanSave({ line: line({ tracking_entries: held }), qty: '1', previous, lot: 'LOT-A', expirationDate: '2029-01-31', expirationChoice: 'keep' })).toEqual({
        ok: true, target: previous, ops: [],
      });
    });

    it('replaces from the expiration list: attaches with the new ED and releases the old date', () => {
      const current = line({ tracking_type: 'none', tracking_entries: held, expiration_entries: [{ expiration_date: '2029-01-31', quantity: '2' }] });
      const previous = { kind: 'expiration' as const, expiration_date: '2029-01-31' };
      expect(planLastScanSave({ line: current, qty: '2', previous, lot: 'LOT-A', expirationDate: '2029-01-31', expirationChoice: 'replace' })).toEqual({
        ok: true,
        target: { kind: 'lot', identifier: 'LOT-A', expiration_date: '2029-01-31' },
        ops: [
          { kind: 'tracking', entries: [{ identifier: 'LOT-A', quantity: '5', expiration_date: '2029-01-31' }], expected: held },
          { kind: 'expiration', entries: [], expected: [{ expiration_date: '2029-01-31', quantity: '2' }] },
        ],
      });
    });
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

  describe('rules by Tracking Type', () => {
    const plan = (over: Partial<StockCountLine>, lot: string, expirationDate: string | null, qty = '1', previous: Parameters<typeof planLastScanSave>[0]['previous'] = null) =>
      planLastScanSave({ line: line(over), qty, previous, lot, expirationDate });

    it('rejects an ED without a Lot on Lot and Serial lines', () => {
      expect(plan({ tracking_type: 'lot' }, '', '2028-01-31')).toEqual({ ok: false, error: 'lotRequired' });
      expect(plan({ tracking_type: 'serial' }, ' ', '2028-01-31')).toEqual({ ok: false, error: 'lotRequired' });
    });

    it('attaches a Lot on Unclassified and None lines, leaving the reclassification and mismatch to the server', () => {
      for (const tracking_type of ['unknown', 'none'] as const) {
        expect(plan({ tracking_type }, 'LOT-A', '2028-01-31', '2')).toEqual({
          ok: true,
          target: { kind: 'lot', identifier: 'LOT-A', expiration_date: '2028-01-31' },
          ops: [{ kind: 'record', entry: { identifier: 'LOT-A', quantity: '2', mode: 'attach', expiration_date: '2028-01-31' } }],
        });
      }
    });

    it('sends an ED alone to the expiration list on Unclassified and None lines, even when the line has no ED', () => {
      expect(plan({ tracking_type: 'unknown', expiration_required: null }, '', '2028-01-31')).toMatchObject({ ok: true, ops: [{ kind: 'expiration', entries: [{ expiration_date: '2028-01-31', quantity: '1' }] }] });
      expect(plan({ tracking_type: 'none', expiration_required: false }, '', '2028-01-31')).toMatchObject({ ok: true, ops: [{ kind: 'expiration', entries: [{ expiration_date: '2028-01-31', quantity: '1' }] }] });
    });

    it('moves a mismatched Lot on a None line with a replace', () => {
      const current = { tracking_type: 'none' as const, tracking_entries: [{ identifier: 'LOT-A', quantity: '1', expiration_date: null }] };
      expect(plan(current, 'LOT-B', null, '1', { kind: 'lot', identifier: 'LOT-A', expiration_date: null })).toMatchObject({
        ok: true, ops: [{ kind: 'tracking', entries: [{ identifier: 'LOT-B', quantity: '1', expiration_date: null }] }],
      });
    });

    it('attaches a serial only to a scan of qty 1', () => {
      expect(plan({ tracking_type: 'serial' }, 'SN-1', null, '2')).toEqual({ ok: false, error: 'serialQuantity' });
      expect(plan({ tracking_type: 'serial' }, 'SN-1', null, '1')).toMatchObject({ ok: true, ops: [{ kind: 'record', entry: { identifier: 'SN-1', quantity: '1' } }] });
    });

    it('rejects a serial already recorded for the item or on a dispatch, but lets a correction keep its own', () => {
      const recorded = { tracking_type: 'serial' as const, tracking_entries: [{ identifier: 'SN-1', quantity: '1', expiration_date: null }] };
      expect(plan(recorded, 'sn-1', null)).toEqual({ ok: false, error: 'serialExists' });
      const dispatched = { tracking_type: 'serial' as const, pending_issues: [{ reference: 'SJ', quantity: '1', recipient: 'Clinic', direction: 'dispatch' as const, tracking_entries: [{ identifier: 'SN-9', quantity: '1' }] }] };
      expect(plan(dispatched as Partial<StockCountLine>, 'SN-9', null)).toEqual({ ok: false, error: 'serialExists' });
      expect(plan(recorded, 'SN-1', '2028-01-31', '1', { kind: 'lot', identifier: 'SN-1', expiration_date: null })).toMatchObject({
        ok: true, ops: [{ kind: 'tracking', entries: [{ identifier: 'SN-1', quantity: '1', expiration_date: '2028-01-31' }] }],
      });
    });
  });
});
