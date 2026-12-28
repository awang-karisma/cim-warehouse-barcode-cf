import { describe, expect, it } from 'vitest';
import { assessAllocation, type ReferenceGroup } from './stock-export-readiness';
import { calculateStockReconciliation } from './stock-reconciliation';
import { parseStockQuantity } from './stock-quantity';
import type { StockCountLine, StockCountPendingIssue, StockCountTrackingEntry } from '../types';

const entry = (identifier: string, quantity: string, expiration_date: string | null = null): StockCountTrackingEntry => ({ identifier, quantity, expiration_date });
const movement = (direction: 'receipt' | 'dispatch', reference: string, quantity: string, tracking: StockCountTrackingEntry[] = [], expiration_date: string | null = null): StockCountPendingIssue => ({
  direction, reference, quantity, recipient: 'Party', approved_by: null, approved_at: null, notes: null, expiration_date, recorded_by: 'op', tracking_entries: tracking, arrival_date: direction === 'receipt' ? '2026-01-01' : null,
});

function line(expected: string, counted: string | null, tracking: StockCountTrackingEntry[], movements: StockCountPendingIssue[] = [], type: 'lot' | 'serial' = 'lot'): StockCountLine {
  const sum = (direction: string) => movements.filter(m => (m.direction ?? 'dispatch') === direction).reduce((n, m) => n + parseStockQuantity(m.quantity), 0n);
  return {
    id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: type, expiration_required: false, expiration_entries: [],
    expected_qty: expected, counted_qty: counted,
    ...calculateStockReconciliation(parseStockQuantity(expected), counted === null ? null : parseStockQuantity(counted), sum('dispatch'), sum('receipt')),
    tracking_entries: tracking, pending_issues: movements,
  };
}
const reference = (...entries: StockCountTrackingEntry[]): ReferenceGroup[] => [{ itemCode: 'ITEM', sourceFilename: 'ref.xlsx', entries }];

describe('Tracking Reference allocation suggestions', () => {
  it('suggests the unique outgoing difference: reference A×6, B×4; physical A×6, B×2; dispatch 2 -> B×2', () => {
    const result = assessAllocation(line('10', '8', [entry('A', '6'), entry('B', '2')], [movement('dispatch', 'SJ-1', '2')]), reference(entry('A', '6'), entry('B', '4', '2027-06-30')), false);
    expect(result.suggestions).toEqual([{ reference: 'SJ-1', direction: 'dispatch', entries: [entry('B', '2', '2027-06-30')] }]);
    expect(result.warnings).toContain('Suggested from the Tracking Reference: B × 2. Record these outgoing units on SJ-1 to confirm');
    // Nothing is applied until staff confirm it by recording the units.
    expect(result.blockers).toContain('Dispatch identifiers incomplete: SJ-1');
    expect(result.allocations.map(({ identifier, quantity }) => [identifier, quantity])).toEqual([['A', '6'], ['B', '2']]);
  });

  it('accepts the suggestion once it is recorded on the dispatch', () => {
    const result = assessAllocation(line('10', '8', [entry('A', '6'), entry('B', '2')], [movement('dispatch', 'SJ-1', '2', [entry('B', '2')])]), reference(entry('A', '6'), entry('B', '4')), false);
    expect(result).toMatchObject({ blockers: [], suggestions: [] });
    expect(result.allocations.map(({ identifier, quantity }) => [identifier, quantity])).toEqual([['A', '6'], ['B', '4']]);
  });

  it('suggests incoming Lots for a receipt across several physical Lots', () => {
    const result = assessAllocation(line('10', '13', [entry('A', '8', '2027-01-31'), entry('B', '5')], [movement('receipt', 'IN-1', '3')]), reference(entry('A', '6'), entry('B', '4')), false);
    expect(result.suggestions).toEqual([{ reference: 'IN-1', direction: 'receipt', entries: [entry('A', '2', '2027-01-31'), entry('B', '1')] }]);
    expect(result.warnings).toContain('Suggested from the Tracking Reference: A × 2, B × 1. Record these incoming units on IN-1 to confirm');
    expect(result.blockers).toContain('Choose incoming Lots or serials for IN-1, or confirm the matching Tracking Reference');
  });

  it('resolves a single physical Lot directly without a suggestion', () => {
    const result = assessAllocation(line('10', '13', [entry('A', '13')], [movement('receipt', 'IN-1', '3')]), reference(entry('A', '10')), false);
    expect(result).toMatchObject({ blockers: [], suggestions: [] });
    expect(result.allocations.map(({ identifier, quantity }) => [identifier, quantity])).toEqual([['A', '10']]);
  });

  it('suggests serials that left the warehouse', () => {
    const result = assessAllocation(line('3', '2', [entry('SN1', '1'), entry('SN3', '1')], [movement('dispatch', 'SJ-1', '1')], 'serial'), reference(entry('SN1', '1'), entry('SN2', '1'), entry('SN3', '1')), false);
    expect(result.suggestions).toEqual([{ reference: 'SJ-1', direction: 'dispatch', entries: [entry('SN2', '1')] }]);
  });

  it('asks staff to allocate when the difference is not unique', () => {
    // Two dispatches share the difference: the split between them is unknown.
    const split = assessAllocation(line('10', '8', [entry('A', '5'), entry('B', '3')], [movement('dispatch', 'SJ-1', '1'), movement('dispatch', 'SJ-2', '1')]), reference(entry('A', '6'), entry('B', '4')), false);
    expect(split.suggestions).toEqual([]);
    expect(split.blockers).toContain('Allocate the missing 2 pcs on SJ-1, SJ-2: the Tracking Reference does not identify a unique difference');
    // The reference does not explain the dispatched quantity.
    const mismatch = assessAllocation(line('10', '8', [entry('A', '7'), entry('B', '1')], [movement('dispatch', 'SJ-1', '2')]), reference(entry('A', '6'), entry('B', '4')), false);
    expect(mismatch.suggestions).toEqual([]);
    expect(mismatch.blockers).toContain('Allocate the missing 2 pcs on SJ-1: the Tracking Reference does not identify a unique difference');
    // Incoming and outgoing units together are ambiguous.
    const mixed = assessAllocation(line('10', '10', [entry('A', '6'), entry('B', '4')], [movement('dispatch', 'SJ-1', '1'), movement('receipt', 'IN-1', '1')]), reference(entry('A', '6'), entry('B', '4')), false);
    expect(mixed.suggestions).toEqual([]);
    expect(mixed.blockers).toContain('Allocate the missing 2 pcs on SJ-1, IN-1: the Tracking Reference does not identify a unique difference');
  });

  it('makes no suggestion from an incompatible, missing or ambiguous reference', () => {
    const item = line('10', '8', [entry('A', '6'), entry('B', '2')], [movement('dispatch', 'SJ-1', '2')]);
    expect(assessAllocation(item, reference(entry('A', '6'), entry('B', '4')), false, { referenceCompatible: false }).suggestions).toEqual([]);
    expect(assessAllocation(item, [], false).suggestions).toEqual([]);
    expect(assessAllocation(item, [...reference(entry('A', '6'), entry('B', '4')), ...reference(entry('B', '4'))], false).suggestions).toEqual([]);
    expect(assessAllocation(item, reference(entry('-', '6'), entry('B', '4')), false).suggestions).toEqual([]);
  });
});

