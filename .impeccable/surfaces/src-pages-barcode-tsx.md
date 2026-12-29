---
version: 1
slug: "src-pages-barcode-tsx"
primary_target: "src/pages/Barcode.tsx"
related_targets: ["src/pages/barcode/QueueTab.tsx","src/pages/barcode/DesignerTab.tsx","src/pages/barcode/PresetsTab.tsx","src/pages/barcode/PreviewTab.tsx","src/components/barcode/PrintPreview.tsx","src/components/barcode/TestPrint.tsx","src/components/barcode/HelperPrint.tsx"]
---

# Surface Brief: Barcode Printer (`/barcode`)

- **Mode:** operate
- **Scope:** `src/pages/Barcode.tsx`, `src/pages/barcode/workspace.css`, `src/pages/barcode/QueueTab.tsx`, `src/pages/barcode/QueuePrintPlan.tsx`, `src/pages/barcode/DesignerTab.tsx`, `src/pages/barcode/PresetsTab.tsx`, `src/pages/barcode/PreviewTab.tsx`, `src/components/barcode/PrintPreview.tsx`, `src/components/barcode/TestPrint.tsx`, `src/components/barcode/HelperPrint.tsx`, `src/lib/barcode-print-layout.ts`, `src/lib/barcode-test-print.ts`
- **Audience:** Warehouse print-station operators (primary desktop, plus phone-width operators) scanning/searching catalog items, managing print queue quantities and slot offsets, selecting/customizing label presets, and printing at exact physical millimeter dimensions.
- **Task:** Scan or enter catalog codes or add manual rows, adjust selection and print quantities, inspect active stock dimensions and first-page slot allocation alongside the queue, customize symbology/layout/presets when needed, and verify rendered label sheets before invoking browser print.
- **Constraints:** Preserve `LabelPrintRouteGuard`, query-param tab routing (`?tab=queue|designer|presets|preview`, defaulting unknown/missing `tab` to Queue without rewriting URL), all permission gates (`design:create`, `design:update`, `design:delete`, layout presets), `PrintPreview` physical millimeter geometry (`@page`, `.print-sheet`, `.barcode-label`, `.skip-placeholder`), the Test Print print root (`.test-print-root` with its own `#test-print-page-css` `@page`), and dark/light/i18n (`en`/`id`) support. Route-local visual language only; do not alter global tokens or other routes.

## Direction contract

- **THESIS:** Make the queue and the physical consequence of the queue visible together; replace separated rounded cards and an opaque handoff to Preview with a flat, ruled print bench.
- **OWN-WORLD:** Carton handling panels translated into neutral white/zinc ink bands, 1px rules, left-aligned operative headings, and tabular mono codes and measures. Preserve the surrounding Dispatch Manifest shell, its light/dark tokens, and semantic-only status colors. No faux stamps, decorative barcodes, or raster artwork.
- **STORY:** Scan/search or add a row, edit quantities and selection, see the active stock and first page's slot allocation, then review the real label output before invoking browser print. Designer and Presets remain freely addressable, not required wizard steps.
- **FIRST VIEWPORT:** Below the existing app breadcrumb, show a compact `Barcode Printer` heading, full-width ruled four-tab strip, and an intake/print-plan row at desktop widths. Put the editable queue across the full width immediately below. On narrow screens keep the four tabs in a two-by-two grid; stack intake, print plan, then queue without horizontal page overflow. The first action is a labeled scan input; `Add Row` is visible without opening a menu.
- **FORM:** Carton Proof, assigned candidate 6, `seed:42f9a2189ea1581c`. Signature interaction: selecting a row or changing quantity mode, quantity, or offset updates the affected cells in place. Changing stock recomputes the diagram from that stock. At most a 120ms color/border transition; no slide or pulse; disable the transition under reduced motion.
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

### Designer and Presets

- **THESIS:** Make one physical label the primary editing surface. Separate editing a draft, storing a reusable preset, and using it for a job; do not bury the canvas in a dialog.
- **OWN-WORLD:** Retain the Dispatch Manifest's ink-zinc rules and compact controls. White stock against a neutral work surface; monospaced tabular dimensions; semantic color only for fit failures.
- **STORY:** Pick stock from the library, edit on the canvas, check the sheet or roll, then save or use explicitly. One in-session draft survives tabs; only Save on the already active saved preset updates the job.
- **FIRST VIEWPORT:** Keep the four-tab shell. A compact draft/active header and actions frame one wide canvas with Label and Sheet/Roll views, plus a Media/Barcode/Elements inspector. Stack the inspector on phones. The library presents stock dimensions and effective grid before Use, Edit, or Copy.
- **FORM:** `seed: none (pinned)` by the confirmed "canvas-first Label Designer and a separate Preset Library." Signature: pick an element in either view of its editing controls and keep its millimeter frame and numeric fields in sync. No motion that moves the editing target.
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

### Test Print

- **Where:** a **Test Print** button in the Designer header (prints the current draft, saved or not) and on each Presets row, built-in presets included. Both are shown only with `design:create` or `design:update` (`useCanTestPrint` in `src/components/barcode/TestPrint.tsx`); the Presets row button is disabled when the preset's grid doesn't fit its Media (`testPrintAvailable`).
- **Dialog:** `TestPrintDialog` picks Layout Test or Alignment Test and a count (Sheets or Rows, 1 to 10), then prints in the browser or, for a Label Roll, through the Helper (`HelperPrintStatus` from `src/components/barcode/HelperPrint.tsx`). It never reads or changes the Print Queue.
- **Print root:** browser printing renders a body-level `.test-print-root` (a `Portal`, reusing `PrintSheet` and `RenderedBarcodeLabel`) with its own `#test-print-page-css` `@page` style, and switches the Preview's `#dynamic-print-css` off (`media="not all"`) while it prints. Keep the two print styles from clashing.
