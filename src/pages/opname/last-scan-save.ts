import { STOCK_MICRO_SCALE, formatStockQuantity, parseStockQuantity, stockCodeKey } from '~/lib/stock-quantity';
import type { StockCountLine } from '~/types';

/** Where a Last Scan's units were attached by its previous save. */
export type LastScanTarget =
  | { kind: 'lot'; identifier: string; expiration_date: string | null }
  | { kind: 'expiration'; expiration_date: string };

export interface TrackingEntryInput { identifier: string; quantity: string; expiration_date: string | null }
export interface ExpirationEntryInput { expiration_date: string; quantity: string }

/**
 * One write of a Last Scan save, using the existing tracking endpoints:
 * `record` is `recordStockTracking` in `attach` mode, `tracking` is
 * `replaceStockTrackingEntries` and `expiration` is `replaceStockExpirationEntries`.
 */
export type LastScanOp =
  | { kind: 'record'; entry: { identifier: string; quantity: string; mode: 'attach'; expiration_date: string | null } }
  | { kind: 'tracking'; entries: TrackingEntryInput[]; expected: TrackingEntryInput[] }
  | { kind: 'expiration'; entries: ExpirationEntryInput[]; expected: ExpirationEntryInput[] };

export type LastScanSaveError =
  | 'trackingChanged'
  | 'lotExpirationConflict'
  | 'invalidQuantity'
  /** ED without a Lot on a Lot or Serial line. */
  | 'lotRequired'
  /** A Serial Number on a scan whose qty is not 1. */
  | 'serialQuantity'
  /** A Serial Number already recorded for the item in this session. */
  | 'serialExists';

/** A Lot that already holds a different ED in this session, shown in the conflict popup. */
export interface LotExpirationConflict {
  /** The Lot as stored on the line. */
  identifier: string;
  /** The Lot's stored ED (ISO date or null). */
  existing_expiration_date: string | null;
  /** Units already on that Lot, not counting this scan. */
  existing_quantity: string;
  /** The ED typed in the card (ISO date or null). */
  expiration_date: string | null;
}

/**
 * How to save onto a Lot whose stored ED differs from the typed one:
 * `keep` attaches with the stored ED, `replace` changes the Lot's ED for all
 * of its units in one replace guarded by the expected entries.
 */
export type LotExpirationChoice = 'keep' | 'replace';

export type LastScanSavePlan =
  | { ok: true; target: LastScanTarget | null; ops: LastScanOp[] }
  | { ok: false; error: 'lotExpirationConflict'; conflict: LotExpirationConflict }
  | { ok: false; error: Exclude<LastScanSaveError, 'lotExpirationConflict'> };

export interface LastScanSaveInput {
  /** The scan's line as it is now, after the scan was counted. */
  line: StockCountLine;
  /** The scan's quantity. */
  qty: string;
  /** What this scan's previous save attached, if it was saved before. */
  previous: LastScanTarget | null;
  lot: string;
  /** ISO date or null. */
  expirationDate: string | null;
  /** The operator's answer to a {@link LotExpirationConflict}; without one a conflict is returned. */
  expirationChoice?: LotExpirationChoice;
}

const trackingEntries = (line: StockCountLine): TrackingEntryInput[] =>
  line.tracking_entries.map((entry) => ({ identifier: entry.identifier, quantity: entry.quantity, expiration_date: entry.expiration_date ?? null }));

const expirationEntries = (line: StockCountLine): ExpirationEntryInput[] =>
  (line.expiration_entries ?? []).map((entry) => ({ expiration_date: entry.expiration_date, quantity: entry.quantity }));

const sameTarget = (a: LastScanTarget | null, b: LastScanTarget | null) =>
  a === null || b === null
    ? a === b
    : a.kind === 'lot'
      ? b.kind === 'lot' && stockCodeKey(a.identifier) === stockCodeKey(b.identifier) && a.expiration_date === b.expiration_date
      : b.kind === 'expiration' && a.expiration_date === b.expiration_date;

/** Removes `qty` from the entry matching `matches`; null when it no longer holds that many. */
function release<T extends { quantity: string }>(entries: T[], matches: (entry: T) => boolean, qty: bigint): T[] | null {
  const index = entries.findIndex(matches);
  if (index < 0) return null;
  const left = parseStockQuantity(entries[index].quantity) - qty;
  if (left < 0n) return null;
  return left === 0n
    ? entries.filter((_, i) => i !== index)
    : entries.map((entry, i) => (i === index ? { ...entry, quantity: formatStockQuantity(left) } : entry));
}

/** Adds `qty` to the date's entry, or appends one. */
function addExpiration(entries: ExpirationEntryInput[], date: string, qty: bigint): ExpirationEntryInput[] {
  const index = entries.findIndex((entry) => entry.expiration_date === date);
  if (index < 0) return [...entries, { expiration_date: date, quantity: formatStockQuantity(qty) }];
  return entries.map((entry, i) => (i === index ? { ...entry, quantity: formatStockQuantity(parseStockQuantity(entry.quantity) + qty) } : entry));
}

/**
 * Decides what saving the Last Scan card's Lot and ED does. The scan is
 * already counted, so a save only attaches its quantity, and saving again
 * moves the quantity from the previous target to the new one.
 *
 * Rules by Tracking Type (the server enforces the same ones):
 * - `lot`/`serial`: a Lot attaches as a Tracking Entry with its ED; an ED
 *   alone is rejected (`lotRequired`). A Serial Number needs a scan of qty 1
 *   and must not be recorded for the item yet.
 * - `unknown`: a Lot attaches and the server makes the line `lot`.
 * - `none`: a Lot attaches and the line shows a tracking mismatch for review.
 * - `unknown`/`none`: an ED alone goes to the line's expiration list; the
 *   server then marks the line's Expiration Date as applying.
 *
 * A Lot that already holds a different ED (after this scan's previous units
 * are released) returns `lotExpirationConflict` with the details for the
 * popup, unless `expirationChoice` says to keep the stored ED or replace it.
 */
