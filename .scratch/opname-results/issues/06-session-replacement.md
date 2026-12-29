# Replace a Verified Session from its edited Stok Opname Form

Status: ready-for-agent
Blocked by: none (05 resolved)

Implement [Session Replacement](../spec.md#session-replacement) and the [authorization decision](../../../.docs/adr/0003-authorized-session-replacement.md). This is a final decision, not a return to counting or a second approval request.

## Acceptance

- [x] Introduce explicit `opname:replace` without automatic grants. Require session access and enforce both on the server. Keep export permission independent.
- [x] Accept renamed and reordered issued forms. Reject unsigned, forged, stale, foreign and replayed forms, changed original fields, missing/extra/duplicate codes, unsafe formulas and any row not marked `SESUAI`. Show actionable row and code details. Invalid uploads leave the session untouched.
- [ ] Preserve Tracking Type. Validate final quantities, Lot totals, ED count conflicts, missing dates, unique serials, zero stock and native workbook encoding. Reject invalid inputs before replacement. Do not require a note or current reference agreement.
- [x] Show before/after values and the irreversible-effect warning, including previous Accurate downloads. Require typed session ID. Recheck the reviewed data, permission and revision at commit. Test concurrent replacement, revoked access and revision races.
- [x] Replace the complete result atomically, retain read-only history and audit actor/time/form, invalidate old forms, and never reapply old movements. Check the replacement survives reload and is immediately exportable with the proper permission.
- [ ] Download a real form, edit it in Excel, reupload, and inspect the resulting Accurate workbook. With Snapshot 10, physical 13 and receipt 2, accepting `SESUAI` at 13 must export 13, not 10 or 11. Confirm subsequent forms retain the decision and notes. Verify the native eight-column schema, no ED and no dash identifiers.
- [x] Update bilingual workflow docs and affected screenshots per repository guidance. Check the complete path in the UI and with isolated workbook fixtures.

## Comments

Verified 2026-12-28 against `dev` at 11a7410. Partly implemented in commits eac5b8c (permission), b3201f9 (service), 468b761 and 77d7570 (UI and docs).

- Met: `opname:replace` exists (`src/domain.ts:59`, `src/pages/RoleManagement.tsx`) with no migration grant. It is enforced on the server for preview and replace together with session visibility (`src/lib/stock-functions.ts:198-216`).
- Met: the signature is checked by HMAC and the issuance by session, revision, nonce and original item list, with replay blocked by `used_at` (`src/server/stock/session-replacement.ts:336-352`). Rows match by code in any order. The server rejects changed name, unit, quantity or tracking type, duplicate, unknown or missing codes, statuses other than `SESUAI`, and invalid Lot, serial or date input (`:238-313`). Formulas in G:L are rejected (`src/lib/opname-form.ts:322-324`).
- Met: replacement writes counts, tracking, notes, revision, audit history (`stock_count_session_replacements`) and issuance invalidation in one batch guarded by revision and nonce (`session-replacement.ts:392-429`, `migrations/0017_session_replacement.sql`). Tests: `src/server/stock/session-replacement.test.ts:73-100`.

### Remaining gaps

Updated 2026-12-29 after commit 46deb20 (server rule, tests, UI and docs).

- [x] **Accepted `Fisik` is final.** `migrations/0018_session_replacement_acceptance.sql` stores `accepted_micros`, `accepted_status`, `accepted_keterangan`, `accepted_basis`, `accepted_revision`, `accepted_by` and `accepted_at` per line. `assembleLines` (`src/server/stock/repository.ts`) uses the accepted quantity as Reconciled Quantity (variance `0`, status `accepted`, `accepted_result` with the Snapshot difference) while `acceptanceBasis` (`src/lib/stock-acceptance.ts`) still matches the line's count, tracking, dates, movements and classification. `assessAcceptedAllocation` replaces the variance, reference, ED and serial-change checks for those lines in readiness, Accurate Import and the Reconciliation Report. Pending movements stay attached as history and are never applied again. An ordinary edit after a return to counting changes the basis and ends the acceptance for that line. Test: 10/13/2 exports 13 (`src/server/stock/session-replacement-flow.test.ts`).
- [x] Accepted `SESUAI` and `Keterangan` are stored (`accepted_status`, `accepted_keterangan`); `Catatan` alone goes to `item_notes`. `downloadForm` reuses the accepted `Keterangan`, and the status stays `SESUAI` through variance `0`.
- [x] The `window.prompt` flow is replaced by `SessionReplacementDialog` with before/after values, the irreversible-effect warning, previous Accurate downloads (all revisions), retained movements, typed session ID and per-row errors, in English and Indonesian.
- [x] Replace from Form appears for `opname:replace` on a Verified Session without `opname:export`; readiness is not loaded without review, self-approve or export.
- [x] Error rows are Excel rows (`sourceRow` from `parseStokOpnameFormWorkbook`, else index + 4). `DomainError.details` reaches the client through `WarehouseResult.details` (previously a `SessionReplacementError` became a 500).
- [x] Tests for forged, foreign, stale, truncated and replayed identities, reordered rows, changed fields, missing, extra and duplicate codes, statuses, formulas, dash identifiers, concurrent replacement, revision races, revoked access, the `opname:replace` / `opname:export` / visibility boundary, and a round trip through `buildStokOpnameFormWorkbookBlob`, `parseStokOpnameFormWorkbook` and `buildExportWorkbookBlob` (13, eight columns, no dash). UI tests in `src/pages/opname/ExportReadiness.ui-test.ts`.
- [x] Revision history is shown read-only as Session Replacement history (`getStockSessionReplacementHistory`). Every earlier form is rejected after a replacement: the used issuance by `used_at`, the others by `invalidated_at` and the revision check.
- [x] Docs: the Stok Opname Form section no longer splits the numbered procedure (en and `id/`); a numbered Session Replacement procedure and the permission rows were added; `opname-export-actions` was refreshed.
- [ ] Manual check: edit an issued form in Microsoft Excel and repeat the upload and download. The browser run used openpyxl to edit the downloaded file.
- [x] Check the complete replacement path in the running app UI, including reload and both downloads.
- [x] The local seed issues a signed form for the verified session. Both languages show the Lot date conflict and corrected replacement preview without committing a replacement.
- [ ] The resulting eight-column workbook is not built during validation; encodability is checked per row in `normalizeRows`, and `assertNativeExportSnapshot` rechecks on export.
- [x] Form rows for the download are still built in `ExportReadiness.downloadForm` (issue 05 owns this). Done in commit ca4ea81: the server builds them in `issueStockOpnameForm`.

### 2026-12-29: Accurate test account and local browser

Reused the existing Docs Mock Data order `OPO.00001` (Dalam Penghitungan). Exported both native reports at the 29 December cutoff and imported 20 items for GUDANG PUSAT through `/opname` into isolated D1. Recorded fixture counts via the app's server functions, submitted and verified revision 1. Nothing was posted to Accurate.

The browser rejected the edited signed form at row 4, `LFN485`: the first Lot changed from 31 to 32 but the corresponding ED count remained 31. The dialog reported the conflict and no replacement was applied. The successful Excel round trip and reload remain open. For a fresh form, change the ED count to 32 as well or leave ED blank. The live report has no item at 10; use a separate fixture for the 10/13/receipt 2 case.

Focused Vitest: 39 passed across `session-replacement`, `session-replacement-flow`, `opname-form-issue`, `opname-form` and `ExportReadiness.ui-test`. The automated workbook check is not a manual Excel pass.

### Browser round trip and Lot date fix

2026-12-29: Ran two isolated sessions in visible Chromium. Counts, submission and verification used the app's server functions. The browser imported the Snapshots, downloaded signed forms, uploaded renamed files edited with openpyxl, confirmed by session ID, reloaded and downloaded both outputs.

- `OAQ117`: Snapshot 10, physical 13, Pending Receipt 2. Accurate Import was blocked at 11. The preview showed 11 → 13 and one retained movement. The accepted result exported 13 after reload.
- Saved Accurate reports, 20 items: corrected `LFN485` from 49 to 50 BOX with Lot and date counts 32 and 18. The preview warned about one previous Accurate download. It initially counted eight changes because uploaded Lot dates were also copied to the standalone expiration list. With dates kept on the Lots, only `LFN485` appeared and 19 items were unchanged. History ignores redundant totals in older records without rewriting them.
- Both Accurate workbooks had the exact eight headers, one row per item, no ED column and no dash identifiers. Fresh forms preserved `SESUAI`, `Diterima` and `Dihitung ulang`.
- 41 focused tests passed across five files, including unchanged dated Lots, genuine date edits and older audit records. Both browser scenarios passed. Desktop Excel, dialog screenshots and pre-commit workbook construction remain open.

The English and Indonesian results guides now show how to correct Lot and expiration quantities, with `opname-replacement-invalid` and `opname-replacement-preview` captures. The remaining checks are desktop Excel and constructing the native workbook before replacement.
