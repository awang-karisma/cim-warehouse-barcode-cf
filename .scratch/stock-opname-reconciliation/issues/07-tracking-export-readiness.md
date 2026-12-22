# 07: Confirm tracking allocations and export readiness

**What to build:** Reviewers can explicitly reconcile actual and accounting tracking data, and see exactly why a verified session is or is not ready for the native Accurate result.

**Blocked by:** 06

**Status:** ready-for-agent

Parent: [Stock Opname reconciliation specification](../spec.md). Follow the agreed decisions and testing seams in the parent spec.

- [ ] Explicit current-session reference reuse/allocation decision before verification, with visible provenance distinct from physical observations and optional dispatch identifiers. Allow consistent complete reference allocation only when its total matches proposed reconciliation and it does not contradict observations, documented dispatch tracking, required type, warehouse/unit or dates.
- [ ] Never guess a lost/new Lot or Serial when quantity changes or identifiers conflict. Missing/inconsistent reference cannot automatically be reused. Complete actual plus dispatch allocations may resolve the result despite stale reference. Show item-specific required corrections and compare source totals/identifiers.
- [ ] Compute server-authoritative export readiness from confirmed type, resolved quantities, valid real identifier allocation across the full reconciled quantity, applicable physical ED and conflicts. Unknown type or unidentified required quantity blocks native export, not counting or quantity verification. No synthetic dash, false None or fabricated dates; flag missing/different/new-lot ED.
- [ ] Verified — Tracking incomplete is a derived label, not a fourth state. Display itemized blockers on verified sessions; material correction/reuse confirmation requires return-and-edit, records contributor, and resubmission/reverification. No export-time silent allocation or frozen mutation.
- [ ] Test complete actual allocations, explicit safe reference reuse including partial observed tracking and full dispatch, contradictions, reference mismatches, unknown type, optional dispatch details missing, valid legitimate variance and ED issues. Test immutable verification/revision behavior and visible readiness/status. Do not enable native download until ticket 08 implements its full safe contract.
