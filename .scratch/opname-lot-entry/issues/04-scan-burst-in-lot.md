# Treat a scanner burst in Lot/ED as a new scan

Status: resolved
Blocked by: 01

See [Scans that arrive while typing](../spec.md#scans-that-arrive-while-typing).

## Acceptance

- [x] A scanner-speed burst ending in Enter, typed into Lot or ED, whose text matches a Snapshot item code, discards the unsaved Lot/ED with a "Lot not saved" warning, counts the new scan and refreshes the card.
- [x] Slow typing that matches a code stays as Lot text. Pick and test the timing threshold with fake timers.

## Comments

Done on the worktree branch for issue 04.

- Detection: `createScanBurstTracker` and `matchBurstItemCode` in `src/lib/scan-burst.ts`, with tests in `src/lib/scan-burst.test.ts`. The tracker records raw keydown keys and `KeyboardEvent.timeStamp`, so the ED digit mask doesn't affect it. Focus entering Lot or ED resets it, and so does any editing key. Modifier keys (Shift and similar) are ignored.
- Threshold: every gap between keys, including the gap before Enter, must be ≤ 50ms (`SCAN_BURST_MAX_GAP_MS`), over at least 4 characters (`SCAN_BURST_MIN_CHARS`). HID scanners send keys about 1-20ms apart; people type at about 80-150ms per key. The check uses the maximum gap, not the mean, so one human pause rules a sequence out. A longer gap starts a new burst, so Lot text typed before a scan doesn't hide the scan. Item codes shorter than 4 characters are not detected.
- Matching uses `stockCodeKey` against `props.lines[].item_code`. A fast burst that matches no code stays as ordinary input (GS1 is issue 05).
- UI: `handleScanBurst` in `src/pages/opname/CountingStep.tsx` runs first in `handleLotKeyDown` and `handleExpiryKeyDown`. It clears Lot and ED, submits through `submitScanCode` (split from `submitScanBar`, which uses the qty field and resets it to 1) and shows `localCount.lastScanLotNotSaved` in the card status line. The warning stays through the new scan's card reset and clears on the next Lot/ED edit, save or scan-bar scan.
- Strings: `lastScanLotNotSaved` in `src/i18n/en.ts` and `src/i18n/id.ts`.
- UI tests in `src/pages/LocalOpname.ui-test.ts` (`scanner bursts in Lot and ED`) use a faked `Date`, which jsdom uses for event timestamps.
