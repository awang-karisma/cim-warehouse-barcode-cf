# 06: Whole-session verification and RBAC

**What to build:** Operators submit a frozen revision, then authorized reviewers inspect exceptions, verify the whole session or return it for correction using contributor-aware permissions and lock transfer.

**Blocked by:** 03, 05

**Status:** resolved

Parent: [Stock Opname reconciliation specification](../spec.md). Follow the agreed decisions and testing seams in the parent spec.

- [x] Introduce Counting, Submitted and Verified lifecycle, migrate legacy active/history conservatively without inventing verified actors. Existing completed historical results remain inspectable but not falsely eligible for new verified export. Preserve approval actor/time/revision and invalidations.
- [x] Only visible-session Import & Count lock holder submits, after pending/in-flight scan queue resolved. Permit missing counts/tracking on submission; freeze all reconciliation-affecting input and release/suspend counting lock. Server rejects stale/override-token mutations and concurrent wrong-revision transitions.
- [x] Needs Review default with independent filters for quantity differences, missing count, receipts even when matched, incomplete/unknown tracking, tracking discrepancies/inconsistent references, and All items. Review shows sources, numeric differences and receipt detail; no individual approval clicks. Verify only when all quantities resolved including valid Fully Dispatched, allow legitimate shortages/surpluses and incomplete tracking. Accept receipts for exact submitted revision.
- [x] Data-driven role matrix exposes independent Self Approve Active grant; Review verifies/returns non-contributed visible sessions and Self Approve verifies/returns contributed ones. Creator and all material editors count as contributors across lock transfers; pure review/view not contribution. Preserve own/all scopes, existing wildcard; no ordinary role automatically gets Self Approve. Enforce on server and UI.
- [x] Return for correction releases lock; Return and edit additionally requires Import & Count and acquires released lock atomically, without Override Lock. Returning verified invalidates prior approval immediately and creates fresh editable revision. Subsequent editors become contributors; existing lock override applies to held active lock only. Record transitions and reasons/context where provided.
- [x] Existing deletion authorization and stale status guards retained; Counting/Submitted need two confirmations, Verified/legacy finished one. Cascade all session-owned data without affecting others. Replace old complete/reopen behavior for new sessions and prevent pre-verification native export.
- [x] Integration tests cover actor/permission matrix, visibility by ID, stale token/concurrency, scan drain, unresolved counts, full dispatch, tracking-incomplete verification, return-only versus edit, contributor changes, legacy migration and deletion; UI tests for filters, states, dialogs and permissions.

## Evidence

Integrated into `dev` at `53cb8bb`. The combined stock access, Stock Opname UI, importer UI and export-row run passed 78 tests, and TypeScript passed. Backend migrations 0001–0011 applied to isolated D1. Verification UI was exercised in the real Solid DOM fixture; the full browser workflow remains part of ticket 10.
