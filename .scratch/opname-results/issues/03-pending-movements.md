# Reconcile Pending Receipts and Pending Dispatches

Status: resolved (implemented in commit ca4ea81)
Blocked by: none

Implement the movement records, arithmetic and tracking allocation in [Pending movements and review](../spec.md#pending-movements-and-review). Keep existing dispatch data and review protections. Provide item-level results for issues 04 and 05.

## Acceptance

- [ ] Record incoming date, reference, sender, quantity and optional notes/tracking alongside dispatches. Enter a positive receipt quantity and display its negative effect. Preserve the Physical Quantity and evidence across reload, submission, verification and return to counting.
- [ ] Exercise every reconciliation example, mixed directions, fractional units, missing counts, Fully Dispatched and receipts exceeding physical stock. Never double-count a movement or infer an absent physical count.
- [ ] Add outgoing allocations and subtract incoming ones. Resolve a single Lot directly. Suggest uniquely supported allocations from the current Tracking Reference and require confirmation. Invalidate stale confirmations. Ambiguous allocations require operator action.
- [ ] Verify unknown identifiers, multiple Lots, serial changes, duplicates, conflicting dates and zero stock. Never export a dash or use Previous Results as proof. Preserve existing session isolation and access controls.

## Comments

Verified 2026-12-28 against `dev` at 11a7410. Implemented in commit eac5b8c.

- Met: a receipt records direction, arrival date, reference, sender, quantity, notes and tracking (`migrations/0016_pending_movements.sql`, `src/server/stock/repository.ts:1505-1570`). Arrival date and sender are required (`:1513`). The UI shows a negative effect (`src/pages/opname/TrackingStep.tsx:787-795, 818-839`).
- Met: Reconciled = Physical + Dispatch - Receipt (`src/lib/stock-reconciliation.ts:6-17`). Fully Dispatched is not triggered by receipts, and a receipt above the physical count gives `null` and is rejected on write (`src/server/stock/repository.ts:1552`).
- Met: receipts are subtracted from the physical Lot allocation, and a single Lot resolves directly (`src/lib/stock-export-readiness.ts:77-95`). Serial and other receipt allocations are validated (`:96-129`). Test: 10/13/3 exports A x 10 (`src/server/stock/stock-session-access.test.ts:618-631`).

### Remaining gaps

- [x] No suggestion of a uniquely supported allocation from the current Tracking Reference (the A x 6, B x 4, dispatch 2 → B x 2 case). Readiness only blocks with "Choose incoming Lots…" or accepts a full reference confirmation (`src/lib/stock-export-readiness.ts:96, 120-129`).
- [x] Only one reconciliation example is tested. Not covered: 10/13/2 → 11, 10/8/dispatch 2, 10/8/dispatch 1, 10/13/0, mixed directions, fractional units, missing count with a receipt, and Fully Dispatched with a receipt. `calculateStockReconciliation` has no unit tests.
- [x] No tests for receipt cases with unknown identifiers, multiple Lots, serial changes, duplicates, conflicting dates or zero stock. No test that movements survive submit, verify and return to counting.
- [x] User docs still describe dispatch only: `docs/src/content/docs/stock/sessions.mdx` and its `id/` copy have "Record Pending Dispatches" with no Pending Receipt, and `results.mdx:34` says Reconciled "adds dispatches".

Updated 2026-12-29 after commit ca4ea81.

- `assessAllocation` (`src/lib/stock-export-readiness.ts`) computes the difference between a compatible Tracking Reference and the actual allocation. With exactly one undocumented dispatch (or receipt) and a difference that explains it in one way, it returns `suggestions` and a warning (reference A×6, B×4, physical A×6, B×2, dispatch 2 → B×2; receipts take the units from counted Lots). Otherwise it adds "Allocate the missing … : the Tracking Reference does not identify a unique difference". Compatibility (warehouse, cutoff, unit, item identity) comes from `readStockCountExportReadiness`. Nothing is applied until the operator chooses **Record suggested units** (`ExportReadiness`, `handleApplySuggestion` in `LocalOpname.tsx`), which records the units on the movement; later edits are re-evaluated from the recorded evidence.
- Tests: `src/lib/stock-reconciliation.test.ts` (spec table, mixed directions, fractions, missing counts, Fully Dispatched, receipts above the count, Blind Mode); `src/lib/stock-export-readiness.test.ts` (suggestions, ambiguity, unknown incoming identifiers, several Lots, serials, duplicates, conflicting dates, dash, zero stock); `src/server/stock/stock-session-access.test.ts` (suggestion through the repository, incompatible reference, movements and Physical Quantity kept through submit, verify and return to counting).
- Docs: `stock/results.mdx` and `id/stock/results.mdx` now have "Record Pending Dispatches and Pending Receipts", the formula, the example table and the suggestion.
