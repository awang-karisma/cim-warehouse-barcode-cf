import { formatStockQuantity, MAX_STOCK_MICROS, MIN_STOCK_MICROS, parseStockQuantity, stockCodeKey, STOCK_MICRO_SCALE } from './stock-quantity';
import type { StockCountLine, StockCountTrackingEntry } from '../types';

export interface ReferenceGroup {
  itemCode: string | null;
  sourceFilename: string;
  entries: StockCountTrackingEntry[];
}

export interface AllocationReadiness {
  line_id: number;
  item_code: string;
  item_name: string;
  reference_total: string | null;
  reference_confirmed: boolean;
  allocations: Array<StockCountTrackingEntry & { provenance: 'actual' | 'reference' }>;
  /** Movement identifiers implied by a unique Tracking Reference difference; applied only when staff record them. */
  suggestions?: AllocationSuggestion[];
  blockers: string[];
  warnings: string[];
}

export interface AllocationSuggestion {
  reference: string;
  direction: 'receipt' | 'dispatch';
  entries: StockCountTrackingEntry[];
}

export interface AssessAllocationOptions {
  /** False when the Tracking Reference's warehouse, cutoff, unit or item identity does not match the session. */
  referenceCompatible?: boolean;
}

export interface StockExportReadiness {
  revision: number;
  verified_revision: number | null;
  snapshot_nonce: string;
  ready: boolean;
  lines: Array<AllocationReadiness & { confirmed_by: string | null; confirmed_at: string | null }>;
}

