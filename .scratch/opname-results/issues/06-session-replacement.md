# Replace a Verified Session from its edited Stok Opname Form

Status: ready-for-agent
Blocked by: 05

Implement [Session Replacement](../spec.md#session-replacement) and the [authorization decision](../../../.docs/adr/0003-authorized-session-replacement.md). This is a final decision, not a return to counting or a second approval request.

## Acceptance

- [ ] Introduce explicit `opname:replace` without automatic grants. Require session access and enforce both on the server. Keep export permission independent.
- [ ] Accept renamed and reordered issued forms. Reject unsigned, forged, stale, foreign and replayed forms, changed original fields, missing/extra/duplicate codes, unsafe formulas and any row not marked `SESUAI`. Show actionable row and code details. Invalid uploads leave the session untouched.
- [ ] Preserve Tracking Type. Validate final quantities, Lot totals, ED count conflicts, missing dates, unique serials, zero stock and native workbook encoding. Reject invalid inputs before replacement. Do not require a note or current reference agreement.
- [ ] Show before/after values and the irreversible-effect warning, including previous Accurate downloads. Require typed session ID. Recheck the reviewed data, permission and revision at commit. Test concurrent replacement, revoked access and revision races.
- [ ] Replace the complete result atomically, retain read-only history and audit actor/time/form, invalidate old forms, and never reapply old movements. Check the replacement survives reload and is immediately exportable with the proper permission.
- [ ] Download a real form, edit it in Excel, reupload, and inspect the resulting Accurate workbook. With Snapshot 10, physical 13 and receipt 2, accepting `SESUAI` at 13 must export 13, not 10 or 11. Confirm subsequent forms retain the decision and notes. Verify the native eight-column schema, no ED and no dash identifiers.
- [ ] Update bilingual workflow docs and affected screenshots per repository guidance. Check the complete path in the UI and with isolated workbook fixtures.
