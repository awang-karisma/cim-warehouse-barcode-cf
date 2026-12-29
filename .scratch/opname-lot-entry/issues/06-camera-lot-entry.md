# Lot/ED per captured code in the camera dialog

Status: resolved
Blocked by: 02, 05

See [Camera dialog](../spec.md#camera-dialog).

## Acceptance

- [x] Each captured code in the batch list has Lot/serial and ED fields, editable before Finish.
- [x] A GS1 read fills the previous captured code's Lot/ED. With no previous capture it shows an error.
- [x] On Finish, count the codes, then attach their Lot/ED with the issue 02 rules. Show problems per code.

## Comments

Done on the worktree branch for issue 06.

- Dialog (`src/components/scanner/CameraScanDialog.tsx`): each batch row (`CapturedRow`) has its own Lot/serial input and the same masked `dd/mm/yyyy` ED input as the card (`formatExpirationInput`), on a second line under code/qty/remove. The list grew to `clamp(6rem,24dvh,13rem)`; inputs are `text-base` on phones so iOS does not zoom. Enter in Lot moves to that row's ED, Enter in ED blurs. Finish parses every ED with `parseExpirationInput`; an impossible date blocks Finish, marks the field `aria-invalid` and names the code (`cameraInvalidDate`). `onFinish` now gets `CameraScan[]` (`code`, `qty`, `lot`, `expiration_date`).
- GS1 (`fillFromGs1`): a read that `parseGs1` accepts never adds a row. It fills the newest row (the capture just before it): Lot = AI 10, else AI 21; ED = AI 17. Like the card, it replaces both fields. With no capture: `cameraGs1NoCapture` in the dialog's alert. A GS1 code with neither Lot nor ED: `gs1NoTrackingData`. The hold label shows `cameraGs1Filled` after a fill.
- Finish (`handleSubmitScans` in `src/pages/LocalOpname.tsx`): scans accept optional `lot`/`expiration_date`. The whole batch is queued as scans first, then one save per code with a Lot or ED through the existing `handleSaveLastScan` (same `ScanRecord`/`planLastScanSave` rules, same FIFO queue), so every code is counted before any attach. `reportCameraAttaches` waits for all of them and shows one error toast titled `cameraAttachFailed` listing `CODE: message` per failure (serial qty, serial exists, Lot required, ED conflict, server message, not counted), or a success toast `cameraAttachSaved`. The toast description now keeps newlines (`whitespace-pre-line` in `src/components/ui/toast.tsx`). An ED conflict is only reported here; the popup (03) stays on the scan bar. `last-scan-save.ts` is unchanged.
- The Last Scan card still shows the batch's last code with empty fields; saving the card after the camera attach moves that code's units (its record's `target` is the camera attach).
- FNC1 findings:
  - ZXing (`@zxing/library` 0.23.0, read in node_modules): Code 128 (`core/oned/Code128Reader.js`) drops FNC1 entirely unless `DecodeHintType.ASSUME_GS1` is set; with it, a first-position FNC1 becomes `]C1` and later ones GS (`\x1d`). Data Matrix (`core/datamatrix/decoder/DecodedBitStreamParser.js`) always turns FNC1 (codeword 232, also in C40/Text) into GS, so GS1 DataMatrix starts with a leading GS and no `]d2`. QR in FNC1 mode turns `%` into GS. The dialog now builds `BrowserMultiFormatReader` with `ASSUME_GS1` (`ZXING_HINTS`, key `8` because `@zxing/library` is not a direct dependency), which only changes Code 128 symbols that start with FNC1.
  - `BarcodeDetector`: no implementation is in node_modules, and the WICG Shape Detection spec only says `rawValue` is the decoded string, with nothing about FNC1. The backends (Android ML Kit / Play Services, Apple Vision on macOS) are platform code; ML Kit is known to return GS separators without a symbology prefix, but I could not verify that from source here. `parseGs1` covers every form: `]C1`/`]d2` prefix, leading GS, inner GS, and a dropped FNC1 when the text starts with AI 01 (then a variable-length Lot must be the last element, as GS1 requires). The `.trim()` on reads does not strip GS.
  - Not covered: a GS1 code with FNC1 dropped that does not start with AI 01 (e.g. `17…10…` only) reads as a plain code and is added as a row. It can be removed with its X button.
- Tests: `camera dialog Lot/ED per captured code` in `src/pages/LocalOpname.ui-test.ts` stubs `window.BarcodeDetector`, `getUserMedia`, media `play`/`readyState`, canvas `getContext` and dialog `showModal`/`close`, then drives the hold button by keyboard. It covers per-code fields and the Finish payload, an impossible ED, GS1 filling the previous capture (ZXing DataMatrix and `]C1` forms), GS1 with no capture, and a full LocalOpname run where five codes are counted before two `recordStockTracking` attaches and the toast lists Lot required, serial qty and a server error.

Integration follow-up, 2026-12-29: the Last Scan card now shows the Lot/ED queued for the batch's last code (`LastScan.initialLot` / `initialExpirationDate`, set in `handleSubmitScans`), so pressing Enter in the card corrects that attach instead of clearing it.
