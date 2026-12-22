# 01: Accurate compatibility fixtures

**What to build:** Obtain the actual workbooks staff will upload and establish the safe Accurate result contract before implementing native report parsing or claiming export compatibility. This is an evidence prerequisite, not application integration.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Parent: [Stock Opname reconciliation specification](../spec.md). Follow the agreed decisions and testing seams in the parent spec.

- [ ] Capture sanitized authentic Excel downloads (or faithful copies whose layout was verified against actual downloads) for Kuantitas Barang per Gudang and Stok Nomor Seri/Produksi per Gudang, including item codes, groups/subtotals, warehouse and cutoff context, quantity/unit, Lot/Serial and ED where available. Preserve leading zeros and relevant cell types.
- [ ] Inspect actual cells, not only rendered reports, and document how to identify total/detail rows, warehouses, source tracking flags and dates. Distinguish missing reference from zero; identify any manual mapping necessary without asking staff to restructure files.
- [ ] Check whether a single native custom report offers unambiguous all-item coverage and actual per-identifier balances; document evidence or limitation, do not invent a format.
- [ ] Capture the native Hasil import template and test safe Lot and Serial allocations in the authorized isolated test company, including unchanged/changed quantities, zero stock, new identifiers and ED limitations as relevant. Confirm Hasil save, Proses Opname and actual current stock-by-number/warehouse balances, not merely preview or aging report.
- [ ] Preserve prior verified TIDAK rejection and literal dash corruption findings. Record observed values, delimiters, accepted formats, sanitized evidence and any remaining limitations; no credentials/session secrets or production effects.
- [ ] Publish fixture locations and instructions for subsequent import/export tickets; if authentic workbook capture or compatibility is blocked, report the exact blocker and do not mark unsupported native parsing or untested results verified. Automated tests will not log in to Accurate.
