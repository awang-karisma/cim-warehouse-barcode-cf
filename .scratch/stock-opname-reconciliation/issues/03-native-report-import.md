# 03: Native Snapshot and Tracking Reference import

**What to build:** Staff can upload the two native Accurate exports directly, review the selected warehouse and cutoff, and start a session with distinct accounting references or without optional tracking.

**Blocked by:** 01, 02

**Status:** resolved

Parent: [Stock Opname reconciliation specification](../spec.md). Follow the agreed decisions and testing seams in the parent spec.

- [x] Use verified ticket 01 fixtures to recognize native stock and stock-by-number reports and preserve generic manual mapping. A single native report is accepted when a verified format provides unambiguous complete item scope and allocations; no speculative custom format or manual worksheet merge requirement.
- [x] Choose one warehouse and cutoff, handle group headings, totals/detail, warehouse columns, leading-zero codes, units and optional current-session tracking/expiry flags. Reject ambiguous fundamental Snapshot data; do not sum subtotals twice or join by name alone.
- [x] Import Tracking Reference quantities, identifiers, applicable dates and source provenance separately from actual counts; preserve Unknown type and missing versus zero. A reference must never create a physical observation or dispatch.
- [x] Import preview identifies affected item/warehouse, expected and reference quantities, difference, missing/extra/duplicate/incompatible records and inspectable source details. Optional reference issues warn and cannot automatically be reused, but valid Snapshot counting remains available.
- [x] Blind Mode counting data contract and UI do not reveal expected quantities or Tracking Reference; reconciliation/review can inspect them. Use existing access checks and preserve independent sessions and existing import pathways.
- [x] Exercise real-workbook review/commit and import endpoint tests, actual native fixtures, malformed cases, no duplicated quantities, optional/missing/inconsistent reference, scope and blind visibility; verify English/Indonesian UI and retain actual report preparation tutorial.

Grouped tracking parsing accepts repeated copies of the observed item-header and warehouse-detail layout. Multi-item coverage is synthetic, derived from the authenticated single-item fixture; no broader Accurate layout is claimed. Ambiguous sections reject the optional reference without blocking Snapshot counting. Explicit per-group mappings record the source file, group row, warehouse, selected code and actor.
