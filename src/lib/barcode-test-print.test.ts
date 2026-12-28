import { describe, expect, it } from 'vitest';
import { DEFAULT_BARCODE_PRESET_SETTINGS, PRESETS, createDefaultLayout } from '~/stores/barcodeWorkspace';
import type { PresetConfig } from '~/types';
import { resolvePrintGrid } from './barcode-print-layout';
import { generateZpl, mmToDots } from './barcode-print-request';
import {
  buildTestPrintRequest,
  cornerTicks,
  parseTestPrintCount,
  planTestPrint,
  SAMPLE_LABEL_ITEM,
  testPrintAvailable,
  type TestPrintDesign,
} from './barcode-test-print';

const design = (config: PresetConfig, skip = 0): TestPrintDesign => ({
  config,
  layout: createDefaultLayout(config.labelWidthMM, config.labelHeightMM),
  settings: { ...DEFAULT_BARCODE_PRESET_SETTINGS, skip_count: skip },
});
const threeColumnRoll: PresetConfig = {
  name: 'roll', paper: 'Roll', paperWidthMM: 110, paperHeightMM: 17,
  labelWidthMM: 33, labelHeightMM: 15, cols: 3, rows: 1,
  gapXMM: 1, gapYMM: 0, marginTopMM: 1, marginLeftMM: 1,
};
const boxes = (zpl: string) => [...zpl.matchAll(/\^FO(\d+),(\d+)\^GB(\d+),(\d+),(\d+)\^FS/g)].map((m) => m.slice(1).map(Number));

describe('Test Print count', () => {
  it('accepts whole numbers from 1 to 10 only', () => {
    expect(parseTestPrintCount(0)).toBeUndefined();
    expect(parseTestPrintCount(1)).toBe(1);
    expect(parseTestPrintCount(10)).toBe(10);
    expect(parseTestPrintCount(11)).toBeUndefined();
    expect(parseTestPrintCount(1.5)).toBeUndefined();
    expect(parseTestPrintCount('3')).toBe(3);
    expect(parseTestPrintCount('2.5')).toBeUndefined();
    expect(parseTestPrintCount('')).toBeUndefined();
    expect(parseTestPrintCount('-1')).toBeUndefined();
  });
});

describe('Test Print plan', () => {
  it('fills every Slot of each sheet of a sheet preset at the grid positions', () => {
    const plan = planTestPrint(PRESETS['tj-108'], 2);
    const grid = resolvePrintGrid(PRESETS['tj-108']);
    expect(plan.grid).toEqual(grid);
    expect(plan.sheets).toHaveLength(2);
    expect(plan.sheets[0]).toHaveLength(grid.labelsPerSheet);
    expect(plan.sheets[0][0]).toEqual({ row: 0, col: 0, x: grid.mLeft, y: grid.mTop });
    const last = plan.sheets[1][grid.labelsPerSheet - 1];
    expect(last).toEqual({
      row: grid.rowsPerSheet - 1,
      col: grid.cols - 1,
      x: grid.mLeft + (grid.cols - 1) * (grid.lblW + grid.gapX),
      y: grid.mTop + (grid.rowsPerSheet - 1) * (grid.lblH + grid.gapY),
    });
  });

  it('plans one row per count on a Label Roll', () => {
    const plan = planTestPrint(PRESETS['thermal-50-30'], 3);
    expect(plan.sheets).toEqual([[{ row: 0, col: 0, x: 1, y: 1 }], [{ row: 0, col: 0, x: 1, y: 1 }], [{ row: 0, col: 0, x: 1, y: 1 }]]);
  });

  it('is available only when the grid fits its Media', () => {
    expect(testPrintAvailable(PRESETS['tj-108'])).toBe(true);
    expect(testPrintAvailable({ ...PRESETS['tj-108'], cols: 6 })).toBe(false);
  });
});

describe('corner ticks', () => {
  it('draws 3 mm L-shaped ticks from each corner into the Slot', () => {
    const ticks = cornerTicks(38, 19);
    expect(ticks).toHaveLength(8);
    for (const tick of ticks) {
      expect(tick.x).toBeGreaterThanOrEqual(0);
      expect(tick.y).toBeGreaterThanOrEqual(0);
      expect(tick.x + tick.w).toBeLessThanOrEqual(38 + 1e-9);
      expect(tick.y + tick.h).toBeLessThanOrEqual(19 + 1e-9);
      expect(Math.max(tick.w, tick.h)).toBe(3);
    }
    expect(ticks).toContainEqual({ x: 0, y: 0, w: 3, h: 0.3 });
    expect(ticks).toContainEqual({ x: 38 - 0.3, y: 19 - 3, w: 0.3, h: 3 });
  });

  it('shortens the arms on labels smaller than two ticks', () => {
    expect(Math.max(...cornerTicks(4, 10).map((tick) => Math.max(tick.w, tick.h)))).toBe(2);
  });
});

describe('Test Print requests', () => {
  it('fills every Slot with the sample and ignores Skipped Slots', () => {
    const request = buildTestPrintRequest('layout', design(PRESETS['thermal-50-30'], 5), 3, SAMPLE_LABEL_ITEM);
    expect(request.labels).toHaveLength(3);
    expect(request.labels.every((label) => label.barcode === '5901234123457' && label.itemNo === 'WH-01028' && label.elements.length > 0)).toBe(true);
    expect(request.mediaTracking).toBe('continuous');
    const zpl = generateZpl(request);
    expect(zpl.match(/\^XA/g)).toHaveLength(3);
    expect(zpl).toContain('^FD5901234123457^FS');
  });

  it('prints only corner ticks for an Alignment Test, at each column of a multi-column roll', () => {
    const request = buildTestPrintRequest('alignment', design(threeColumnRoll, 2), 2, SAMPLE_LABEL_ITEM);
    expect(request.labels).toHaveLength(6);
    const zpl = generateZpl(request);
    expect(zpl).not.toContain('^FD');
    const rows = zpl.split('\n');
    expect(rows).toHaveLength(2);
    const grid = resolvePrintGrid(threeColumnRoll);
    for (const row of rows) {
      const marks = boxes(row);
      expect(marks).toHaveLength(24);
      for (let col = 0; col < 3; col += 1) {
        const left = grid.mLeft + col * (grid.lblW + grid.gapX);
        const slot = marks.slice(col * 8, col * 8 + 8);
        const [x, y, w, h, t] = slot[0];
        expect([x, y]).toEqual([mmToDots(left), mmToDots(grid.mTop)]);
        expect([w, h, t]).toEqual([24, 2, 2]);
        expect(Math.max(...slot.map(([bx, , bw]) => bx + bw))).toBe(mmToDots(left + grid.lblW));
        expect(Math.max(...slot.map(([, by, , bh]) => by + bh))).toBe(mmToDots(grid.mTop + grid.lblH));
      }
    }
    expect(boxes(zpl)[8].slice(0, 2)).toEqual([280, 8]);
    expect(boxes(zpl)[16].slice(0, 2)).toEqual([551, 8]);
  });
});
