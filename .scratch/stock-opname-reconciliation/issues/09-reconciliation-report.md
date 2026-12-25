# 09: Detailed Reconciliation Report

**What to build:** An authorized export operator downloads a separate detailed workbook for a verified revision even when the native import is blocked by incomplete tracking.

**Blocked by:** 08

**Status:** resolved

Parent: [Stock Opname reconciliation specification](../spec.md). Follow the agreed decisions and testing seams in the parent spec.

- [x] Visible Verified Session plus Export allows separate Reconciliation Report even when Accurate Import is blocked; maintain server authorization and exact revision snapshot guarantees. Clearly distinguish this review/report output from Accurate native import, without asserting it was posted externally.
- [x] Include warehouse/cutoff and input provenance, item expected/physical/dispatch/reconciled quantities, explicit missing vs zero and Fully Dispatched, differences/statuses; actual observed tracking vs reused accounting allocations, relevant reference inconsistency and unresolved blockers.
- [x] Include delivery receipt, recipient, notes, optional tracking and ED, applicable missing/different/new-lot ED flags, verification actor/time/revision and relevant history. Preserve legitimate variance; no invented dates or hidden corrections. Distinguish required follow-up in Accurate from the native import capabilities.
- [x] Reuse revision-safe history established by 08 with a distinct report output type, no false claim of Accurate native export when only the report was downloaded. Maintain the additional reopening warning for native export history.
- [x] Workbook/public-operation and UI tests assert consumer-visible cells, distinct output/readiness/permissions, stable revision and history, preserved incomplete data and no native export bypass. Verify EN/ID labels and mobile access.

## Comments

- 2026-12-25: Delivered in 2571b4f (reconciliation report in `src/lib/warehouse-xlsx-export.ts` and `src/server/stock/repository.ts`); validated end to end in ticket 10 acceptance.
