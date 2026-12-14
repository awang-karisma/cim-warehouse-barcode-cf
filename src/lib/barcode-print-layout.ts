import { QTY_MODE } from '~/domain';
import type { LabelElement, PresetConfig, QtyMode } from '~/types';

export interface ResolvedPrintGrid {
  sheetW: number;
  sheetH: number;
  lblW: number;
  lblH: number;
  mTop: number;
  mLeft: number;
  isAudit: boolean;
  cols: number;
  rowsPerSheet: number;
  gapX: number;
  gapY: number;
  labelsPerSheet: number;
}

export function resolvePrintGrid(cfg: PresetConfig): ResolvedPrintGrid {
  const isAudit = cfg.isAuditSheet;
  const lblW = isAudit ? 190 : cfg.labelWidthMM;
  const lblH = isAudit ? 15 : cfg.labelHeightMM;
  const mTop = isAudit ? 10 : cfg.marginTopMM;
  const mLeft = isAudit ? 10 : cfg.marginLeftMM;

  let sheetW = cfg.paperWidthMM || 210;
  let sheetH = cfg.paperHeightMM || 297;
  if (cfg.paper === 'Roll') {
    sheetW = cfg.paperWidthMM > 0 ? cfg.paperWidthMM : lblW + mLeft * 2;
    sheetH = cfg.paperHeightMM > 0 ? cfg.paperHeightMM : lblH + mTop * 2;
  }

  const gapX = isAudit ? 0 : cfg.gapXMM;
  const gapY = isAudit ? 0 : cfg.gapYMM;

  let rowsPerSheet = 1;
  if (cfg.paper === 'Roll') {
    rowsPerSheet = 1;
  } else if (isAudit) {
    rowsPerSheet = 18;
  } else {
    rowsPerSheet =
      Math.floor((sheetH - mTop * 2 + gapY) / (lblH + gapY)) || 1;
  }

  const cols = isAudit ? 1 : cfg.cols;
  const labelsPerSheet = cols * rowsPerSheet;

  return {
    sheetW,
    sheetH,
    lblW,
    lblH,
    mTop,
    mLeft,
    isAudit,
    cols,
    rowsPerSheet,
    gapX,
    gapY,
    labelsPerSheet,
  };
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
