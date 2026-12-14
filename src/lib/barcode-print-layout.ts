import { QTY_MODE } from '~/domain';
import type { PresetConfig, QtyMode } from '~/types';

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

export function printCopyCount(quantity: number, mode: QtyMode): number {
  if (mode !== QTY_MODE.MULTIPLY) return 1;
  return Math.floor(quantity > 0 ? quantity : 1);
}