export function planLastScanSave(input: LastScanSaveInput): LastScanSavePlan {
  const lot = input.lot.trim();
  let target: LastScanTarget | null = lot
    ? { kind: 'lot', identifier: lot, expiration_date: input.expirationDate }
    : input.expirationDate
      ? { kind: 'expiration', expiration_date: input.expirationDate }
      : null;
  if (sameTarget(input.previous, target)) return { ok: true, target, ops: [] };
  let qty: bigint;
  try {
    qty = parseStockQuantity(input.qty);
  } catch {
    return { ok: false, error: 'invalidQuantity' };
  }
  if (qty <= 0n) return { ok: false, error: 'invalidQuantity' };
  const trackingType = input.line.tracking_type;
  if (target?.kind === 'expiration') {
    if (trackingType === 'lot' || trackingType === 'serial') return { ok: false, error: 'lotRequired' };
  }
  if (target?.kind === 'lot' && trackingType === 'serial' && qty !== STOCK_MICRO_SCALE) return { ok: false, error: 'serialQuantity' };

  const ops: LastScanOp[] = [];
  let tracking = trackingEntries(input.line);
  let expiration = expirationEntries(input.line);
  let trackingChanged = false;
  let expirationChanged = false;

  const previous = input.previous;
  if (previous?.kind === 'lot') {
    const key = stockCodeKey(previous.identifier);
    const next = release(tracking, (entry) => stockCodeKey(entry.identifier) === key, qty);
    if (!next) return { ok: false, error: 'trackingChanged' };
    tracking = next;
    trackingChanged = true;
  } else if (previous?.kind === 'expiration') {
    const next = release(expiration, (entry) => entry.expiration_date === previous.expiration_date, qty);
    if (!next) return { ok: false, error: 'trackingChanged' };
    expiration = next;
    expirationChanged = true;
  }

  if (target?.kind === 'lot') {
    if (trackingType === 'serial') {
      // Checked after releasing the previous target, so a correction may reuse its own serial.
      const key = stockCodeKey(target.identifier);
      const dispatched = (input.line.pending_issues ?? []).some((issue) => issue.direction !== 'receipt' &&
        (issue.tracking_entries ?? []).some((entry) => stockCodeKey(entry.identifier) === key));
      if (dispatched || tracking.some((entry) => stockCodeKey(entry.identifier) === key)) return { ok: false, error: 'serialExists' };
    }
    const key = stockCodeKey(target.identifier);
    const index = tracking.findIndex((entry) => stockCodeKey(entry.identifier) === key);
    if (index >= 0 && tracking[index].expiration_date !== target.expiration_date) {
      const existing = tracking[index];
      if (!input.expirationChoice) {
        return {
          ok: false,
          error: 'lotExpirationConflict',
          conflict: { identifier: existing.identifier, existing_expiration_date: existing.expiration_date, existing_quantity: existing.quantity, expiration_date: target.expiration_date },
        };
      }
      if (input.expirationChoice === 'keep') {
        target = { ...target, expiration_date: existing.expiration_date };
        if (sameTarget(input.previous, target)) return { ok: true, target, ops: [] };
      } else {
        // Every unit of the Lot changes ED, so it must be one guarded replace.
        const expirationDate = target.expiration_date;
        tracking = tracking.map((entry, i) => (i === index ? { ...entry, expiration_date: expirationDate } : entry));
        trackingChanged = true;
      }
    }
    if (trackingChanged) {
      // Moving within the Tracking Entries: one replace keeps it atomic.
      tracking = index < 0
        ? [...tracking, { identifier: target.identifier, quantity: formatStockQuantity(qty), expiration_date: target.expiration_date }]
        : tracking.map((entry, i) => (i === index ? { ...entry, quantity: formatStockQuantity(parseStockQuantity(entry.quantity) + qty) } : entry));
    }
  } else if (target?.kind === 'expiration') {
    expiration = addExpiration(expiration, target.expiration_date, qty);
    expirationChanged = true;
  }

  if (trackingChanged) ops.push({ kind: 'tracking', entries: tracking, expected: trackingEntries(input.line) });
  if (expirationChanged) ops.push({ kind: 'expiration', entries: expiration, expected: expirationEntries(input.line) });
  if (target?.kind === 'lot' && !trackingChanged) {
    ops.push({ kind: 'record', entry: { identifier: target.identifier, quantity: formatStockQuantity(qty), mode: 'attach', expiration_date: target.expiration_date } });
  }
  return { ok: true, target, ops };
}

/** The most recent Scan Event of the Counting step, shown in the Last Scan card. */
export interface LastScan {
  sessionId: number;
  /** Unique per scan in this browser tab; a new value means a new card. */
  seq: number;
  code: string;
  qty: string;
  /** Known once the scan has been counted. */
  lineId: number | null;
  status: 'queued' | 'counted' | 'failed';
  /** Lot/ED already queued for this scan (a camera batch code), shown in the card so a re-save corrects them. */
  initialLot?: string;
  initialExpirationDate?: string | null;
}

export type LastScanSaveOutcome =
  | { ok: true }
  | { ok: false; message: string; conflict?: LotExpirationConflict };

/** The inverse of a replace op, to undo it when a later op of the same save fails. */
export function undoLastScanOp(op: LastScanOp): LastScanOp | null {
  if (op.kind === 'tracking') return { kind: 'tracking', entries: op.expected, expected: op.entries };
  if (op.kind === 'expiration') return { kind: 'expiration', entries: op.expected, expected: op.entries };
  return null;
}
