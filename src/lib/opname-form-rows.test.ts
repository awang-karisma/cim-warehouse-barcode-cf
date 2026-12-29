import { describe, expect, it } from 'vitest';
import { buildStokOpnameFormRows } from './opname-form-rows';
import { assessAllocation } from './stock-export-readiness';
import { calculateStockReconciliation } from './stock-reconciliation';
import { parseStockQuantity } from './stock-quantity';
import type { StockCountLine, StockCountPendingIssue, StockCountTrackingEntry } from '../types';

function movement(direction: 'receipt' | 'dispatch', quantity: string, party: string, tracking: StockCountTrackingEntry[] = []): StockCountPendingIssue {
  return { direction, reference: `${direction}-${party}`, quantity, recipient: party, approved_by: null, approved_at: null, notes: null, expiration_date: null, recorded_by: 'op', tracking_entries: tracking, arrival_date: direction === 'receipt' ? '2026-01-01' : null };
}

function line(input: { expected: string; counted: string | null; movements?: StockCountPendingIssue[]; tracking?: StockCountTrackingEntry[]; type?: StockCountLine['tracking_type']; notes?: string | null; expiration?: Array<{ expiration_date: string; quantity: string }> }): StockCountLine {
  const movements = input.movements ?? [];
  const dispatch = movements.filter(m => m.direction !== 'receipt').reduce((n, m) => n + parseStockQuantity(m.quantity), 0n);
  const receipt = movements.filter(m => m.direction === 'receipt').reduce((n, m) => n + parseStockQuantity(m.quantity), 0n);
  return {
    id: 1, item_code: '001', item_name: 'Item', unit: 'PCS', tracking_type: input.type ?? 'none', expiration_required: false,
    expiration_entries: input.expiration ?? [], item_notes: input.notes ?? null,
    expected_qty: input.expected, counted_qty: input.counted,
    ...calculateStockReconciliation(parseStockQuantity(input.expected), input.counted === null ? null : parseStockQuantity(input.counted), dispatch, receipt),
    tracking_entries: input.tracking ?? [], pending_issues: movements, accepted_result: null,
  };
}

function rows(...lines: StockCountLine[]) {
  return buildStokOpnameFormRows(lines, lines.map(item => assessAllocation(item, [], false)));
}

