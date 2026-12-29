import { stockCodeKey } from './stock-quantity';

/**
 * Scanner-burst detection for the Last Scan card's Lot and ED fields.
 *
 * A keyboard-wedge scanner types into whichever field has focus, so an item
 * barcode scanned while the operator is in Lot or ED arrives there as keys.
 * This module tells such a burst apart from typing, from keydown timestamps
 * alone, so it is pure and the clock is whatever the caller passes in
 * (`KeyboardEvent.timeStamp` in the app, explicit numbers in tests).
 *
 * Threshold: every gap between consecutive keys, including the gap before
 * Enter, must be at most {@link SCAN_BURST_MAX_GAP_MS} (50ms), over at least
 * {@link SCAN_BURST_MIN_CHARS} (4) characters.
 * - USB/Bluetooth HID scanners send keys about 1-20ms apart, so 50ms leaves
 *   room for event jitter on a busy device.
 * - Human typing, even fast rollover, averages 80-150ms per key and seldom
 *   keeps four keys plus Enter all within 50ms. One slow gap is enough to
 *   rule a sequence out, which is why the maximum gap is used, not the mean:
 *   a mean would let a few rolled-over keys hide one deliberate pause.
 * - Four characters keeps two or three rolled-over keys plus Enter from
 *   counting. Item codes shorter than that are not detected as bursts.
 *
 * A gap longer than the threshold starts a new burst at that key, so text the
 * operator typed before a scan does not stop the scan from being recognized.
 * Raw keys are recorded, not the field value, because the ED field masks its
 * value to digits.
 */
export const SCAN_BURST_MAX_GAP_MS = 50;
export const SCAN_BURST_MIN_CHARS = 4;

/** Keys a scanner may send around characters (Shift for capitals) that neither add text nor break a burst. */
const NEUTRAL_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Unidentified']);

export interface ScanBurstTracker {
  /** Forget the current burst, e.g. when focus enters a field. */
  reset(): void;
  /**
   * Record one keydown. On Enter that ends a burst, returns the burst's text;
   * otherwise returns null. Any other non-character key ends the burst.
   */
  key(key: string, at: number): string | null;
}

export function createScanBurstTracker(options: { maxGapMs?: number; minChars?: number } = {}): ScanBurstTracker {
  const maxGap = options.maxGapMs ?? SCAN_BURST_MAX_GAP_MS;
  const minChars = options.minChars ?? SCAN_BURST_MIN_CHARS;
  let chars: string[] = [];
  let lastAt: number | null = null;

  const reset = () => {
    chars = [];
    lastAt = null;
  };

  return {
    reset,
    key(key, at) {
      if (NEUTRAL_KEYS.has(key)) return null;
      const fast = lastAt !== null && at - lastAt <= maxGap;
      if (key === 'Enter') {
        const text = fast && chars.length >= minChars ? chars.join('') : null;
        reset();
        return text;
      }
      if ([...key].length !== 1) {
        reset();
        return null;
      }
      if (!fast) chars = [];
      chars.push(key);
      lastAt = at;
      return null;
    },
  };
}

/** The item code among `itemCodes` that `text` matches by normalized code key, or null. */
export function matchBurstItemCode(text: string, itemCodes: Iterable<string>): string | null {
  const key = stockCodeKey(text);
  if (!key) return null;
  for (const code of itemCodes) {
    if (stockCodeKey(code) === key) return code;
  }
  return null;
}
