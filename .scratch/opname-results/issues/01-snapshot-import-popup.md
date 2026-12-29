# Preview and map Snapshot imports in a shared popup

Status: resolved (implemented in commit 755b639)
Blocked by: none

Move the `/opname` import workflow into a reusable popup as specified in [Import workflows](../spec.md#import-workflows). Keep the existing native and mapped paths and provide the same mapping and preview controls for issue 02. Do not change barcode imports.

## Acceptance

- [ ] File, starting row, mapping, preview, errors and confirmation stay inside the popup. Cancelling applies nothing. Preview and import agree on row numbers and values.
- [ ] Both paths support per-import combined quantity/unit, suggested for `Multi Unit`. `3 PCS`, `-3 VIAL` and `0.100000 BOX` preserve the unit and numeric value. Reject `2 BOX 3 PCS`, missing parts and invalid quantities with the offending row and remedy.
- [ ] Separate columns remain the default. Native warehouse/cutoff, duplicate code, formula, unit and quantity checks still apply. Exercise both paths and verify the popup on desktop and mobile.

## Comments

Verified 2026-12-28 against `dev` at 11a7410. Implemented in commit 755b639. Status stays open: every code criterion is met, but the required manual check has not been recorded.

- Met: the popup holds file, starting row, mapping, preview, errors and confirmation (`src/pages/opname/ImportPopup.tsx:11-22`, `src/pages/opname/SessionStep.tsx:98-166`). Closing it applies nothing.
- Met: the per-import `Quantity includes unit` toggle works in both the native and mapped paths (`src/components/ExcelColumnImporter.tsx:279-281`). `Multi Unit` is suggested (`src/lib/excel-import.ts:132-139`, `src/lib/excel-import-session.ts:68-77`). Splitting is in `splitStockQuantity` (`src/lib/warehouse-xlsx-parse.ts:24-30`), with row errors in `src/lib/native-stock-report.ts:66-70`.
- Met: tests cover `3 PCS`, `-3 VIAL`, `0.100000 BOX`, `2 BOX 3 PCS`, missing parts and the source row and column (`src/lib/native-stock-report.test.ts:14-34`). Separate columns remain the default, and the native checks are unchanged (`src/lib/native-stock-report.ts:55-63`).

### Remaining gaps

- [x] "Verify the popup on desktop and mobile": no record of a check at mobile width. Only the desktop screenshots `opname-import-accurate-report.{en,id}.png` were refreshed.

Updated 2026-12-29: checked at mobile width. The `opname-import-accurate-report` capture steps (native Snapshot, warehouse, Tracking Reference) were run at a 390×844 viewport in English and Indonesian with a temporary copy of `scripts/docs-screenshots/capture.ts`. The popup fits the screen without horizontal scrolling; every field, the file names (truncated in the middle), the warehouse choice, **Review report**, **Import snapshot** and the close button stay reachable. No committed images changed.
