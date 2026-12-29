# Parse GS1 codes into the Last Scan Lot/ED

Status: resolved
Blocked by: 01

See [Scans that arrive while typing](../spec.md#scans-that-arrive-while-typing).

## Acceptance

- [x] Detect GS1 element strings (with or without symbology prefix, FNC1/GS separators, and the bracketed `(10)`/`(17)` form) in the scan input and the Lot field.
- [x] Fill the card's Lot from AI 10 and ED from AI 17 (`YYMMDD`, where day `00` means the last day of the month). Ignore AI 01. Never count a GS1 code as a scan.
- [x] Show "scan an item first" when there is no Last Scan. Unit-test the parser.

## Comments

Done on the worktree branch for issue 05.

- Parser: `src/lib/gs1.ts` (`parseGs1`, `gs1DateToIso`, `validGtinCheckDigit`, `isoToExpirationDigits`), pure and exported for the camera dialog (06). Tests in `src/lib/gs1.test.ts`.
- Forms: raw with GS (`\x1d`) separators, with or without `]C1`/`]d2`/`]Q3`/`]e0` or a leading GS; bracketed `(01)…(17)…(10)…`; unbracketed digits starting with AI 01. Decodes 00, 01, 02, 10, 11, 12, 13, 15, 16, 17, 20, 21, 22, 240, 241, 30, 37, 400, 410-417, 310n-369n, 90-99.
- Conservative detection: any unknown AI, wrong length, character outside GS1 CSET 82, impossible date or bad GTIN check digit means "not GS1". The unbracketed form needs AI 01 plus at least one more element, so a GTIN-14, an EAN-13 or a 16-digit numeric code is never GS1. Plain text with no GS, prefix or brackets that does not start with `01` is never GS1.
- AI 17: day `00` is the last day of the month. Century follows GS1 General Specifications 7.12 (`YY - current YY` of 51..99 → previous century, -99..-50 → next, otherwise current).
- Decision, Lot source: the card's Lot is AI 10, else AI 21 (serial-tracked items carry the serial there). AI 01 is ignored.
- Decision, focus: after a GS1 fill the ED field gets focus, so the next Enter saves; nothing is saved until then (Enter-only save rule).
- Wiring in `src/pages/opname/CountingStep.tsx`: `fillCardFromGs1`, called first in `submitScanBar` (a GS1 code clears the scan input and is never passed to `onSubmitScans`) and on Enter in `handleLotKeyDown`. With no Last Scan it shows `localCount.gs1ScanItemFirst` in the card status line.
- Strings: `gs1ScanItemFirst` in `src/i18n/en.ts` and `src/i18n/id.ts`. UI tests in `src/pages/LocalOpname.ui-test.ts` (Last Scan card).
- A GS1 code that carries neither AI 10/21 nor AI 17 still counts as GS1: it is not counted and it clears the card's Lot/ED.
