# Issue a protected Stok Opname Form for a Verified Session

Status: ready-for-agent
Blocked by: 02, 04

Implement [Verified exports](../spec.md#verified-exports) and the issuance contract in [Session Replacement](../spec.md#session-replacement). Make the workbook available even when Accurate Import is blocked. Define a shared parser and formatter contract with issue 06.

## Acceptance

- [ ] Verify the company heading, session date, 12-column table starting in A, one row per item and no Accurate-only columns. Use a separate lookup sheet and exact-match VLOOKUP with blank fallback, or blank brands without a lookup.
- [ ] Check all quantity examples, unresolved tracking, short movement lines, remaining variance in `Keterangan` and operator notes in `Catatan`. Include Lot and ED counts, unknown date positions and serials without counts. Round-trip the form through Previous Results without importing old counts.
- [ ] Record server-signed issuance bound to the exact verified revision and original item list. Enforce visibility and export permission. Protect the identity, stock fields and lookup. Verify only the six specified correction fields are editable in Excel.
- [ ] Exercise stale export attempts and inspect generated workbook values, formulas and protection. Keep the existing Accurate template unchanged.