/** Evaluates current evidence without changing observations or inventing allocations. */
export function assessAllocation(line: StockCountLine, groups: ReferenceGroup[], confirmed: boolean, options: AssessAllocationOptions = {}): AllocationReadiness {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const relevant = groups.filter(group => group.itemCode !== null && stockCodeKey(group.itemCode) === stockCodeKey(line.item_code));
  const refs = relevant.length === 1 ? relevant[0].entries : [];
  const referenceHasIdentifiers = relevant.some(group => group.entries.length > 0);
  const suggestions: AllocationSuggestion[] = [];
  const result: AllocationReadiness = { line_id: line.id, item_code: line.item_code, item_name: line.item_name, reference_total: null, reference_confirmed: confirmed, allocations: [], suggestions, blockers, warnings };
  const validate = (value: unknown, label: string, detail?: string): bigint | null => {
    if (typeof value === 'string') {
      try { return parseStockQuantity(value); } catch { /* Report persisted invalid data below. */ }
    }
    blockers.push(`${label} quantity is invalid or out of range${detail ? `: ${detail}` : ''}`);
    return null;
  };
  if (line.expected_qty !== null) validate(line.expected_qty, 'Snapshot');
  if (line.counted_qty !== null) validate(line.counted_qty, 'Physical');
  const qty = line.proposed_reconciled_qty == null ? null : validate(line.proposed_reconciled_qty, 'Reconciled');
  for (const entry of line.tracking_entries) validate(entry.quantity, 'Physical identifier', entry.identifier);
  for (const entry of line.expiration_entries ?? []) validate(entry.quantity, 'Physical expiration', entry.expiration_date);
  for (const issue of line.pending_issues) {
    validate(issue.quantity, 'Dispatch', issue.reference);
    for (const entry of issue.tracking_entries) validate(entry.quantity, 'Dispatch identifier', `${issue.reference} / ${entry.identifier}`);
  }
  let referenceTotal = 0n;
  for (const entry of refs) {
    const quantity = validate(entry.quantity, 'Reference', entry.identifier);
    if (quantity !== null) referenceTotal += quantity;
  }
  if (referenceTotal > MAX_STOCK_MICROS || referenceTotal < MIN_STOCK_MICROS) blockers.push('Tracking Reference total is out of range');
  if (blockers.length) return result;
  result.reference_total = relevant.length === 1 ? formatStockQuantity(referenceTotal) : null;
  if (qty === null) blockers.push('Reconciled Quantity is unresolved');
  if (line.tracking_type === 'unknown') blockers.push('Tracking Type is unclassified');
  if (line.expiration_required == null) blockers.push('Expiration requirement is unclassified');
  const physical = line.tracking_entries;
  const receipts = line.pending_issues.filter(issue => issue.direction === 'receipt');
  const dispatched = line.pending_issues.filter(issue => issue.direction !== 'receipt').flatMap(issue => issue.tracking_entries.map(entry => ({ ...entry, expiration_date: entry.expiration_date ?? issue.expiration_date })));
  const actual = [...physical, ...dispatched];
  const seen = new Map<string, { identifier: string; quantity: bigint; expiration_date: string | null }>();
  for (const entry of actual) {
    const key = stockCodeKey(entry.identifier);
    const quantity = parseStockQuantity(entry.quantity);
    if (!entry.identifier.trim() || entry.identifier.trim() === '-' || entry.identifier.includes(';') || quantity <= 0n || (line.tracking_type === 'serial' && quantity !== STOCK_MICRO_SCALE)) blockers.push(`Invalid identifier allocation: ${entry.identifier}`);
    const previous = seen.get(key);
    if (previous && (line.tracking_type === 'serial' || (previous.expiration_date && entry.expiration_date && previous.expiration_date !== entry.expiration_date))) blockers.push(`Conflicting actual allocation: ${entry.identifier}`);
    seen.set(key, { identifier: entry.identifier, quantity: (previous?.quantity ?? 0n) + quantity, expiration_date: previous?.expiration_date ?? entry.expiration_date ?? null });
  }
  const physicalKeys = new Set(physical.map(entry => stockCodeKey(entry.identifier)));
  const missingReceipts: Array<{ reference: string; quantity: bigint }> = [];
  for (const issue of receipts) {
    const amount = parseStockQuantity(issue.quantity);
    const entries = issue.tracking_entries.length === 0 && physical.length === 1 && line.tracking_type === 'lot'
      ? [{ ...physical[0], quantity: issue.quantity }] : issue.tracking_entries;
    let allocated = 0n;
    for (const entry of entries) {
      const key = stockCodeKey(entry.identifier);
      const current = seen.get(key);
      const quantity = parseStockQuantity(entry.quantity);
      if (!physicalKeys.has(key) || !current || quantity <= 0n || quantity > current.quantity || (entry.expiration_date && current.expiration_date && entry.expiration_date !== current.expiration_date)) {
        blockers.push(`Check incoming identifier ${entry.identifier} against the physical count: ${issue.reference}`);
        continue;
      }
      current.quantity -= quantity;
      allocated += quantity;
    }
    if (line.tracking_type !== 'none' && allocated !== amount && !confirmed) blockers.push(`Choose incoming Lots or serials for ${issue.reference}, or confirm the matching Tracking Reference`);
    if (allocated < amount) missingReceipts.push({ reference: issue.reference, quantity: amount - allocated });
  }
  for (const [key, entry] of seen) if (!entry.quantity) seen.delete(key);
  if (line.tracking_type !== 'none' && line.expiration_required && (physical.some(entry => !entry.expiration_date) || (line.counted_qty !== null && physical.reduce((n, entry) => n + (entry.expiration_date ? parseStockQuantity(entry.quantity) : 0n), 0n) !== parseStockQuantity(line.counted_qty)))) blockers.push('Physical Expiration Date is missing');
  if (line.counted_qty !== null && physical.reduce((n, entry) => n + parseStockQuantity(entry.quantity), 0n) > parseStockQuantity(line.counted_qty)) blockers.push('Physical identifiers exceed Physical Quantity');
  for (const issue of line.pending_issues) if (issue.tracking_entries.reduce((n, entry) => n + parseStockQuantity(entry.quantity), 0n) > parseStockQuantity(issue.quantity)) blockers.push(`Dispatch identifiers exceed quantity: ${issue.reference}`);
  for (const issue of line.pending_issues) if (issue.expiration_date && issue.tracking_entries.some(entry => entry.expiration_date && entry.expiration_date !== issue.expiration_date)) blockers.push(`Dispatch Expiration Date conflicts: ${issue.reference}`);
  if (line.tracking_type === 'none') {
    if (actual.length || referenceHasIdentifiers || receipts.some(issue => issue.tracking_entries.length)) blockers.push('Tracking identifiers conflict with None');
    if (line.expiration_required && line.counted_qty !== null && (line.expiration_entries ?? []).reduce((n, entry) => n + parseStockQuantity(entry.quantity), 0n) !== parseStockQuantity(line.counted_qty)) blockers.push('Physical Expiration Date is missing');
    return result;
  }
  if (line.tracking_type === 'unknown') return result;
  const referenceMap = new Map<string, StockCountTrackingEntry>();
  let invalidRef = relevant.length !== 1 || refs.length === 0;
  for (const entry of refs) {
    const key = stockCodeKey(entry.identifier);
    const q = parseStockQuantity(entry.quantity);
    if (!entry.identifier.trim() || entry.identifier.trim() === '-' || entry.identifier.includes(';') || referenceMap.has(key) || q <= 0n || (line.tracking_type === 'serial' && q !== STOCK_MICRO_SCALE)) invalidRef = true;
    referenceMap.set(key, entry);
  }
  for (const entry of physical) {
    const ref = referenceMap.get(stockCodeKey(entry.identifier));
    if (!ref) warnings.push(`New identifier: ${entry.identifier}`);
    else if (entry.expiration_date && ref.expiration_date && entry.expiration_date !== ref.expiration_date) warnings.push(`Expiration Date differs: ${entry.identifier}`);
    else if (entry.expiration_date && !ref.expiration_date) warnings.push(`Reference Expiration Date missing: ${entry.identifier}`);
  }
  if (confirmed) {
    if (receipts.length) {
      const differences = new Map<string, bigint>();
      for (const [key, entry] of seen) differences.set(key, entry.quantity);
      for (const [key, entry] of referenceMap) differences.set(key, (differences.get(key) ?? 0n) - parseStockQuantity(entry.quantity));
      if ([...differences].some(([key, amount]) => amount < 0n || (amount > 0n && !physicalKeys.has(key))) ||
        line.pending_issues.some(issue => issue.direction !== 'receipt' && issue.tracking_entries.reduce((total, entry) => total + parseStockQuantity(entry.quantity), 0n) !== parseStockQuantity(issue.quantity))) {
        blockers.push('Allocate incoming and outgoing units separately before confirming the Tracking Reference');
      }
    }
    if (invalidRef || qty === null || parseStockQuantity(result.reference_total ?? '0') !== qty || (line.expected_qty !== null && parseStockQuantity(result.reference_total ?? '0') !== parseStockQuantity(line.expected_qty))) blockers.push('Tracking Reference is missing, ambiguous or has an inconsistent total');
    for (const [key, entry] of seen) {
      const ref = referenceMap.get(key);
      if ((!receipts.length && (!ref || entry.quantity > parseStockQuantity(ref.quantity))) || (entry.expiration_date && ref?.expiration_date && entry.expiration_date !== ref.expiration_date)) blockers.push(`Tracking Reference contradicts actual allocation: ${entry.identifier}`);
    }
    const datedEvidence = new Map<string, bigint>();
    for (const entry of physical) if (!receipts.length && entry.expiration_date) datedEvidence.set(entry.expiration_date, (datedEvidence.get(entry.expiration_date) ?? 0n) + parseStockQuantity(entry.quantity));
    for (const issue of line.pending_issues) {
      if (issue.direction === 'receipt') continue;
      if (issue.expiration_date) datedEvidence.set(issue.expiration_date, (datedEvidence.get(issue.expiration_date) ?? 0n) + parseStockQuantity(issue.quantity));
      else for (const entry of issue.tracking_entries) if (entry.expiration_date) datedEvidence.set(entry.expiration_date, (datedEvidence.get(entry.expiration_date) ?? 0n) + parseStockQuantity(entry.quantity));
    }
    if (datedEvidence.size) {
      const referenceDates = new Map<string, bigint>();
      let missingDate = false;
      for (const entry of refs) {
        if (!entry.expiration_date) { missingDate = true; continue; }
        referenceDates.set(entry.expiration_date, (referenceDates.get(entry.expiration_date) ?? 0n) + parseStockQuantity(entry.quantity));
      }
      if (missingDate) blockers.push('Reference Expiration Dates are insufficient to compare documented dates');
      for (const [date, amount] of datedEvidence) {
        if (amount > (referenceDates.get(date) ?? 0n)) blockers.push(`Tracking Reference contradicts documented Expiration Date: ${date}`);
      }
    }
    if (blockers.length === 0) result.allocations = refs.map(entry => ({ ...entry, provenance: 'reference' }));
  } else {
    const physicalTotal = physical.reduce((n, entry) => n + parseStockQuantity(entry.quantity), 0n);
    if (line.counted_qty !== null && physicalTotal !== parseStockQuantity(line.counted_qty)) blockers.push('Physical identifiers do not cover Physical Quantity');
    for (const issue of line.pending_issues) if (issue.direction !== 'receipt' && issue.tracking_entries.reduce((n, entry) => n + parseStockQuantity(entry.quantity), 0n) !== parseStockQuantity(issue.quantity)) blockers.push(`Dispatch identifiers incomplete: ${issue.reference}`);
    if (qty !== null && [...seen.values()].reduce((n, entry) => n + entry.quantity, 0n) !== qty) blockers.push('Actual identifiers do not cover Reconciled Quantity');
    if (!invalidRef && options.referenceCompatible !== false) suggest(line, referenceMap, seen, physicalKeys, missingReceipts, result);
    result.allocations = [...seen.values()].map(entry => ({ ...entry, quantity: formatStockQuantity(entry.quantity), provenance: 'actual' }));
  }
  return result;
}

