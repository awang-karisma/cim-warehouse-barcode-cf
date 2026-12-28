# Show actionable item errors and gate ordinary Accurate Import

Status: resolved (implemented in commit ca4ea81)
Blocked by: 03

Apply [review](../spec.md#pending-movements-and-review) and [export](../spec.md#verified-exports) rules to the ordinary workflow. Preserve server authority and existing review and export permissions.

## Acceptance

- [ ] Remove the standalone readiness panel. Show badges on affected items, actionable details and reference confirmation on selection, physical and remaining differences, and editable item notes. Preserve filtering, review actions and access to downloads.
- [ ] A nonzero remaining variance blocks Accurate Import even on direct requests. A fully explained difference does not. Verification and Reconciliation Report remain available under their normal rules. Show exact reasons and remedies for tracking errors.
- [ ] Warn rather than block on changed serial sets with valid complete evidence. Keep incomplete or conflicting allocations blocked. Verify the exact eight-column result for Lots, serials, zero stock and untracked items.
- [ ] Keep detailed evidence in Reconciliation Report without variance or discrepancy messages. Cover stale revisions, permission boundaries and both language versions of the review UI.

## Comments

Verified 2026-12-28 against `dev` at 11a7410. Implemented in commits eac5b8c and b3201f9.

- Met: the standalone panel is gone. Item details are portaled into the selected item (`src/pages/opname/ExportReadiness.tsx:191-204`), and row badges count blockers and warnings (`src/pages/opname/TrackingStep.tsx:993-997`). The item shows physical and remaining differences (`:475`) and has editable notes (`:480-482`, `saveStockItemNotes` at `src/lib/stock-functions.ts:477`). Filters are unchanged.
- Met: a nonzero remaining variance blocks the Accurate Import (`src/server/stock/repository.ts:614`), and direct requests hit the same gate (`:649`). A fully explained difference stays exportable (test `stock-session-access.test.ts:618-631`). Changed serial sets now warn instead of block (`repository.ts:612`, tests `:476, :501`).
- Met: the Reconciliation Report header has no blocker or variance columns (test `stock-session-access.test.ts:283-284`).

### Remaining gaps

- [x] New receipt messages have no Indonesian text: `Check incoming identifier … against the physical count`, `Allocate incoming and outgoing units separately…` (`src/lib/stock-export-readiness.ts:88, 128`) and the `Pending receipts exceed the physical count` / `Enter the arrival date and sender…` errors (`src/server/stock/repository.ts:1513, 1552`). `issue()` in `ExportReadiness.tsx` does not map them.
- [x] No direct-request test that `getStockExportRows` returns 409 for a nonzero variance. Only `ready: false` is asserted (`stock-session-access.test.ts:461`).
- [x] The review UI is not tested in either language.

Updated 2026-12-29 after commits ca4ea81.

- Readiness and movement messages are translated in one place, `localizeStockMessage` (`src/lib/readiness-messages.ts`), used by `ExportReadiness`, the Stok Opname Form and `LocalOpname` error toasts. It covers the incoming-identifier and incoming/outgoing allocation blockers and the `Enter the arrival date and sender…`, `Pending receipts exceed the physical count` and other movement errors (test `src/lib/readiness-messages.test.ts`).
- `stock-session-access.test.ts` "refuses a direct Accurate Import request for a nonzero remaining variance": 10/13/receipt 2 verifies, `getStockExportRows` and `recordStockExport` return 409 with nothing recorded, and the Reconciliation Report is available.
- `ExportReadiness.ui-test.ts` "selected item review" renders the blockers, warnings and Reconciled Quantity in English and Indonesian.
