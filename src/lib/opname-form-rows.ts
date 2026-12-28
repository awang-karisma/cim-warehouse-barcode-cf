import type { StokOpnameFormRow } from './opname-form';
import { localizeStockMessage } from './readiness-messages';
import type { AllocationReadiness } from './stock-export-readiness';
import type { StockCountLine, StockCountTrackingEntry } from '../types';

/** The blocker repeated by the `Selisih` line; it is not written twice. */
const UNRESOLVED_DIFFERENCE = /^Unresolved difference /;

function movementLine(issue: StockCountLine['pending_issues'][number]): string {
  const party = issue.recipient?.trim() || issue.reference;
  return issue.direction === 'receipt' ? `${issue.quantity} dari ${party}` : `${issue.quantity} dikirim ke ${party}`;
}

function signed(variance: string): string {
  return variance.startsWith('-') ? variance : `+${variance}`;
}

function lotText(entries: StockCountTrackingEntry[]): string {
  return entries.map(entry => `${entry.identifier} (${entry.quantity})`).join(';');
}

function datesText(entries: StockCountTrackingEntry[], counted: boolean): string {
  if (!entries.some(entry => entry.expiration_date)) return '';
  return entries.map(entry => counted ? `${entry.expiration_date ?? '-'} (${entry.quantity})` : entry.expiration_date ?? '-').join(';');
}

/**
 * Builds the Stok Opname Form rows from the server's final result: a fully
 * explained difference shows the Snapshot value in `Fisik`, an unexplained one
 * the actual count, and an unresolved one stays blank.
 */
export function buildStokOpnameFormRows(lines: readonly StockCountLine[], readiness: readonly AllocationReadiness[]): StokOpnameFormRow[] {
  return lines.map((line, index) => {
    const assessed = readiness.find(item => item.line_id === line.id) ?? readiness[index];
    const accepted = line.accepted_result;
    const explained = !!accepted || line.variance === '0';
    const physicalQty = accepted ? accepted.quantity : explained ? line.expected_qty ?? '' : line.counted_qty ?? '';
    const status = explained ? 'SESUAI' : line.variance === null ? '' : 'TIDAK SESUAI';
    const allocations = assessed?.allocations.map(({ identifier, quantity, expiration_date }) => ({ identifier, quantity, expiration_date })) ?? [];
    // An explained result uses the reconciled allocation; otherwise `Fisik` is the actual count and so are its identifiers.
    const tracking = accepted ? line.tracking_entries
      : explained && (allocations.length || line.pending_issues.length) ? allocations
        : line.tracking_entries;
    const usable = tracking.filter(entry => entry.identifier.trim() && entry.identifier.trim() !== '-');
    let lot = '';
    let expiredDate = '';
    if (line.tracking_type === 'lot') { lot = lotText(usable); expiredDate = datesText(usable, true); }
    else if (line.tracking_type === 'serial') { lot = usable.map(entry => entry.identifier).join(';'); expiredDate = datesText(usable, false); }
    else if (line.tracking_type === 'none') expiredDate = (line.expiration_entries ?? []).map(entry => `${entry.expiration_date} (${entry.quantity})`).join(';');
    const keterangan = accepted ? accepted.keterangan ?? '' : [
      ...line.pending_issues.map(movementLine),
      ...(line.variance !== null && line.variance !== '0' ? [`Selisih ${signed(line.variance)} ${line.unit}`] : []),
      ...(assessed?.blockers ?? []).filter(message => !UNRESOLVED_DIFFERENCE.test(message)).map(message => localizeStockMessage(message, 'id')),
    ].join('\n');
    return {
      no: index + 1,
      itemName: line.item_name,
      itemCode: line.item_code,
      quantity: line.expected_qty ?? '',
      unit: line.unit,
      physicalQty,
      status,
      expiredDate,
      lot,
      keterangan,
      catatan: line.item_notes ?? '',
      trackingType: line.tracking_type,
    };
  });
}
