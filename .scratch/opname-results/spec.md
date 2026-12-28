# Stock Opname: movements, results and authorized Excel correction

Status: ready-for-agent

Scope: `/opname`, from Snapshot import to a verified result and Accurate Import. This specification supersedes the earlier reconciliation rules for nonzero variance, changed serial sets and verified-session correction. Keep the existing warehouse, cutoff, session independence, Blind Mode, Counting Lock, review and export boundaries except for the explicit [Session Replacement decision](../../.docs/adr/0003-authorized-session-replacement.md). No posting to Accurate. No changes to barcode imports.

## Import workflows

Use one reusable popup for the Snapshot and optional Previous Results imports. Keep file selection, starting row, column mapping, preview, errors and confirmation inside it. Suggest mappings but allow correction. Show source row numbers and preview the values that will actually be applied. Cancel leaves the session unchanged.

- **Snapshot:** Keep separate quantity and unit columns as the default. Offer a per-import `Quantity includes unit` setting in native and mapped paths. Suggest it for `Multi Unit`. Split `3 PCS` into `3` and `PCS`, using the existing signed decimal, range and unit rules. Reject missing parts and multiple pairs such as `2 BOX 3 PCS` with an actionable row error. Do not convert units. Preserve native warehouse/cutoff checks and separate-column validation.
- **Previous Results:** Offer an optional action in Opname Process for any prior Stock Opname, not just last month. Accept the Stok Opname Form or eight-column Accurate Import, including an optional ninth `Tanggal Kedaluwarsa` column. Map item code and identifiers, optionally dates and tracking flags. No old quantity is required. Match only by trimmed, case-insensitive `Kode Barang`, preserving leading zeros. Report unmatched, skipped and conflicting rows. Keep old Lot Numbers, Serial Numbers and dates as suggestions only. Strip quantity annotations after parsing; never import an old count, status, movement, allocation or tracking classification. Never replace the current Tracking Reference or existing observations. Require staff to confirm current identifiers, dates and Lot quantities. Do not suggest `-` as an identifier.
- **Brand lookup:** Carry forward the entire previous `Merek Barang` sheet if present; otherwise use a separate A:B list headed `Kode Barang` and `Nama Merek Barang`. The list can extend beyond the item table. Never join by row position or infer brands from the main table. A table may start at A or C; prefer the code beside `Nama Barang`, not the lookup code. Preserve text codes. Flag conflicting brands, leave those matches blank and continue. No brand editing or dependency on brand for stock validation.

## Pending movements and review

In Tracking & Dispatch Allocation, offer Pending Dispatch and Pending Receipt in the same section. Keep dispatch evidence. For a receipt require arrival date, reference, supplier/sender and positive quantity; display its negative effect. Record notes and optional movement tracking. A movement represents a real transaction not yet posted in Accurate, not a balancing entry. Retain the original Physical Quantity. Post movements in Accurate only after processing Stock Opname.

Reconciled Quantity = Physical Quantity + Pending Dispatches - Pending Receipts. Compare that result to the Snapshot. Show both the physical difference and the remaining Quantity Variance. Preserve the existing Fully Dispatched exception; do not infer zero from an absent count or use a receipt to satisfy a missing count. Reject impossible quantities, including receipts exceeding physical stock.

| Snapshot | Physical | Receipt | Dispatch | Reconciled | Form Fisik | Status | Accurate Import |
|---:|---:|---:|---:|---:|---:|---|---|
| 10 | 13 | 3 | 0 | 10 | 10 | SESUAI | 10 |
| 10 | 13 | 2 | 0 | 11 | 13 | TIDAK SESUAI | Blocked |
| 10 | 8 | 0 | 2 | 10 | 10 | SESUAI | 10 |
| 10 | 8 | 0 | 1 | 9 | 8 | TIDAK SESUAI | Blocked |
| 10 | 13 | 0 | 0 | 13 | 13 | TIDAK SESUAI | Blocked |

These are ordinary results with otherwise valid tracking. A nonzero remaining variance blocks Accurate Import, not verification or the human-readable exports. This replaces the earlier warning-only proposal. Keep the physical value in `Fisik` when the difference is only partly explained. A fully explained difference uses the Snapshot value. Leave an unresolved quantity/status blank rather than inventing a count.

### Tracking

Use current physical observations and documented movements. Add outgoing units to the accounting allocation; subtract incoming units from the physical allocation. Unknown movement identifiers may display `-` in the app only. Accurate creates a real Lot for a literal dash. Never emit it as a Lot or Serial Number.

- If all 13 physical units are Lot A and 3 arrived unposted, allocate 10 to A. With multiple possible allocations, use a compatible current Tracking Reference to suggest a unique difference and ask for confirmation. Example: reference A x 6, B x 4; physical A x 6, B x 2; dispatch 2: suggest B x 2. If ambiguous, ask staff to allocate the missing units. Never infer them from Previous Results.
- Keep ordinary checks for classification, applicable dates, real identifiers, full coverage, conflicts and unique whole-unit serials. Changed serial sets with complete valid evidence are warnings, not a blanket block. Recheck confirmations after changes. Zero tracked stock has no identifiers.
- Remove the standalone Accurate Import Readiness panel. Show a badge on each affected item, with descriptive errors, warnings, next steps and reference confirmation in the selected item. Keep authoritative export checks on the server. Add editable item notes. Preserve review filters, permission checks and export actions.

