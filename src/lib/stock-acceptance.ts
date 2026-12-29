import { stockCodeKey } from './stock-quantity';

/**
 * The line evidence a Session Replacement accepted. While a line's current
 * evidence produces the same basis, the accepted result is authoritative.
 * Any ordinary edit (count, tracking, dates, movements or classification)
 * changes the basis and ends the acceptance for that line.
 */
export interface AcceptanceEvidence {
  trackingType: string;
  expirationRequired: boolean | null;
  counted: bigint | null;
  tracking: ReadonlyArray<{ identifier: string; quantity: bigint; expirationDate: string | null }>;
  expiration: ReadonlyArray<{ expirationDate: string; quantity: bigint }>;
  movements: ReadonlyArray<{ direction: string; reference: string; quantity: bigint }>;
}

function sorted<T>(items: readonly T[], key: (item: T) => string): string[] {
  return items.map(key).sort();
}

export function acceptanceBasis(evidence: AcceptanceEvidence): string {
  return JSON.stringify({
    type: evidence.trackingType,
    expirationRequired: evidence.expirationRequired,
    counted: evidence.counted === null ? null : evidence.counted.toString(),
    tracking: sorted(evidence.tracking, (entry) => JSON.stringify([stockCodeKey(entry.identifier), entry.identifier, entry.quantity.toString(), entry.expirationDate])),
    expiration: sorted(evidence.expiration, (entry) => JSON.stringify([entry.expirationDate, entry.quantity.toString()])),
    movements: sorted(evidence.movements, (entry) => JSON.stringify([entry.direction, entry.reference, entry.quantity.toString()])),
  });
}
