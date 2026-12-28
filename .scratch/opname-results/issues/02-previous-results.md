# Suggest tracking and carry forward brand lookups from Previous Results

Status: ready-for-agent
Blocked by: 01

Add optional Previous Results import in Opname Process using the shared popup. Follow [Import workflows](../spec.md#import-workflows) and the [form format](../spec.md#verified-exports). Keep this distinct from the current Tracking Reference and Session Replacement.

## Acceptance

- [ ] Map a prior form or Accurate workbook with optional ED and flags. Match by item code only, preserving leading zeros. Show skipped, unmatched and conflicting rows. Recognize the item table starting in A or C, not the standalone lookup.
- [ ] Parse semicolon-separated Lots, serials and aligned dates, including blank dates and counted Lot/ED entries. Retain only identifier and date suggestions; ignore old quantities, `-` identifiers, status and movements. Require current observation and confirmation. No changes to existing allocations, counts, classification or reference evidence.
- [ ] Carry forward the full `Merek Barang` lookup or the independent A:B list, including rows beyond the table. Missing or conflicting brands remain blank without blocking imports. Do not join by row position or offer brand editing.
- [ ] Verify isolation across sessions, lock and permission checks, and the absence of automatic export eligibility from suggestions alone.