## Verified exports

All downloads require session visibility, `opname:export` and the current Verified Session revision. Keep the two human-readable downloads available despite Accurate blockers. Use one final result across exports; only the Stok Opname Form reports discrepancies. When differences are unresolved there is no Accurate workbook: the form's `Fisik` is the actual count, not a partially adjusted value.

- **Reconciliation Report:** Keep detailed evidence, document references, dates, physical observations and tracking provenance. Remove variance and discrepancy messages. Do not misrepresent a replacement as a new physical observation.
- **Accurate Import:** One row per item, exactly `Nama Barang`, `Kode`, `Unit`, `Kuantitas`, `No. Seri/Produksi Aktif`, `Merupakan No. Produksi`, `Nomor Unik/Produksi`, `Kuantitas Nomor Produksi`. No ED, notes or brand. For Lots use `YA`, `YA`, `lot1;lot2;lot3`, `2;3;5`. For serials use `YA`, blank, `SN1;SN2`, blank. Preserve existing untracked encoding. Never disable tracking to bypass validation.
- **Stok Opname Form:** Human-readable results, not a blank worksheet or an Accurate template. Use the November workbook's main table with company heading and session date, starting in A, one item per row. No old form number or embedded lookup. Headers in order: `No.`, `Nama Barang`, `Kode Barang`, `Merk Barang`, `Kuantitas`, `Satuan`, `Fisik`, `Sesuai/Tidak Sesuai`, `Expired Date`, `No. Lot`, `Keterangan`, `Catatan`. Use the Snapshot for `Kuantitas`. If lookup data exists, include `Merek Barang` and an exact-match VLOOKUP on the item code with blank on failure; otherwise leave brand blank.

Use reconciled tracking, not the unadjusted physical list. Show known entries and explain gaps when unresolved. For Lots use `lot1 (2);lot2 (3);lot3 (5)` with `2027-01-31 (2);- (3);2027-06-30 (5)` in `Expired Date`. Preserve order and one date position per Lot, including repeated dates. A dash here means unknown date only. For serials use `SN1;SN2` and aligned dates without counts. Keep the existing Tracking Type. Use one line per movement in `Keterangan`, e.g. `3 dari PT. A` or `2 dikirim ke Puskesmas A`, then remaining variance such as `Selisih +1 PCS` and tracking issues. Use `Catatan` for operator notes. Leave empty fields blank.

## Session Replacement

Separate action for an edited Stok Opname Form, never the Previous Results importer. Require visible Verified Session and explicit `opname:replace` permission, not granted automatically to existing operators or reviewers. Export remains a separate permission.

1. Record each issued form and embed a server-signed identity bound to the session, revision and original item list. Lock all cells except `Fisik`, `Sesuai/Tidak Sesuai`, `Expired Date`, `No. Lot`, `Keterangan` and `Catatan`. Protect the lookup and identity. Do not rely on Excel protection, file names or a client assertion. A copied signature cannot prove who edited the file.
2. Check the issuance and immutable data server-side. Allow renamed files and reordered rows. Reject missing, invalid, stale or foreign identity, changed stock fields, duplicate, missing or extra items, unsafe formulas in input cells and unreadable data. Compare by code, not row order. Ignore visual brand data for stock decisions. Report row and code for each actionable error.
3. Require every status to be `SESUAI` after trimming and case normalization. Reject the whole upload if any is blank, invalid or `TIDAK SESUAI`. Never recalculate acceptance. Require an encodable final quantity and complete tracking for the existing type. For Lots, `No. Lot` counts must sum to `Fisik`. Allow blank ED or a date without a count; reject a supplied conflicting count and identify the Lot. Regenerate counts on export. Reject duplicate serials, ambiguous identifiers and invalid allocations. A tracked zero has no identifiers. Unknown type must be resolved in the app. Validate the resulting eight-column workbook before applying.
4. Preview the session, revision, changed count and before/after values. Warn prominently that the operation replaces the entire result and cannot undo an earlier Accurate import. Highlight prior Accurate downloads. Require the operator to type the session ID. Recheck permission, exact reviewed content, issue identity and revision at confirmation. Reject races and replay without partial writes.
5. Replace the active result, tracking and notes atomically. Preserve the previous revision, original counts, structured movements and evidence as read-only history. Record actor, time and source form. Advance the revision and invalidate previous forms. Never parse movement prose into transactions or apply old movements again.
6. The accepted `Fisik` is final even when unequal to `Kuantitas`. No extra reason, review or approval. Bypass ordinary variance, reference, ED and serial-change locks after successful validation. Preserve `SESUAI` and staff notes in subsequent forms without generating new discrepancy text. A corrected 13 against 10 exports 13, not 10 or 11. Retain audit visibility of the difference. Ordinary edits still require returning to counting.

## Delivery

Implement the six issues in `issues/`. Keep English and Indonesian UI and documentation aligned, including affected screenshots per `scripts/docs-screenshots/README.md`. Verify the full Excel round trip with an issued form, deliberate correction, replacement, and inspection of the resulting Accurate workbook. Use isolated fixtures, not production stock.
