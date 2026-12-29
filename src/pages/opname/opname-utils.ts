import {
  formatStockQuantity,
  parseStockQuantity,
} from '~/lib/stock-quantity';
import type { StockCountLine } from '~/types';

const tokenKey = (id: number) => `opname_lock_token_${id}`;

export function readToken(id: number): string {
  if (typeof sessionStorage === 'undefined') return '';
  return sessionStorage.getItem(tokenKey(id)) ?? '';
}

export function saveToken(id: number, token: string): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.setItem(tokenKey(id), token);
}

export function clearToken(id: number): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.removeItem(tokenKey(id));
}

export function sumPendingMicros(line: StockCountLine): bigint {
  return (line.pending_issues ?? []).reduce((sum, issue) => {
    try {
      const quantity = parseStockQuantity(issue.quantity);
      return sum + (issue.direction === 'receipt' ? -quantity : quantity);
    } catch {
      return sum;
    }
  }, 0n);
}

export function sumTrackingMicros(line: StockCountLine): bigint {
  return (line.tracking_entries ?? []).reduce((sum, entry) => {
    try {
      return sum + parseStockQuantity(entry.quantity);
    } catch {
      return sum;
    }
  }, 0n);
}

export function formatExportTotal(line: StockCountLine): string {
  if (line.counted_qty === null) return '—';
  try {
    return formatStockQuantity(
      parseStockQuantity(line.counted_qty) + sumPendingMicros(line),
    );
  } catch {
    return '—';
  }
}

export type LineReadinessStatus =
  | 'ready'
  | 'missing_count'
  | 'needs_tracking'
  | 'qty_mismatch'
  /** Lot or Serial Numbers recorded on a line whose Tracking Type is None. */
  | 'tracking_mismatch'
  | 'missing_expiration'
  | 'none_tracked'
  | 'pending_tracking'
  | 'unclassified';

export interface LineReadiness {
  status: LineReadinessStatus;
  needsAttention: boolean;
  physicalQty: string;
  assignedQty: string;
  pendingQty: string;
  exportTotal: string;
  remainingMicros: bigint;
}

export function getLineReadiness(line: StockCountLine): LineReadiness {
  const pendingMicros = sumPendingMicros(line);
  const trackingMicros = sumTrackingMicros(line);
  const pendingQty = formatStockQuantity(pendingMicros);
  const assignedQty = formatStockQuantity(trackingMicros);

  if (line.counted_qty === null) {
    const fullyDispatched = line.quantity_status === 'fully_dispatched';
    return {
      status: !fullyDispatched ? 'missing_count' : line.tracking_type === 'unknown' ? 'unclassified' : line.tracking_type === 'none' ? 'none_tracked' : 'pending_tracking',
      needsAttention: !fullyDispatched || line.tracking_type !== 'none',
      physicalQty: '—',
      assignedQty,
      pendingQty,
      exportTotal: fullyDispatched ? line.proposed_reconciled_qty ?? '—' : '—',
      remainingMicros: 0n,
    };
  }

  let physicalMicros = 0n;
  try {
    physicalMicros = parseStockQuantity(line.counted_qty);
  } catch {
    return {
      status: 'missing_count',
      needsAttention: true,
      physicalQty: line.counted_qty,
      assignedQty,
      pendingQty,
      exportTotal: '—',
      remainingMicros: 0n,
    };
  }

  const physicalQty = formatStockQuantity(physicalMicros);
  const exportTotal = formatStockQuantity(physicalMicros + pendingMicros);
  const remainingMicros = physicalMicros - trackingMicros;

  const datedMicros = (line.expiration_entries ?? []).reduce((total, entry) => total + parseStockQuantity(entry.quantity), 0n);
  const missingExpiration = line.expiration_required === true && physicalMicros > 0n &&
    (line.tracking_type === 'none' || line.tracking_type === 'unknown'
      ? datedMicros !== physicalMicros
      : (line.tracking_entries ?? []).length === 0 || line.tracking_entries.some((entry) => !entry.expiration_date));
  if (line.tracking_type === 'unknown') {
    const hasData = physicalMicros !== 0n || pendingMicros !== 0n || (line.tracking_entries ?? []).length > 0;
    return {
      status: hasData ? 'needs_tracking' : 'unclassified',
      needsAttention: true,
      physicalQty,
      assignedQty,
      pendingQty,
      exportTotal,
      remainingMicros,
    };
  }

  if (line.tracking_type === 'none' && (line.tracking_entries ?? []).length > 0) {
    return { status: 'tracking_mismatch', needsAttention: true, physicalQty, assignedQty, pendingQty, exportTotal, remainingMicros: 0n };
  }

  if (missingExpiration) {
    return { status: 'missing_expiration', needsAttention: true, physicalQty, assignedQty, pendingQty, exportTotal, remainingMicros };
  }

  if (line.tracking_type === 'none') {
    return {
      status: 'none_tracked',
      needsAttention: false,
      physicalQty,
      assignedQty,
      pendingQty,
      exportTotal,
      remainingMicros: 0n,
    };
  }
  if (pendingMicros > 0n) {
    return { status: 'pending_tracking', needsAttention: true, physicalQty, assignedQty, pendingQty, exportTotal, remainingMicros };
  }


  if (trackingMicros !== physicalMicros) {
    return {
      status: 'qty_mismatch',
      needsAttention: true,
      physicalQty,
      assignedQty,
      pendingQty,
      exportTotal,
      remainingMicros,
    };
  }

  return {
    status: 'ready',
    needsAttention: false,
    physicalQty,
    assignedQty,
    pendingQty,
    exportTotal,
    remainingMicros: 0n,
  };
}

export function parsePairLines(
  text: string,
  pairFormatError: string,
): Array<[string, string]> {
  return text
    .split('\n')
    .filter((row) => row.trim().length > 0)
    .map((row) => {
      const comma = row.lastIndexOf(',');
      if (comma < 0) throw new Error(pairFormatError);
      return [row.slice(0, comma).trim(), row.slice(comma + 1).trim()];
    });
}
