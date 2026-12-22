# 08: Native Accurate Import and revision history

**What to build:** An authorized export operator downloads a directly importable Accurate workbook for the exact verified and export-ready revision, with safe identifiers and auditable export history.

**Blocked by:** 01, 07

**Status:** ready-for-agent

Parent: [Stock Opname reconciliation specification](../spec.md). Follow the agreed decisions and testing seams in the parent spec.

- [ ] Server and UI enforce visible Verified Session plus Export and readiness for native workbook, rejecting historical unverified, Submitted, Counting, tracking-incomplete and stale revision requests. No export-time mutation or fallback unsafe legacy path.
- [ ] Use real ticket 01 compatibility evidence and exact eight ordered native template columns: Nama Barang, Kode, Unit, Kuantitas, No. Seri/Produksi Aktif, Merupakan No. Produksi, Nomor Unik/Produksi, Kuantitas Nomor Produksi. Preserve leading zeros and valid native list/quantity encoding; reject ambiguous delimiters and fabricated identifiers/false tracking flags; never include ED column.
- [ ] Use Reconciled Quantity and valid real allocations for all tracked units including dispatched ones, preserve legitimate shortages/surpluses. Cover evidenced serial/lot/zero/new identifier cases; do not claim unsupported format safe.
- [ ] Record output type, actor, timestamp and exact verified revision for output generated/downloaded; preserve historical exports and verification history, avoid races and distinguish generation from Accurate import/processing. No Exported status.
- [ ] Before returning a revision already exported for Accurate, show additional warning about checking whether the result was processed and reconciling it there before a replacement. Cancellation leaves data/state unchanged; return still invalidates approval and refreshes revision.
- [ ] Workbook fixture and public-operation tests assert exact cells, totals, identifier encoding, no placeholders/ED, permission and readiness failures, export/reopen races, history and warning confirmation. Verify compatibility against established actual Accurate evidence and keep status messaging clear.
