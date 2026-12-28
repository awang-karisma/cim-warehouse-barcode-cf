# Reconcile Pending Receipts and Pending Dispatches

Status: ready-for-agent
Blocked by: none

Implement the movement records, arithmetic and tracking allocation in [Pending movements and review](../spec.md#pending-movements-and-review). Keep existing dispatch data and review protections. Provide item-level results for issues 04 and 05.

## Acceptance

- [ ] Record incoming date, reference, sender, quantity and optional notes/tracking alongside dispatches. Enter a positive receipt quantity and display its negative effect. Preserve the Physical Quantity and evidence across reload, submission, verification and return to counting.
- [ ] Exercise every reconciliation example, mixed directions, fractional units, missing counts, Fully Dispatched and receipts exceeding physical stock. Never double-count a movement or infer an absent physical count.
- [ ] Add outgoing allocations and subtract incoming ones. Resolve a single Lot directly. Suggest uniquely supported allocations from the current Tracking Reference and require confirmation. Invalidate stale confirmations. Ambiguous allocations require operator action.
- [ ] Verify unknown identifiers, multiple Lots, serial changes, duplicates, conflicting dates and zero stock. Never export a dash or use Previous Results as proof. Preserve existing session isolation and access controls.
