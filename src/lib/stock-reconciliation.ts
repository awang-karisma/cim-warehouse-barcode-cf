import { formatStockQuantity } from './stock-quantity';

export type QuantityStatus = 'matched' | 'reconciled_by_dispatch' | 'fully_dispatched' | 'shortage' | 'surplus' | 'missing_count';

/** Proposed quantities only: receipt evidence has not been independently verified. */
export function calculateStockReconciliation(expected: bigint | null, physical: bigint | null, dispatch: bigint, receipt = 0n) {
  const fullyDispatched = physical === null && expected !== null && expected > 0n && dispatch === expected && receipt === 0n;
  const reconciled = physical !== null && receipt <= physical ? physical + dispatch - receipt : fullyDispatched ? dispatch : null;
  const variance = reconciled !== null && expected !== null ? reconciled - expected : null;
  const status: QuantityStatus | null = expected === null ? null : reconciled === null ? 'missing_count' : fullyDispatched ? 'fully_dispatched' : variance! < 0n ? 'shortage' : variance! > 0n ? 'surplus' : dispatch > 0n || receipt > 0n ? 'reconciled_by_dispatch' : 'matched';
  return {
    proposed_dispatch_qty: formatStockQuantity(dispatch),
    proposed_receipt_qty: formatStockQuantity(receipt),
    proposed_reconciled_qty: reconciled === null ? null : formatStockQuantity(reconciled),
    variance: variance === null ? null : formatStockQuantity(variance),
    quantity_status: status,
  };
}
