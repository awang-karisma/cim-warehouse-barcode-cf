# Stock Opname: Lot/Serial and Expiration Date entry while scanning

Status: needs-triage

Scope: the Counting step of `/opname` (`src/pages/opname/CountingStep.tsx`, the scan queue in `src/pages/LocalOpname.tsx`, `src/components/scanner/CameraScanDialog.tsx`) and the tracking/expiration writes behind them. Staff can attach a Lot Number or Serial Number and an Expiration Date to the scan they just made without leaving the scan loop. If they skip it, they just keep scanning: nothing has to be pressed or dismissed. Keep the Counting Lock, Blind Mode, the scan queue, the Tracking step, the Stok Opname Form and every export unchanged. The Accurate Import still carries no Expiration Date.

Decided in a grilling session on 2026-12-29.

## Scan bar and Last Scan card

- **Layout:** the scan bar is the qty field, then the scan input. Under it sits the **Last Scan** card, always reserved so the layout never moves. Before the first scan, its fields are shown disabled.
- **Qty belongs to the next scan.** It is set before scanning (`*` in an empty scan input still jumps to qty). The scan uses that qty, then qty resets to 1. Lot and ED never change a scan's qty.
- **Counted at once:** the scanner's Enter counts the scan immediately, with no Lot, exactly as today. Focus stays in the scan input. Scanning again counts a new scan and replaces the card. Units that never got a Lot stay counted without one.
- **Card content:** item code and name, this scan's qty, the line's running count (shown in Blind Mode, like the line list; Blind Mode hides only expected quantities), the Tracking Type (Lot / Serial / None / Unknown) and an "ED required" tag when `expiration_required`. It also has the Lot/serial and ED fields and a link to the line in the Tracking step.
- **Tab loop:** qty → scan → card Lot → card ED → qty, and nothing else. While the card fields are disabled, Tab loops qty ↔ scan.
- **Only Enter saves:**
  - Enter in Lot moves to ED.
  - Enter in ED saves Lot and ED onto the card's scan, then returns focus to the scan input. Either field may be empty.
  - Tab or clicking away saves nothing.
- **No carry-over:** every new scan starts with empty Lot and ED.
- **Correction:** until the next scan, the card stays editable. Saving again moves that scan's units from the previous Lot/ED to the new one. After the next scan, corrections happen in the Tracking step or the Fisik editor.
- **ED input:** a digits-only text field displayed as `dd/mm/yyyy`. It accepts `DDMMYYYY` or `DDMMYY`. It is not a native date input, so no picker interrupts the loop.
- **Fields always enabled** after a scan, whatever the line's Tracking Type. The rules below decide what a save does.

## What a save does

The scan's quantity is already counted, so a save *attaches* the Lot/ED to it (today's `mode: 'attach'`). It never counts again.

| Line Tracking Type | Lot entered | ED only (Lot empty) |
|---|---|---|
| `lot` | Tracking Entry for that Lot, with ED | Rejected: "enter Lot first" |
| `serial` | Serial Number, see serial rules | Rejected: "enter Lot first" |
| `unknown` | Line becomes `lot` for this session; Tracking Entry | Goes to the line's expiration list (expiry without Lot) |
| `none` | Accepted; line flagged as a tracking mismatch for item review | Goes to the line's expiration list |

- **Serial rules:** a serial attaches only to a scan of qty 1. A Serial Number already recorded for that item in this session is rejected. The scan stays counted without it.
- **Lot already has a different ED in this session:** a popup shows:
  - the item
  - the Lot
  - the existing ED and how many units are on it
  - the newly typed ED

  Actions: **Keep existing** (attach to the Lot with its stored ED), **Replace ED** (change it for all N units of that Lot) and **Cancel** (the scan stays counted without a Lot, and focus returns to the Lot field). While the popup is open, scanner input is blocked, with a visible error.
- A rejected save leaves the scan counted and the typed values in the card, with the message beside the fields.
- The attach is queued behind its scan in the existing FIFO scan queue, so it never runs before the count it belongs to.

## Scans that arrive while typing

The scanner types into whichever field has focus.

- **Item barcode:** a scanner-speed keyboard burst ending in Enter, whose text matches an item code in the session Snapshot, typed into the Lot or ED field, is a new scan. Any unsaved Lot/ED text is discarded with a short "Lot not saved" warning. The new scan is then counted and replaces the card. Typed text that matches a code but is not a burst stays as the Lot.
- **GS1:** a GS1 code (AI 10 Lot, AI 17 expiry `YYMMDD`, where day `00` means the last day of that month) is detected in the scan input or the Lot field. It fills the card's Lot and ED instead of counting. AI 01 (GTIN) is ignored, because items match only by item code. A GS1 code with no Last Scan shows "scan an item first".

## Camera dialog

- Each captured code in the batch list gets its own Lot/serial and ED fields, editable before Finish.
- A GS1 read fills the Lot/ED of the code captured just before it. With no previous capture it shows an error.
- On Finish, codes are counted, then their Lot/ED are attached using the rules above. Serial and ED-conflict problems are shown per code.

## Removed

The "Catat pelacakan saat menghitung" / "Capture tracking while counting" button and its panel (`CountingStep.tsx` ~433-468) are removed. That covers the item code field, count-or-attach mode selector, native date input, the `captureTracking`, `trackingDuringCountHelp`, `countWithTracking` and `attachAlreadyCounted` strings where unused, and its two UI tests. The card reuses the panel's data path: `onRecordTracking(lineId, { identifier, quantity, mode: 'attach', expiration_date })` and `onSaveExpirationEntries`.

## Docs

The counting screen changes. Update the bilingual user docs and the affected entries in `docs/src/screenshots.ts`, including `alt` and `caption` in both languages. Run `pnpm docs:screenshots --only <ids>`, check every image and commit them (see `scripts/docs-screenshots/README.md`).

## Out of scope

- GTIN-to-item mapping.
- Per-code Lot entry outside the camera dialog.
- Expiration Date in the Accurate Import.
- Offline scanning.
