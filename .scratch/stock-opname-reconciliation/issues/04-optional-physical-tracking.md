# 04: Optional physical tracking during Counting

**What to build:** Operators can count with or without identifiers and capture Lot/Serial/ED during the same physical activity or afterward, without re-counting items.

**Blocked by:** 02

**Status:** ready-for-agent

Parent: [Stock Opname reconciliation specification](../spec.md). Follow the agreed decisions and testing seams in the parent spec.

- [ ] None, Unclassified, Lot and Serial differ; current-session tracking/expiry decisions are independent of prior sessions. Unknown does not silently become None; known authoritative tracking requirements cannot simply be bypassed.
- [ ] Keep quick scan/manual counting for all types. Add optional tracking input during Counting and editable Track & Dispatch, with valid Lot quantities, unique whole-unit Serials, and actual applicable ED. No mandatory popup or identifier entry that blocks scanning/counting.
- [ ] Fully observed tracking derives Physical Quantity once; partial/no identifiers preserve independently measured quantity and show identified/remainder. Attaching identifiers to already-counted units does not count them twice; additional count+tracking is atomic. Conflicting or excessive allocations not treated as complete. Explicit zero differs from missing count.
- [ ] Persist material contributor identity, maintain current lock/server visibility/write rules, and prevent stale or rejected writes from becoming accepted counts. Preserve queue, barcode lookup, keyboard/mobile flow, pagination/search and one-label-per-item printing handoff.
- [ ] Use existing public operations and UI tests for unknown/none, fully/partially tracked count, repeated scan/identifier entry, duplicates, serial integer validation, ED applicability, corrections, explicit zero, concurrency and unauthorized access. Do not invent dates/identifiers.