describe('Stok Opname Form rows from the verified result', () => {
  it.each([
    // Snapshot, physical, receipt, dispatch -> Fisik, status (spec table)
    ['10', '13', '3', '0', '10', 'SESUAI', ['3 dari PT. A']],
    ['10', '13', '2', '0', '13', 'TIDAK SESUAI', ['2 dari PT. A', 'Selisih +1 PCS']],
    ['10', '8', '0', '2', '10', 'SESUAI', ['2 dikirim ke Puskesmas A']],
    ['10', '8', '0', '1', '8', 'TIDAK SESUAI', ['1 dikirim ke Puskesmas A', 'Selisih -1 PCS']],
    ['10', '13', '0', '0', '13', 'TIDAK SESUAI', ['Selisih +3 PCS']],
  ])('Snapshot %s, physical %s, receipt %s, dispatch %s -> Fisik %s %s', (expected, counted, receipt, dispatch, fisik, status, keterangan) => {
    const movements = [
      ...(receipt !== '0' ? [movement('receipt', receipt, 'PT. A')] : []),
      ...(dispatch !== '0' ? [movement('dispatch', dispatch, 'Puskesmas A')] : []),
    ];
    const [row] = rows(line({ expected, counted, movements }));
    expect(row).toMatchObject({ no: 1, itemCode: '001', quantity: expected, unit: 'PCS', physicalQty: fisik, status, lot: '', expiredDate: '' });
    expect(row.keterangan?.split('\n')).toEqual(keterangan);
  });

  it('leaves an unresolved count and status blank and explains the gap', () => {
    const [row] = rows(line({ expected: '10', counted: null, movements: [movement('receipt', '3', 'PT. A')] }));
    expect(row).toMatchObject({ physicalQty: '', status: '' });
    expect(row.keterangan?.split('\n')).toEqual(['3 dari PT. A', 'Kuantitas rekonsiliasi belum diketahui']);
  });

  it('uses the Snapshot value for a Fully Dispatched item', () => {
    const [row] = rows(line({ expected: '4', counted: null, movements: [movement('dispatch', '4', 'RS B')] }));
    expect(row).toMatchObject({ physicalQty: '4', status: 'SESUAI', keterangan: '4 dikirim ke RS B' });
  });

  it('writes reconciled Lots with one date position per Lot', () => {
    const [row] = rows(line({
      expected: '10', counted: '13', type: 'lot', movements: [movement('receipt', '3', 'PT. A')],
      tracking: [{ identifier: 'A', quantity: '13', expiration_date: '2027-01-31' }],
    }));
    expect(row).toMatchObject({ physicalQty: '10', status: 'SESUAI', lot: 'A (10)', expiredDate: '2027-01-31 (10)' });

    const [mixed] = rows(line({
      expected: '10', counted: '10', type: 'lot',
      tracking: [{ identifier: 'lot1', quantity: '2', expiration_date: '2027-01-31' }, { identifier: 'lot2', quantity: '3', expiration_date: null }, { identifier: 'lot3', quantity: '5', expiration_date: '2027-01-31' }],
    }));
    expect(mixed).toMatchObject({ lot: 'lot1 (2);lot2 (3);lot3 (5)', expiredDate: '2027-01-31 (2);- (3);2027-01-31 (5)' });
  });

  it('adds dispatched Lots to the result', () => {
    const [row] = rows(line({
      expected: '10', counted: '8', type: 'lot',
      tracking: [{ identifier: 'A', quantity: '8', expiration_date: null }],
      movements: [movement('dispatch', '2', 'RS B', [{ identifier: 'B', quantity: '2', expiration_date: '2027-06-30' }])],
    }));
    expect(row).toMatchObject({ physicalQty: '10', status: 'SESUAI', lot: 'A (8);B (2)', expiredDate: '- (8);2027-06-30 (2)' });
  });

  it('writes serials and aligned dates without counts', () => {
    const [row] = rows(line({
      expected: '2', counted: '2', type: 'serial',
      tracking: [{ identifier: 'SN1', quantity: '1', expiration_date: '2027-01-31' }, { identifier: 'SN2', quantity: '1', expiration_date: null }],
    }));
    expect(row).toMatchObject({ lot: 'SN1;SN2', expiredDate: '2027-01-31;-' });
  });

  it('leaves dates blank when no entry has one and lists tracking issues in Keterangan', () => {
    const [row] = rows(line({ expected: '5', counted: '5', type: 'lot', tracking: [{ identifier: 'A', quantity: '3', expiration_date: null }] }));
    expect(row).toMatchObject({ physicalQty: '5', status: 'SESUAI', lot: 'A (3)', expiredDate: '' });
    expect(row.keterangan).toBe('Nomor fisik belum mencakup seluruh kuantitas fisik\nNomor aktual belum mencakup seluruh kuantitas rekonsiliasi');
  });

  it('writes untracked Expiration Dates with counts and operator notes in Catatan', () => {
    const [row] = rows(line({ expected: '5', counted: '5', notes: 'Rak 3', expiration: [{ expiration_date: '2027-01-31', quantity: '5' }] }));
    expect(row).toMatchObject({ expiredDate: '2027-01-31 (5)', lot: '', keterangan: '', catatan: 'Rak 3', trackingType: 'none' });
  });

  it('never writes a dash as an identifier', () => {
    const [row] = rows(line({ expected: '2', counted: '2', type: 'lot', tracking: [{ identifier: 'A', quantity: '2', expiration_date: null }], movements: [movement('dispatch', '1', 'RS B')] }));
    expect(row.lot?.split(';').map(part => part.replace(/ \(.*\)$/, ''))).not.toContain('-');
  });

  it('keeps an accepted Session Replacement result without new discrepancy text', () => {
    const accepted = { ...line({ expected: '10', counted: '13', movements: [movement('receipt', '2', 'PT. A')] }), proposed_reconciled_qty: '13', variance: '0', quantity_status: 'accepted' as const,
      accepted_result: { quantity: '13', status: 'SESUAI' as const, keterangan: 'Selisih diterima', revision: 2, actor: 'op', accepted_at: null, snapshot_difference: '3' } };
    const [row] = rows(accepted);
    expect(row).toMatchObject({ physicalQty: '13', status: 'SESUAI', keterangan: 'Selisih diterima' });
  });
});
