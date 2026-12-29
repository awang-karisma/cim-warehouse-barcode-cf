# Last Scan card with Lot/ED entry, replacing the tracking capture panel

Status: resolved
Blocked by: none

See [Scan bar and Last Scan card](../spec.md#scan-bar-and-last-scan-card) and [Removed](../spec.md#removed).

## Acceptance

- [x] Show a reserved Last Scan card under the scan input with item code and name, scan qty, running count (shown in Blind Mode, which hides only expected quantities), Tracking Type and the "ED required" tag. Before the first scan, show its fields disabled.
- [x] Tab loops only qty → scan → Lot → ED → qty. Enter in Lot moves to ED. Enter in ED saves and returns focus to scan. Tab or clicking away saves nothing.
- [x] Scanning without touching the card keeps counting exactly as today. A new scan clears Lot/ED (no carry-over).
- [x] Add a masked `dd/mm/yyyy` ED field that accepts `DDMMYYYY` and `DDMMYY`. Reject impossible dates.
- [x] Save as an attach (never a second count) through `onRecordTracking` (`mode: 'attach'`) or `onSaveExpirationEntries`, queued behind its scan. Saving again before the next scan moves the units to the new Lot/ED.
- [x] Remove the "Catat pelacakan saat menghitung" button, its panel, unused i18n strings and its UI tests. Add UI tests for the new loop.

## Comments

Done on the worktree branch for issue 01.

- Card and Tab loop: `src/pages/opname/CountingStep.tsx`. The old capture panel and its state are gone. The props `onRecordTracking` and `onSaveExpirationEntries` became `lastScan` and `onSaveLastScan(seq, { lot, expiration_date })`. All Lot keys go through `handleLotKeyDown`, which is where issues 04/05 hook in.
- Queue: in `src/pages/LocalOpname.tsx` the scan queue holds both scans and saves (`ScanQueueEntry`). A save runs only after the queue reaches it, so its scan has been counted first. If that scan failed or was discarded, the save is refused with `lastScanNotCounted`. `handleRecordTracking` was removed.
- Save routing: `planLastScanSave` in `src/pages/opname/last-scan-save.ts`, with tests. It returns ops that call the existing endpoints: `recordStockTracking` in `attach` mode, `replaceStockTrackingEntries` and `replaceStockExpirationEntries`. Issue 02 extends this function.
- Moving a scan to a new target needed no new server operation. A move within one table (Lot→Lot or ED→ED) is a single replace, checked against the expected entries. A move across tables releases first and then attaches; if the attach fails, the release is undone on a best-effort basis.
- ED parsing: `src/lib/expiration-date-input.ts` with tests. `DDMMYY` is read as 20YY.
- Blind Mode: the card hides the running count when `session.blind_mode` is on. Note that the line list itself still shows `counted_qty` in Blind Mode and hides only expected and variance.
- Not done here: the per-Tracking-Type rules (02), the ED conflict popup (03), scanner bursts (04), GS1 (05) and docs/screenshots (07).
