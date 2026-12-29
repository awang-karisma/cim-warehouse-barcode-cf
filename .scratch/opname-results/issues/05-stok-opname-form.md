# Issue a protected Stok Opname Form for a Verified Session

Status: resolved (implemented in commit ca4ea81)
Blocked by: 02, 04

Implement [Verified exports](../spec.md#verified-exports) and the issuance contract in [Session Replacement](../spec.md#session-replacement). Make the workbook available even when Accurate Import is blocked. Define a shared parser and formatter contract with issue 06.

## Acceptance

- [ ] Verify the company heading, session date, 12-column table starting in A, one row per item and no Accurate-only columns. Use a separate lookup sheet and exact-match VLOOKUP with blank fallback, or blank brands without a lookup.
- [ ] Check all quantity examples, unresolved tracking, short movement lines, remaining variance in `Keterangan` and operator notes in `Catatan`. Include Lot and ED counts, unknown date positions and serials without counts. Round-trip the form through Previous Results without importing old counts.
- [ ] Record server-signed issuance bound to the exact verified revision and original item list. Enforce visibility and export permission. Protect the identity, stock fields and lookup. Verify only the six specified correction fields are editable in Excel.
- [ ] Exercise stale export attempts and inspect generated workbook values, formulas and protection. Keep the existing Accurate template unchanged.

## Comments

Verified 2026-12-28 against `dev` at 11a7410. Partly implemented in commits b3201f9, 468b761 and 77d7570.

- Met: the workbook has a heading, a session date and 12 headers from column A at row 3 (`src/lib/opname-form.ts:51-66, 124-152`). G:L are unlocked and other cells locked, with sheet protection, structure protection and a very hidden `Identity` sheet (`src/lib/form-protection.ts`, test `src/lib/opname-form.test.ts:85-101`). The VLOOKUP has a blank fallback (`opname-form.ts:133-135`). The signed issuance is bound to session, revision, nonce and item list, and requires `opname:export` (`src/server/stock/session-replacement.ts:355-370`, `src/lib/stock-functions.ts:188-196`). The form stays available while the Accurate Import is blocked (`ExportReadiness.tsx:177`).

### Remaining gaps

- [x] Form rows are built in the browser from the raw line (`src/pages/opname/ExportReadiness.tsx:54-75`), not from the server's final result. The server ignores them (`session-replacement.ts:363` `void rows`).
- [x] `Fisik` is always `counted_qty`. A fully explained difference must show the Snapshot value, so 13 with a receipt of 3 should show 10. Status comes only from `variance === '0'`.
- [x] `No. Lot` uses the unadjusted physical `tracking_entries` instead of reconciled allocations.
- [x] `Expired Date` comes from `expiration_entries` (untracked items only) with no counts, so Lot/ED positions such as `2027-01-31 (2);- (3)` are never produced.
- [x] `Keterangan` joins movements with a literal backslash-n (`'\\n'`, `ExportReadiness.tsx:66`). It has no `Selisih +1 PCS` remaining-variance line and no tracking-issue text.
- [x] Brands are never passed, so the lookup sheet is never produced. The sheet is named `Lookup`, not `Merek Barang` (`opname-form.ts:161-169`).
- [x] The company heading uses `warehouse_name`, not a company name.
- [x] The form download is not recorded in export history, and no test covers a stale or forbidden form download.
- [x] No test round-trips the form through Previous Results, and the quantity examples are not exercised in the form.

Updated 2026-12-29 after commit ca4ea81 (server-built form; company name).

- `issueStockOpnameForm(id, revision, snapshotNonce)` requires visibility and `opname:export`, pins the verified revision and nonce (409 otherwise), builds the rows on the server with `buildStokOpnameFormRows` (`src/lib/opname-form-rows.ts`) from `readStockCountExportReadiness`, signs the identity, records a `stok_opname_form` entry in `stock_count_export_history` (`migrations/0019_stok_opname_form_history.sql`) and returns rows, brands and filename. The browser only renders them (`ExportReadiness.downloadForm`). The accepted Session Replacement result (quantity, `SESUAI`, accepted `Keterangan`) is kept in later forms.
- `Fisik`: accepted quantity; Snapshot value when the variance is 0 (fully explained or Fully Dispatched); the count when unexplained; blank with a blank status when unresolved. `No. Lot` and `Expired Date` use the reconciled allocation for an explained result and the counted entries otherwise, with one date position and count per Lot (`- (3)` for an unknown date) and serial dates without counts; dates are blank when no entry has one. `Keterangan` has real line breaks: one line per movement (`3 dari PT. A`, `2 dikirim ke Puskesmas A`), `Selisih +1 PCS`, then tracking blockers in Indonesian. The cell wraps.
- The lookup sheet is `Merek Barang` (protected) with `=IFERROR(VLOOKUP(C4,'Merek Barang'!$A:$B,2,FALSE),"")`; without lookup data the brand is blank and no sheet is written.
- The heading uses `stock_count_sessions.company_name` (`migrations/0020_session_company_name.sql`), read from row 1 of a native Accurate Snapshot report (`nativeCompanyName`) and sent as optional import metadata. Mapped imports have no company name, so their heading falls back to the warehouse name.
- Tests: `src/lib/opname-form-rows.test.ts` (spec quantity table, unresolved count, Fully Dispatched, Lots, dispatched Lots, serials, untracked dates, no dash, accepted result); `src/server/stock/opname-form-issue.test.ts` (server rows, brands, company name, history, available while Accurate Import is blocked, stale/unverified/forbidden/invisible requests recording nothing, workbook values, VLOOKUP and lookup sheet, round trip through `parsePreviousResults` with identifiers and dates only, acceptance by Session Replacement review); `src/lib/opname-form.test.ts` (sheet name, protection, line breaks, no lookup); `ExportReadiness.ui-test.ts` (download renders server rows, stale rejection).

Follow-up (not an acceptance criterion): for an untracked item whose difference is explained by movements, `Expired Date` still lists the counted date quantities (for example `2027-01-31 (13)` with `Fisik` 10), because a receipt or dispatch without a date cannot be assigned to one. Correcting such a row before Session Replacement is needed, since the upload requires date quantities to fit `Fisik`.

2026-12-29: [Session Replacement browser verification](06-session-replacement.md#browser-round-trip-and-lot-date-fix) confirmed that a fresh form after reload preserves the accepted `Fisik`, `SESUAI`, `Keterangan` and `Catatan`. The corrected Lot counts and dates stayed aligned. The workbook edit used openpyxl, not desktop Excel.
