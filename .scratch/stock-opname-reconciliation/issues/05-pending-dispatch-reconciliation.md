# 05: Pending Dispatch reconciliation

**What to build:** Counting staff record actual receipt-only deliveries for any item, and see proposed reconciled quantities and exceptions before the session is verified.

**Blocked by:** 04

**Status:** ready-for-agent

Parent: [Stock Opname reconciliation specification](../spec.md). Follow the agreed decisions and testing seams in the parent spec.

- [ ] Import & Count plus visible editable session and Counting Lock permits create/edit/remove Pending Dispatch for every Tracking Type, before/after a physical count, including uncounted/zero-count items. No Review requirement for recording. Record actor as contributor.
- [ ] Capture required item, positive quantity, unique receipt reference and recipient, optional notes and actual Lot/Serial/ED. One receipt may contain multiple items; prevent duplicate receipt/item within session. Validate optional allocations and known serial integrality without requiring every dispatched unit to be identified.
- [ ] Distinguish physically departed but unposted goods from packed/approved or posted goods. Explain correct physical count first when goods leave after counting, so dispatch does not duplicate counted stock.
- [ ] Show Physical Quantity, proposed dispatch total and proposed reconciled quantity separately; do not imply approval. Recognize Fully Dispatched without synthetic zero only for uncounted items with exactly positive expected quantity covered by receipt evidence. Partial/overage/no dispatch remains unresolved; subsequent actual count takes precedence.
- [ ] Show clear text and numeric Matched, Reconciled by dispatch, Fully Dispatched, Shortage, Surplus, Missing count independently of tracking readiness. Preserve legitimate differences, receipt source/details and legacy evidence; no individual dispatch approval lifecycle. Whole-session approval follows ticket 06.
- [ ] Test untracked/tracked/unknown and fully/partially dispatched cases, explicit zero, duplicates, optional details, corrections, counts+receipts, lock/visibility and atomic persistence; verify focused UI and shared reconciliation calculations.
