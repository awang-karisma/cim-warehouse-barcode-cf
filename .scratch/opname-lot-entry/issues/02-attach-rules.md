# Attach rules by Tracking Type, serials and ED without Lot

Status: resolved
Blocked by: 01

See [What a save does](../spec.md#what-a-save-does).

## Acceptance

- [x] `lot`/`serial` line: a Lot creates or adds to the Tracking Entry with its ED. ED alone is rejected ("enter Lot first").
- [x] `unknown` line: a Lot makes the line `lot` for this session. ED alone goes to the line's expiration list.
- [x] `none` line: a Lot is accepted and the line gets a tracking-mismatch issue shown in item review. ED alone goes to the expiration list.
- [x] Serial: reject when the scan's qty is not 1 or the serial already exists for the item in the session. The scan stays counted.
- [x] Enforce the rules on the server. Rejections keep the typed values in the card with the message beside them. Cover them with repository tests.

## Comments

Done on the worktree branch for issue 02. No migration: the rules use existing columns.

- Client rules: `planLastScanSave` in `src/pages/opname/last-scan-save.ts` now returns `lotRequired`, `expirationNotTracked`, `serialQuantity` and `serialExists`. The serial check runs after the previous target is released, so a correction can keep its own serial. `LocalOpname.tsx` maps each error to a message through `lastScanErrorKeys`. The card already showed refusals beside the fields and kept the typed values.
- Server (`src/server/stock/repository.ts`):
  - `recordLineTracking` no longer refuses `unknown`/`none` lines. An `unknown` line becomes `lot` in the same batch. A `none` line keeps its type and stores the entry. Serial refusals are split into `SERIAL_QUANTITY_MESSAGE` and `SERIAL_EXISTS_MESSAGE` (422).
  - `replaceLineExpirationEntries` refuses `lot`/`serial` lines with `LOT_REQUIRED_MESSAGE` and lines whose `expiration_required = 0` with `EXPIRATION_NOT_TRACKED_MESSAGE` (both 422, was a 409 that reloaded the session). A date on a line whose requirement is still `NULL` sets it to required, just as a Lot classifies an `unknown` line.
  - `replaceLineTrackingEntries` now accepts `none` lines without `derive`, so Last Scan corrections and the item review can move or remove mismatched Lots.
- Server messages are translated in `src/lib/readiness-messages.ts`. Card messages are in `src/i18n/en.ts` and `id.ts`.
- Mismatch in item review: `getLineReadiness` (`opname-utils.ts`) has a new `tracking_mismatch` status. It replaces the old `qty_mismatch` for a `none` line with entries and takes precedence over `missing_expiration`. `TrackingStep.tsx` shows a "Tracking mismatch" badge in the list and the detail, counts the line under the discrepancies filter, and shows a notice that lists the numbers with a "Remove these numbers" button. The export readiness blocker `Tracking identifiers conflict with None` already existed and still applies.
- Tests: a `Last Scan attach rules by Tracking Type` block in `src/server/stock/stock-session-access.test.ts`, a `rules by Tracking Type` block in `last-scan-save.test.ts`, and two UI tests in `LocalOpname.ui-test.ts`: an ED-only refusal beside the card, and the mismatch badge and removal.
- Open questions:
  - A `none` line with mismatched Lots cannot be switched to `lot` while it holds entries. `setLineTrackingType` still needs a reviewer and empty entries. The notice therefore only offers removal.
  - A date alone on a line explicitly set to "no ED" is refused, not stored. The spec table does not cover that case.
  - `mode: 'count'` follows the same rules as `attach`.


Integration follow-up, 2026-12-29: the "no ED" refusal contradicted the grilling decision (an ED alone goes to the expiration list on any line that is not Lot/Serial, with or without `expiration_required`). Removed `EXPIRATION_NOT_TRACKED_MESSAGE` and the `expirationNotTracked` error. `replaceLineExpirationEntries` now stores the date and sets `expiration_required = 1` when it was `NULL` or `0`.
