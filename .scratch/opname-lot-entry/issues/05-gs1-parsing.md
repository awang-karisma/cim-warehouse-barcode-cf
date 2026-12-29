# Parse GS1 codes into the Last Scan Lot/ED

Status: needs-triage
Blocked by: 01

See [Scans that arrive while typing](../spec.md#scans-that-arrive-while-typing).

## Acceptance

- [ ] Detect GS1 element strings (with or without symbology prefix, FNC1/GS separators, and the bracketed `(10)`/`(17)` form) in the scan input and the Lot field.
- [ ] Fill the card's Lot from AI 10 and ED from AI 17 (`YYMMDD`, where day `00` means the last day of the month). Ignore AI 01. Never count a GS1 code as a scan.
- [ ] Show "scan an item first" when there is no Last Scan. Unit-test the parser.
