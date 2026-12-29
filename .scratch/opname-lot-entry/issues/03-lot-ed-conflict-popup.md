# Popup when a Lot already has a different ED

Status: resolved
Blocked by: 02

See [What a save does](../spec.md#what-a-save-does).

## Acceptance

- [x] Saving a Lot whose session ED differs opens a popup with the item, the Lot, the existing ED with its unit count, and the new ED.
- [x] **Keep existing** attaches the scan with the stored ED. **Replace ED** changes it for all units of that Lot. **Cancel** leaves the scan counted without a Lot and focuses the Lot field.
- [x] Block scanner input while the popup is open, with a visible error. Nothing reaches the scan queue.

## Comments

Done on the worktree branch for issue 03.

- Planner: `planLastScanSave` in `src/pages/opname/last-scan-save.ts` now checks every Lot save (first saves too, not only corrections) after releasing the scan's previous units. A different ED returns `lotExpirationConflict` with a `LotExpirationConflict` (`identifier`, `existing_expiration_date`, `existing_quantity`, `expiration_date`). The new `expirationChoice` input answers it. `keep` attaches with the stored ED (a `record` op, or a single replace on a correction). `replace` is always one `tracking` replace that sets the Lot's new ED and adds the scan, guarded by the expected entries, so it is all-or-nothing. An empty typed ED on a Lot that has one, or the other way round, also counts as different.
- Popup: in `src/pages/opname/CountingStep.tsx`, an `AlertDialog` (`#opname-lot-conflict`) opens when a save's outcome carries `conflict`. It shows the item code and name, the Lot, the existing ED with its units and the new ED (dd/mm/yyyy, or "No ED"). Keep existing and Replace ED call `onSaveLastScan` again with `expiration_choice`, so they run through the FIFO queue. Focus returns to the scan input. Cancel saves nothing, keeps the typed values, shows `lastScanConflictCancelled` beside the card and focuses Lot. Focus starts on Keep existing. Enter on Keep (or on the dialog itself) keeps, Enter on Replace or Cancel runs that button, Esc cancels, and Tab stays inside the dialog (Kobalte focus trap).
- Blocking: `handleConflictKeyDown` swallows every character key in the dialog with `preventDefault`/`stopPropagation` and shows `lotConflictScannerBlocked` (role alert). It also swallows an Enter that arrives within `SCAN_BURST_MAX_GAP_MS` of a swallowed key, so a scanner's closing Enter doesn't pick an action. `blockedByConflict` also guards the qty, scan (including `*`), Lot and ED key handlers and `submitScanBar`/`submitScanCode`, in case a key gets past the focus trap. A new scan's card reset closes the popup.
- Server: `recordLineTracking` already refused a different ED (422, generic text) and never overwrote or dropped it. It now returns 409 `LOT_EXPIRATION_CONFLICT_MESSAGE` (in `src/lib/readiness-messages.ts`, translated to Indonesian). On that 409, `runLastScanSave` in `src/pages/LocalOpname.tsx` lets `handleConflict` reload the session, then plans once more from the fresh line, which turns the refusal into the same popup.
- Strings: `lotConflict*` and `lastScanConflictCancelled` in `src/i18n/en.ts` and `id.ts`.
- Tests: a `Lot that already has a different ED` block in `last-scan-save.test.ts`. A server test in `stock-session-access.test.ts` covers the 409 with the entry unchanged and the guarded replace. In `LocalOpname.ui-test.ts`, card-level tests cover the details, Keep, Replace, Cancel, Enter/Esc and scanner blocking (no `onSubmitScans`, no window keydown, error shown). Queue-level tests cover Keep → `record` with the stored ED, Replace → one `replaceStockTrackingEntries`, a correction onto a conflicting Lot, and the stale-line 409.
- Decision: Cancel on a correction leaves the units where the previous save put them, because nothing is saved. On a first save the scan stays counted without a Lot, as the spec says.
- Not touched: the camera dialog and its batch path (issue 06). Its per-code Lot/ED can reuse `expirationChoice` and the `conflict` outcome.
