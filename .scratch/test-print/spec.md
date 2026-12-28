# Test Print: check a Print Preset against real Media before printing labels

Status: resolved (implemented in commit ee25bae)

## Problem Statement

A Print Preset describes its Media in millimetres: label size, columns, gaps and the top and left margins. Nothing in the app shows whether those numbers match the sticker sheets or Label Roll actually in the printer. Staff find out only after a real Print Job, when the labels have already landed across the edges of the stickers and a sheet of stickers is wasted. The same thing happens when a browser scales the page or a printer feeds slightly off: the preset looks right on screen and still prints wrong.

There is also no quick way to see a Label Layout printed at its real size without first putting items in the Print Queue.

## Solution

A **Test Print** prints from a Print Preset without using any Print Queue items. It comes in two kinds:

- **Layout Test**: every Slot is filled with the preset's Label Layout, using the same fixed sample as the Designer proof (item code `WH-01028`, item name "Sample item" in the current language, barcode `5901234123457`, unit `Pcs`). The barcode value is valid for every supported symbology, EAN-13 included.
- **Alignment Test**: only L-shaped corner ticks are printed, about 3 mm long, starting exactly on each of the four corners of every Slot and drawn into the Slot. There is no text and no outline.

Staff print the test, compare it with the Media (or print on plain paper and hold it against a sticker sheet up to the light), and if it doesn't line up they adjust the preset's margins, gaps or label size and test again. There is no separate per-station correction.

## Behaviour

- **Where it starts**: a Test Print action in the Designer prints the draft as currently edited, saved or not. A Test Print action on each row of the Presets library, built-in presets included, prints that preset.
- **Dialog**: one Test Print dialog where you pick the kind (Layout Test or Alignment Test) and a count, then print.
- **Count**: sheets for sheet Media and rows for a Label Roll. The default is 1, it is a whole number from 1 to 10, and the count is not remembered between dialogs.
- **What it ignores**: Skipped Slots, Print Batches and the Print Queue. The test always starts at the first Slot of a fresh sheet or row, and the Print Queue and the active Print Job are never read or changed.
- **Print path**: the same route a real Print Job of that preset takes. Sheet Media prints through the browser with the preset's page size and zero page margin. A Label Roll offers browser printing and Helper printing, with the preset's Media Tracking and the same Helper error handling as the Preview tab. In the ZPL, the corner ticks are drawn as `^GB` boxes.
- **Geometry**: Slot positions come from the same grid resolution a real Print Job uses (`resolvePrintGrid`), so a Test Print can't drift from real printing.
- **Invalid drafts**: if the draft's grid doesn't fit its Media (the existing `draftGridFits` check fails), Test Print is disabled and the same reason the Designer already gives is shown.
- **Permission**: available to users with `design:create` or `design:update`, on top of Barcode Printer page access. No new permission.

## User Stories

1. As a preset editor, I want to print corner marks for every Slot of a sheet, so that I can see whether my margins, gaps and label size match the stickers I bought.
2. As a preset editor, I want to test my unsaved Designer draft, so that I can adjust and re-test without saving each attempt.
3. As a preset editor, I want to test a built-in preset, so that I can check it against my brand of sticker sheet before using it.
4. As a preset editor, I want to see my Label Layout printed at its real size with sample data, so that I can check that the text is readable and the barcode scans without loading items into the queue.
5. As a preset editor using a Label Roll, I want to test-print several rows through the Helper, so that I can see drift between rows and Media Tracking problems.
6. As a preset editor, I want to choose how many sheets or rows to print, capped at 10, so that I can test once or a few times but never waste a stack by mistake.
7. As an operator with items queued, I want a Test Print to leave my Print Queue and job settings untouched, so that testing never disturbs real work.

## Out of Scope

- A per-Print Station or per-printer x/y offset correction.
- Remembering the last test kind or count.

## Implementation Notes

- The Designer proof sample becomes the shared source for Layout Test data. As built: it is `SAMPLE_LABEL_ITEM` in `src/lib/barcode-test-print.ts`, imported by `src/pages/barcode/DesignerProof.tsx` (which was the old `SAMPLE`).
- Browser printing reuses the existing print CSS (`@page` sizing in `src/components/barcode/PrintPreview.tsx`) and has to avoid clashing with the Preview tab's dynamic print style. As built: `src/components/barcode/TestPrint.tsx` reuses `PrintSheet` and `RenderedBarcodeLabel` but not the Preview's `@page` CSS. It adds its own `#test-print-page-css` `@page` style (the preset's sheet size, zero margin), switches `#dynamic-print-css` off (`media="not all"`) while printing, and prints from a body-level `.test-print-root`.
- ZPL generation extends `src/lib/barcode-print-request.ts` with corner-tick output, using the same per-Slot offset calculation as `generateZpl`.
- Glossary: add Test Print, Layout Test and Alignment Test (already in `GLOSSARY.md`) to `docs/src/data/glossary/en.json` and `id.json`.
- User docs: add a Test Print section to the label-printing docs in English and Indonesian, including the plain-paper tip. Add screenshots of the Test Print dialog to `docs/src/screenshots.ts` and run `pnpm docs:screenshots` (see `scripts/docs-screenshots/README.md`).
- i18n: add English and Indonesian strings for the dialog, kinds and count.

## Testing

- Unit: build both kinds of Test Print for a sheet preset (`tj-108`) and a Roll preset (`thermal-50-30`), and check Slot positions against `resolvePrintGrid`. Check the count limits (0, 1, 10, 11, non-integer), that Skipped Slots are ignored, and the corner-tick `^GB` output and its offsets for each column of a multi-column Roll.
- UI: Test Print is hidden without `design:create`/`design:update` and disabled for a draft that doesn't fit. Running one leaves the Print Queue unchanged.
- Manual: print an Alignment Test of `tj-108` and of a Roll preset on real Media and check the ticks land on the sticker corners. Not yet recorded: no result of this check on real Media has been written down.