describe('receipt edge cases', () => {
  it('blocks an incoming identifier that was not physically counted', () => {
    const result = assessAllocation(line('10', '13', [entry('A', '13')], [movement('receipt', 'IN-1', '3', [entry('Z', '3')])]), [], false);
    expect(result.blockers).toContain('Check incoming identifier Z against the physical count: IN-1');
  });

  it('blocks more incoming units than were counted under a Lot', () => {
    const result = assessAllocation(line('10', '13', [entry('A', '2'), entry('B', '11')], [movement('receipt', 'IN-1', '3', [entry('A', '3')])]), [], false);
    expect(result.blockers).toContain('Check incoming identifier A against the physical count: IN-1');
  });

  it('subtracts incoming Lots across several Lots', () => {
    const result = assessAllocation(line('10', '13', [entry('A', '8'), entry('B', '5')], [movement('receipt', 'IN-1', '3', [entry('A', '2'), entry('B', '1')])]), [], false);
    expect(result.blockers).toEqual([]);
    expect(result.allocations.map(({ identifier, quantity }) => [identifier, quantity])).toEqual([['A', '6'], ['B', '4']]);
  });

  it('subtracts an incoming serial and drops it from the result', () => {
    const result = assessAllocation(line('1', '2', [entry('SN1', '1'), entry('SN2', '1')], [movement('receipt', 'IN-1', '1', [entry('SN2', '1')])], 'serial'), [], false);
    expect(result.blockers).toEqual([]);
    expect(result.allocations.map(({ identifier }) => identifier)).toEqual(['SN1']);
  });

  it('rejects a duplicate serial between physical and dispatched units', () => {
    const result = assessAllocation(line('2', '1', [entry('SN1', '1')], [movement('dispatch', 'SJ-1', '1', [entry('SN1', '1')])], 'serial'), [], false);
    expect(result.blockers).toContain('Conflicting actual allocation: SN1');
  });

  it('blocks an incoming Lot with a conflicting Expiration Date', () => {
    const result = assessAllocation(line('10', '13', [entry('A', '13', '2027-01-31')], [movement('receipt', 'IN-1', '3', [entry('A', '3', '2028-01-31')])]), [], false);
    expect(result.blockers).toContain('Check incoming identifier A against the physical count: IN-1');
  });

  it('never writes a dash identifier into the result', () => {
    const result = assessAllocation(line('10', '13', [entry('-', '13')], [movement('receipt', 'IN-1', '3')]), [], false);
    expect(result.blockers).toContain('Invalid identifier allocation: -');
  });

  it('leaves a zero result without identifiers', () => {
    const result = assessAllocation(line('0', '3', [entry('A', '3')], [movement('receipt', 'IN-1', '3')]), [], false);
    expect(result).toMatchObject({ blockers: [], allocations: [] });
  });
});
