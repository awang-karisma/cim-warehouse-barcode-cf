# 02: Independent sessions and safe legacy export

**What to build:** Starting a fresh Opname Session for an item never carries earlier counting decisions forward. Existing history and printing lookup remain intact; prevent known unsafe legacy export behavior immediately. Establish durable actor evidence for the later verification change.

**Blocked by:** None (can start immediately)

**Status:** resolved

Parent: [Stock Opname reconciliation specification](../spec.md). Follow the agreed decisions and testing seams in the parent spec.

- [x] New sessions created through existing supported Snapshot import have Unclassified tracking unless the current input establishes type; never inherit earlier type, ED, entries, counts, receipts or approvals. Two sessions with the same item remain independent.
- [x] Preserve historical completed and active records, creator and available actor evidence, precision, time/lock history, scan idempotency and existing view/delete scopes; do not fabricate verification or missing historical data. Introduce durable contributor evidence for creation and material edits so later slices can use it; preserve provenance for historical limitations.
- [x] Shared catalog code/name/unit lookup and barcode printing still work. Adding or deleting a session cannot erase another session or catalog entry.
- [x] Block known unsafe native export cases immediately on server and UI (unknown tracking treated as None, synthetic dash, missing/invalid allocations). Give actionable blocker details; never represent a historical completed record as newly verified. The new verified-only export lifecycle is introduced in ticket 06/08.
- [x] Maintain a working import/count/list/delete UI and existing authorized lock behavior. Update bilingual terminology/conditions for this slice.
- [x] Test migration on representative legacy data, current public operations, independent same-code imports, scoped deletion and safe export regression; verify relevant D1 constraints in isolation and run targeted UI/workbook tests.

Evidence: focused stock access, NDJSON import, export rows, workbook import, stock Excel rows and UI tests passed (44 tests); TypeScript and scoped oxlint passed. Legacy completion remains available for valid dispatches and unclassified zero counts, while native export rejects them. Isolated local D1 migration and contributor uniqueness/cascade were checked. Historical provenance is incomplete; only creator and scan-event identities are backfilled, never approvers solely from approval. Browser acceptance remains part of integrated human review.
