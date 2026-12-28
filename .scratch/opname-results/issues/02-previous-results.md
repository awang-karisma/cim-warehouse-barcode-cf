# Suggest tracking and carry forward brand lookups from Previous Results

Status: resolved (implemented in commit ca4ea81)
Blocked by: 01

Add optional Previous Results import in Opname Process using the shared popup. Follow [Import workflows](../spec.md#import-workflows) and the [form format](../spec.md#verified-exports). Keep this distinct from the current Tracking Reference and Session Replacement.

## Acceptance

- [ ] Map a prior form or Accurate workbook with optional ED and flags. Match by item code only, preserving leading zeros. Show skipped, unmatched and conflicting rows. Recognize the item table starting in A or C, not the standalone lookup.
- [ ] Parse semicolon-separated Lots, serials and aligned dates, including blank dates and counted Lot/ED entries. Retain only identifier and date suggestions; ignore old quantities, `-` identifiers, status and movements. Require current observation and confirmation. No changes to existing allocations, counts, classification or reference evidence.
- [ ] Carry forward the full `Merek Barang` lookup or the independent A:B list, including rows beyond the table. Missing or conflicting brands remain blank without blocking imports. Do not join by row position or offer brand editing.
- [ ] Verify isolation across sessions, lock and permission checks, and the absence of automatic export eligibility from suggestions alone.

## Comments

Verified 2026-12-28 against `dev` at 11a7410. Implemented in commits eac5b8c and 77d7570 (docs).

- Met: the optional import uses the shared popup (`src/pages/opname/PreviousResultsImport.tsx`, mounted at `src/pages/LocalOpname.tsx:1192`). Items match by trimmed, case-insensitive code with leading zeros kept (`src/lib/previous-results.ts:35-60`). The table is recognized from column A or C, not the A:B lookup (`src/lib/previous-results.ts:13-19`, test `src/lib/previous-results.test.ts:10-36`). The preview shows unmatched, duplicate and invalid rows.
- Met: semicolon lists and `(count)` annotations are parsed, `-` identifiers are dropped and date positions kept (`src/lib/previous-results.ts:62-82`, tests `:38-77`). Only identifier and date suggestions are stored (`src/server/stock/previous-results.ts`). They are offered per item and the operator must add them (`src/pages/opname/TrackingStep.tsx:115-122, 647-657`). The import needs the Counting Lock and `opname:write` and leaves lines unchanged (`src/lib/stock-functions.ts:167-185`, test `src/server/stock/stock-session-access.test.ts:141-152`).

### Remaining gaps

- [x] Optional tracking-flag columns cannot be mapped. `PreviousMapping` has only `code`, `identifiers` and `dates` (`src/lib/previous-results.ts:9`).
- [x] The brand lookup is parsed and stored but never used. `downloadForm` passes no `brands` to `buildStokOpnameFormWorkbookBlob` (`src/pages/opname/ExportReadiness.tsx:54-75`), so nothing reaches the form.
- [x] A row can have only one issue: a conflicting-brand note is overwritten by later issues such as "Unmatched item code" (`src/lib/previous-results.ts:52-53`).
- [x] No tests for isolation across sessions, `opname:write` or visibility denial, or that suggestions alone never make an item export-eligible.

Updated 2026-12-29 after commit ca4ea81 (brand lookup in the form; flags, issues, tests).

- `PreviousMapping` has optional `active` (`No. Seri/Produksi Aktif`) and `production` (`Merupakan No. Produksi`) columns, detected by `previousHeaders` and selectable in `PreviousResultsImport.tsx`. A row marked as not tracked offers no suggestions; the flag only gives a `kind` hint in the preview and is never stored (test `src/lib/previous-results.test.ts`).
- Preview rows carry every issue (`issues: string[]`), shown with English and Indonesian labels; a conflicting brand no longer hides the row's suggestions.
- `getStockCountOpnameFormContent` passes the stored brands (conflicts left out) to the form, which writes them to the `Merek Barang` sheet, including codes beyond the item table (test `src/server/stock/opname-form-issue.test.ts`).
- Tests in `src/server/stock/stock-session-access.test.ts` ("Previous Results boundaries"): suggestions stay in their session and codes outside it are refused; no `opname:write` gives 403 and an invisible session 404; readiness blockers and allocations are unchanged by an import.
