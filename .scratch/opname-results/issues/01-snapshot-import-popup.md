# Preview and map Snapshot imports in a shared popup

Status: ready-for-agent
Blocked by: none

Move the `/opname` import workflow into a reusable popup as specified in [Import workflows](../spec.md#import-workflows). Keep the existing native and mapped paths and provide the same mapping and preview controls for issue 02. Do not change barcode imports.

## Acceptance

- [ ] File, starting row, mapping, preview, errors and confirmation stay inside the popup. Cancelling applies nothing. Preview and import agree on row numbers and values.
- [ ] Both paths support per-import combined quantity/unit, suggested for `Multi Unit`. `3 PCS`, `-3 VIAL` and `0.100000 BOX` preserve the unit and numeric value. Reject `2 BOX 3 PCS`, missing parts and invalid quantities with the offending row and remedy.
- [ ] Separate columns remain the default. Native warehouse/cutoff, duplicate code, formula, unit and quantity checks still apply. Exercise both paths and verify the popup on desktop and mobile.