function describe(entries: StockCountTrackingEntry[]): string {
  return entries.map(entry => `${entry.identifier} × ${entry.quantity}`).join(', ');
}

/**
 * Suggests the identifiers of undocumented movement units when the current
 * Tracking Reference leaves exactly one possible difference, for example
 * reference A×6, B×4, physical A×6, B×2 and a dispatch of 2 gives B×2.
 * Otherwise staff must allocate the units themselves.
 */
function suggest(
  line: StockCountLine,
  referenceMap: Map<string, StockCountTrackingEntry>,
  actual: Map<string, { identifier: string; quantity: bigint; expiration_date: string | null }>,
  physicalKeys: Set<string>,
  missingReceipts: Array<{ reference: string; quantity: bigint }>,
  result: AllocationReadiness,
): void {
  const missingDispatches = line.pending_issues.filter(issue => issue.direction !== 'receipt').flatMap(issue => {
    const missing = parseStockQuantity(issue.quantity) - issue.tracking_entries.reduce((n, entry) => n + parseStockQuantity(entry.quantity), 0n);
    return missing > 0n ? [{ reference: issue.reference, quantity: missing }] : [];
  });
  const missing = [...missingDispatches, ...missingReceipts];
  if (!missing.length) return;
  const differences = new Map<string, bigint>();
  for (const [key, entry] of referenceMap) differences.set(key, parseStockQuantity(entry.quantity));
  for (const [key, entry] of actual) differences.set(key, (differences.get(key) ?? 0n) - entry.quantity);
  const total = missing.reduce((n, item) => n + item.quantity, 0n);
  let entries: StockCountTrackingEntry[] | null = null;
  if (missingDispatches.length === 1 && !missingReceipts.length && [...differences.values()].every(amount => amount >= 0n) && [...differences.values()].reduce((n, amount) => n + amount, 0n) === total) {
    entries = [...differences].filter(([, amount]) => amount > 0n).map(([key, amount]) => ({ identifier: referenceMap.get(key)!.identifier, quantity: formatStockQuantity(amount), expiration_date: referenceMap.get(key)!.expiration_date ?? null }));
  } else if (missingReceipts.length === 1 && !missingDispatches.length && [...differences.values()].every(amount => amount <= 0n) && -[...differences.values()].reduce((n, amount) => n + amount, 0n) === total &&
    [...differences].every(([key, amount]) => amount === 0n || physicalKeys.has(key))) {
    entries = [...differences].filter(([, amount]) => amount < 0n).map(([key, amount]) => ({ identifier: actual.get(key)!.identifier, quantity: formatStockQuantity(-amount), expiration_date: actual.get(key)!.expiration_date ?? null }));
  }
  if (entries?.length) {
    const [target] = missing;
    const direction = missingReceipts.length ? 'receipt' as const : 'dispatch' as const;
    result.suggestions!.push({ reference: target.reference, direction, entries });
    result.warnings.push(`Suggested from the Tracking Reference: ${describe(entries)}. Record these ${direction === 'receipt' ? 'incoming' : 'outgoing'} units on ${target.reference} to confirm`);
    return;
  }
  result.blockers.push(`Allocate the missing ${formatStockQuantity(total)} ${line.unit} on ${missing.map(item => item.reference).join(', ')}: the Tracking Reference does not identify a unique difference`);
}

