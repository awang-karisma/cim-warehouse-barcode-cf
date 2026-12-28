import { QTY_MODE } from '~/domain';
import type { LabelElement, PresetConfig, QtyMode } from '~/types';

export interface ResolvedPrintGrid {
  sheetW: number;
  sheetH: number;
  lblW: number;
  lblH: number;
  mTop: number;
  mLeft: number;
  cols: number;
  rowsPerSheet: number;
  gapX: number;
  gapY: number;
  labelsPerSheet: number;
}

export function resolvePrintGrid(cfg: PresetConfig): ResolvedPrintGrid {
  const lblW = cfg.labelWidthMM;
  const lblH = cfg.labelHeightMM;
  const mTop = cfg.marginTopMM;
  const mLeft = cfg.marginLeftMM;
  const gapX = cfg.gapXMM;
  const gapY = cfg.gapYMM;

  let sheetW = cfg.paperWidthMM || 210;
  let sheetH = cfg.paperHeightMM || 297;
  let rowsPerSheet = 1;
  if (cfg.paper === 'Roll') {
    sheetW = cfg.paperWidthMM > 0 ? cfg.paperWidthMM : lblW + mLeft * 2;
    sheetH = cfg.paperHeightMM > 0 ? cfg.paperHeightMM : lblH + mTop * 2;
  } else {
    rowsPerSheet =
      Math.floor((sheetH - mTop * 2 + gapY) / (lblH + gapY)) || 1;
  }

  const cols = cfg.cols;
  const labelsPerSheet = cols * rowsPerSheet;

  return {
    sheetW,
    sheetH,
    lblW,
    lblH,
    mTop,
    mLeft,
    cols,
    rowsPerSheet,
    gapX,
    gapY,
    labelsPerSheet,
  };
}

/** Length of each arm of an Alignment Test corner tick. */
export const CORNER_TICK_MM = 3;
/** Stroke width of a corner tick arm. */
export const CORNER_TICK_STROKE_MM = 0.3;

export interface MarkRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The eight bars of the four L-shaped corner ticks of one Slot, in millimetres
 * from the Slot's top-left corner. Each tick starts on the corner and runs into
 * the Slot; on small labels the arms shrink so ticks never meet.
 */
export function cornerTicks(width: number, height: number): MarkRect[] {
  const len = Math.max(0, Math.min(CORNER_TICK_MM, width / 2, height / 2));
  const t = Math.min(CORNER_TICK_STROKE_MM, len);
  if (len <= 0) return [];
  const right = width - len;
  const bottom = height - len;
  return [
    { x: 0, y: 0, w: len, h: t }, { x: 0, y: 0, w: t, h: len },
    { x: right, y: 0, w: len, h: t }, { x: width - t, y: 0, w: t, h: len },
    { x: 0, y: height - t, w: len, h: t }, { x: 0, y: bottom, w: t, h: len },
    { x: right, y: height - t, w: len, h: t }, { x: width - t, y: bottom, w: t, h: len },
  ];
}

const FIT_TOLERANCE_MM = 1e-6;

export function labelElementFits(element: LabelElement, width: number, height: number): boolean {
  return element.x >= 0 && element.y >= 0 && element.w > 0 && element.h > 0 &&
    element.x + element.w <= width + FIT_TOLERANCE_MM &&
    element.y + element.h <= height + FIT_TOLERANCE_MM;
}

export function draftGridFits(cfg: PresetConfig, grid: ResolvedPrintGrid): boolean {
  if (![cfg.paperWidthMM, cfg.paperHeightMM, cfg.labelWidthMM, cfg.labelHeightMM].every((n) => Number.isFinite(n) && n > 0) ||
      ![cfg.marginLeftMM, cfg.marginTopMM, cfg.gapXMM, cfg.gapYMM].every((n) => Number.isFinite(n) && n >= 0) ||
      !Number.isSafeInteger(grid.labelsPerSheet) || !Number.isInteger(cfg.cols) ||
      cfg.cols < 1 || grid.rowsPerSheet < 1 || grid.labelsPerSheet > 500) return false;

  const right = grid.mLeft + grid.cols * grid.lblW + (grid.cols - 1) * grid.gapX;
  const bottom = grid.mTop + grid.rowsPerSheet * grid.lblH + (grid.rowsPerSheet - 1) * grid.gapY;
  return right <= grid.sheetW + FIT_TOLERANCE_MM && bottom <= grid.sheetH + FIT_TOLERANCE_MM;
}

export function printCopyCount(quantity: number, mode: QtyMode): number {
  if (mode !== QTY_MODE.MULTIPLY) return 1;
  return Math.floor(quantity > 0 ? quantity : 1);
}
