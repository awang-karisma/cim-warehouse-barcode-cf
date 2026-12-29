import type { BarcodeItem, BarcodePresetSettings, LabelLayout, PresetConfig } from '~/types';
import { draftGridFits, resolvePrintGrid, type ResolvedPrintGrid } from './barcode-print-layout';
import { buildBarcodePrintRequest, type BarcodeDpi, type BarcodePrintRequest } from './barcode-print-request';

export { cornerTicks, CORNER_TICK_MM, CORNER_TICK_STROKE_MM, type MarkRect } from './barcode-print-layout';

export type TestPrintKind = 'layout' | 'alignment';

export const TEST_PRINT_KINDS: readonly TestPrintKind[] = ['layout', 'alignment'];
export const TEST_PRINT_MAX_COUNT = 10;

/**
 * Fixed sample for the Designer proof and the Layout Test. The barcode value is
 * a valid EAN-13, so it renders in every supported symbology. Translate
 * `itemName` before use.
 */
export const SAMPLE_LABEL_ITEM: Readonly<BarcodeItem> = {
  id: 0,
  selected: true,
  itemNo: 'WH-01028',
  itemName: 'Sample item',
  barcode: '5901234123457',
  quantity: 1,
  unit: 'Pcs',
};

/** A Print Preset as a Test Print needs it. */
export interface TestPrintDesign {
  config: PresetConfig;
  layout: LabelLayout;
  settings: BarcodePresetSettings;
}

/** Number of sheets (sheet Media) or rows (Label Roll), or undefined if not a whole number from 1 to 10. */
export function parseTestPrintCount(value: string | number): number | undefined {
  const count = typeof value === 'number' ? value : /^\s*\d+\s*$/.test(value) ? Number(value) : Number.NaN;
  return Number.isSafeInteger(count) && count >= 1 && count <= TEST_PRINT_MAX_COUNT ? count : undefined;
}

/** True when the preset's grid fits its Media, so a Test Print can run. */
export function testPrintAvailable(config: PresetConfig): boolean {
  return draftGridFits(config, resolvePrintGrid(config));
}

/** One label position, in millimetres from the top-left corner of the sheet or row. */
export interface TestPrintSlot {
  row: number;
  col: number;
  x: number;
  y: number;
}

export interface TestPrintPlan {
  grid: ResolvedPrintGrid;
  /** One entry per sheet or roll row; every Slot is used, Skipped Slots are ignored. */
  sheets: TestPrintSlot[][];
}

export function planTestPrint(config: PresetConfig, count: number): TestPrintPlan {
  const grid = resolvePrintGrid(config);
  const slots: TestPrintSlot[] = [];
  for (let row = 0; row < grid.rowsPerSheet; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      slots.push({
        row,
        col,
        x: grid.mLeft + col * (grid.lblW + grid.gapX),
        y: grid.mTop + row * (grid.lblH + grid.gapY),
      });
    }
  }
  return { grid, sheets: Array.from({ length: count }, () => slots.map((slot) => ({ ...slot }))) };
}

/** The Helper print request for a Test Print: every Slot of `count` rows, never the Print Queue. */
export function buildTestPrintRequest(
  kind: TestPrintKind,
  design: TestPrintDesign,
  count: number,
  sample: BarcodeItem,
  dpi: BarcodeDpi = 203,
): BarcodePrintRequest {
  const plan = planTestPrint(design.config, count);
  const items = plan.sheets.flat().map(() => sample);
  const { symbology, font_size, barcode_height } = design.settings;
  const request = buildBarcodePrintRequest(items, plan.grid, design.layout, dpi, design.settings.media_tracking, { symbology, font_size, barcode_height });
  if (kind === 'layout') return request;
  return { ...request, labels: request.labels.map((label) => ({ ...label, elements: [], cornerTicks: true })) };
}