/**
 * A Session Replacement result is final: the variance, Tracking Reference,
 * Expiration Date and serial-change checks do not apply. Only what Accurate
 * Import must encode is checked again.
 */
export function assessAcceptedAllocation(line: StockCountLine): AllocationReadiness {
  const blockers: string[] = [];
  const result: AllocationReadiness = { line_id: line.id, item_code: line.item_code, item_name: line.item_name, reference_total: null, reference_confirmed: false, allocations: [], suggestions: [], blockers, warnings: [] };
  let quantity: bigint | null = null;
  try { quantity = parseStockQuantity(line.proposed_reconciled_qty ?? ''); } catch { blockers.push('Reconciled quantity is invalid or out of range'); }
  if (line.tracking_type === 'unknown') blockers.push('Tracking Type is unclassified');
  if (line.tracking_type === 'none') {
    if (line.tracking_entries.length) blockers.push('Tracking identifiers conflict with None');
    return result;
  }
  let total = 0n;
  const seen = new Set<string>();
  for (const entry of line.tracking_entries) {
    let amount = 0n;
    try { amount = parseStockQuantity(entry.quantity); } catch { /* reported below */ }
    const key = stockCodeKey(entry.identifier);
    if (!entry.identifier.trim() || entry.identifier.trim() === '-' || amount <= 0n || (line.tracking_type === 'serial' && amount !== STOCK_MICRO_SCALE) || seen.has(key)) blockers.push(`Invalid identifier allocation: ${entry.identifier}`);
    seen.add(key);
    total += amount;
  }
  if (quantity !== null && total !== quantity) blockers.push('Actual identifiers do not cover Reconciled Quantity');
  if (!blockers.length) result.allocations = line.tracking_entries.map(entry => ({ ...entry, provenance: 'actual' }));
  return result;
}
