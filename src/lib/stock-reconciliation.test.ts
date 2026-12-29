import { describe, expect, it } from 'vitest';
import { calculateStockReconciliation } from './stock-reconciliation';
import { parseStockQuantity } from './stock-quantity';

const q = (value: string) => parseStockQuantity(value);
const calc = (expected: string | null, physical: string | null, dispatch = '0', receipt = '0') =>
  calculateStockReconciliation(expected === null ? null : q(expected), physical === null ? null : q(physical), q(dispatch), q(receipt));

describe('calculateStockReconciliation', () => {
  it.each([
    // Snapshot, Physical, Receipt, Dispatch -> Reconciled, variance, status (spec table)
    ['10', '13', '3', '0', '10', '0', 'reconciled_by_dispatch'],
    ['10', '13', '2', '0', '11', '1', 'surplus'],
    ['10', '8', '0', '2', '10', '0', 'reconciled_by_dispatch'],
    ['10', '8', '0', '1', '9', '-1', 'shortage'],
    ['10', '13', '0', '0', '13', '3', 'surplus'],
  ])('Snapshot %s, Physical %s, Receipt %s, Dispatch %s -> %s', (expected, physical, receipt, dispatch, reconciled, variance, status) => {
    expect(calc(expected, physical, dispatch, receipt)).toMatchObject({ proposed_reconciled_qty: reconciled, variance, quantity_status: status });
  });

  it('applies receipts and dispatches together', () => {
    expect(calc('10', '12', '3', '5')).toMatchObject({ proposed_dispatch_qty: '3', proposed_receipt_qty: '5', proposed_reconciled_qty: '10', variance: '0', quantity_status: 'reconciled_by_dispatch' });
    expect(calc('10', '12', '1', '4')).toMatchObject({ proposed_reconciled_qty: '9', variance: '-1', quantity_status: 'shortage' });
  });

  it('keeps fractional units exact', () => {
    expect(calc('1.5', '1.25', '0.5', '0.25')).toMatchObject({ proposed_reconciled_qty: '1.5', variance: '0', quantity_status: 'reconciled_by_dispatch' });
    expect(calc('0.3', '0.1', '0.2')).toMatchObject({ proposed_reconciled_qty: '0.3', variance: '0' });
    expect(calc('1', '0.999999')).toMatchObject({ variance: '-0.000001', quantity_status: 'shortage' });
  });

  it('matches an unchanged count without movements', () => {
    expect(calc('10', '10')).toMatchObject({ proposed_reconciled_qty: '10', variance: '0', quantity_status: 'matched' });
  });

  it('never infers an absent count', () => {
    expect(calc('10', null)).toMatchObject({ proposed_reconciled_qty: null, variance: null, quantity_status: 'missing_count' });
    expect(calc('10', null, '3')).toMatchObject({ proposed_reconciled_qty: null, quantity_status: 'missing_count' });
    // A receipt never satisfies a missing count.
    expect(calc('3', null, '0', '3')).toMatchObject({ proposed_reconciled_qty: null, quantity_status: 'missing_count' });
  });

  it('treats an uncounted item whose Snapshot is entirely dispatched as Fully Dispatched', () => {
    expect(calc('4', null, '4')).toMatchObject({ proposed_reconciled_qty: '4', variance: '0', quantity_status: 'fully_dispatched' });
    // A receipt disqualifies the exception, and a zero Snapshot is never Fully Dispatched.
    expect(calc('4', null, '4', '1')).toMatchObject({ proposed_reconciled_qty: null, quantity_status: 'missing_count' });
    expect(calc('0', null, '0')).toMatchObject({ proposed_reconciled_qty: null, quantity_status: 'missing_count' });
  });

  it('rejects receipts that exceed the physical count', () => {
    expect(calc('10', '2', '0', '3')).toMatchObject({ proposed_reconciled_qty: null, variance: null, quantity_status: 'missing_count' });
    expect(calc('0', '3', '0', '3')).toMatchObject({ proposed_reconciled_qty: '0', variance: '0' });
  });

  it('reports no status in Blind Mode', () => {
    expect(calc(null, '13', '0', '3')).toMatchObject({ proposed_reconciled_qty: '10', variance: null, quantity_status: null });
  });
});
