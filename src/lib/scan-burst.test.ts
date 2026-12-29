import { describe, expect, it } from 'vitest';
import { SCAN_BURST_MAX_GAP_MS, createScanBurstTracker, matchBurstItemCode } from './scan-burst';

/** Feeds `keys` (Enter last) `gap` ms apart from `start`, returning the Enter result. */
function feed(tracker: ReturnType<typeof createScanBurstTracker>, keys: string[], gap: number | number[], start = 1000) {
  let at = start;
  let result: string | null = null;
  keys.forEach((key, i) => {
    if (i > 0) at += Array.isArray(gap) ? gap[i - 1] : gap;
    result = tracker.key(key, at);
  });
  return result;
}

const chars = (text: string) => [...text];

describe('createScanBurstTracker', () => {
  it('returns the text of a scanner-speed burst ending in Enter', () => {
    expect(feed(createScanBurstTracker(), [...chars('ITEM-1'), 'Enter'], 8)).toBe('ITEM-1');
  });

  it('accepts gaps exactly at the threshold and rejects one gap over it', () => {
    expect(feed(createScanBurstTracker(), [...chars('ABCD'), 'Enter'], SCAN_BURST_MAX_GAP_MS)).toBe('ABCD');
    expect(feed(createScanBurstTracker(), [...chars('ABCD'), 'Enter'], [10, 10, 10, SCAN_BURST_MAX_GAP_MS + 1])).toBeNull();
  });

  it('treats human-speed typing as not a burst', () => {
    expect(feed(createScanBurstTracker(), [...chars('ITEM'), 'Enter'], 120)).toBeNull();
  });

  it('needs at least four characters', () => {
    expect(feed(createScanBurstTracker(), [...chars('ABC'), 'Enter'], 5)).toBeNull();
    expect(feed(createScanBurstTracker(), ['Enter'], 5)).toBeNull();
  });

  it('starts a new burst after a long gap, so earlier typing does not hide a scan', () => {
    expect(feed(createScanBurstTracker(), [...chars('lot'), ...chars('ITEM'), 'Enter'], [150, 150, 400, 5, 5, 5, 5])).toBe('ITEM');
  });

  it('ignores modifier keys and is broken by editing keys', () => {
    expect(feed(createScanBurstTracker(), ['Shift', 'I', 'Shift', 'T', 'E', 'M', 'Enter'], 5)).toBe('ITEM');
    expect(feed(createScanBurstTracker(), ['I', 'T', 'Backspace', 'E', 'M', 'Enter'], 5)).toBeNull();
  });

  it('forgets the burst on reset and after each Enter', () => {
    const tracker = createScanBurstTracker();
    feed(tracker, chars('ITEM'), 5);
    tracker.reset();
    expect(tracker.key('Enter', 1020)).toBeNull();
    expect(feed(tracker, [...chars('ITEM'), 'Enter'], 5, 2000)).toBe('ITEM');
    expect(tracker.key('Enter', 2025)).toBeNull();
  });
});

describe('matchBurstItemCode', () => {
  it('matches by normalized code key and returns the line code', () => {
    expect(matchBurstItemCode(' item-1 ', ['OTHER', 'ITEM-1'])).toBe('ITEM-1');
  });

  it('returns null when nothing matches or the text is blank', () => {
    expect(matchBurstItemCode('LOT-9', ['ITEM-1'])).toBeNull();
    expect(matchBurstItemCode('  ', [''])).toBeNull();
  });
});
