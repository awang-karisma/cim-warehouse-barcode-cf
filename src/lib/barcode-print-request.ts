import type { MediaTracking } from '~/domain';
import type { BarcodeItem, BarcodePresetSettings, LabelElement, LabelLayout } from '~/types';
import { cornerTicks, type ResolvedPrintGrid } from './barcode-print-layout';

export type { MediaTracking } from '~/domain';

export type BarcodeDpi = 203 | 300;
export type BarcodeSymbology = BarcodePresetSettings['symbology'];

export interface BarcodePrintLabel {
  barcode: string;
  itemName: string;
  itemNo: string;
  unit: string;
  elements: LabelElement[];
  /** Position of this slot in the resolved grid. Added by the request builder. */
  position?: { row: number; col: number };
  /** Draw Alignment Test corner ticks on this Slot (needs the request's grid). */
  cornerTicks?: boolean;
}

export interface BarcodePrintRequest {
  widthMm: number;
  heightMm: number;
  dpi: BarcodeDpi;
  mediaTracking: MediaTracking;
  labels: BarcodePrintLabel[];
  /** Kept with the request so generation cannot drift from the preview grid. */
  grid?: ResolvedPrintGrid;
  settings?: Pick<BarcodePresetSettings, 'symbology' | 'font_size' | 'barcode_height'>;
}

export class UnsupportedBarcodeElementError extends Error {
  readonly kind = 'unsupported-element' as const;
  constructor(type: string) {
    super(`Label element type is not supported by direct ZPL printing: ${type}`);
    this.name = 'UnsupportedBarcodeElementError';
  }
}

export function buildBarcodePrintRequest(
  items: readonly (BarcodeItem | undefined)[],
  grid: ResolvedPrintGrid,
  layout: LabelLayout,
  dpi: BarcodeDpi,
  mediaTracking: MediaTracking,
  settings?: Pick<BarcodePresetSettings, 'symbology' | 'font_size' | 'barcode_height'>,
): BarcodePrintRequest {
  const labels = items.map((item, index): BarcodePrintLabel => {
    const row = Math.floor(index / grid.cols);
    const col = index % grid.cols;
    return {
      barcode: item?.barcode || item?.itemNo || '',
      itemName: item?.itemName ?? '',
      itemNo: item?.itemNo ?? '',
      unit: item?.unit ?? '',
      elements: item ? layout.map((element) => ({ ...element })) : [],
      position: { row, col },
    };
  });
  return {
    widthMm: grid.sheetW,
    // ^LL describes the resolved physical row/media height, including margins.
    heightMm: grid.sheetH,
    dpi,
    mediaTracking,
    labels,
    grid,
    settings: settings ? { ...settings } : undefined,
  };
}

export function mmToDots(mm: number, dpi: BarcodeDpi = 203): number {
  return Math.round((mm / 25.4) * dpi);
}

function escapeZplValue(value: string): string {
  let escaped = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    // ^FH makes _XX a safe hexadecimal byte escape. Escape the introducer,
    // command characters and every ASCII control character. This preserves
    // ordinary user text while making it impossible to inject a ZPL command.
    if (code < 0x20 || code === 0x7f || char === '^' || char === '~' || char === '_') {
      escaped += `_${code.toString(16).toUpperCase().padStart(2, '0')}`;
    } else {
      escaped += char;
    }
  }
  return escaped;
}

export const escapeZplText = escapeZplValue;

function textValue(element: LabelElement, label: BarcodePrintLabel): string {
  switch (element.type) {
    case 'company': return element.customText || 'WAREHOUSE';
    case 'itemName': return label.itemName;
    case 'barcodeText': return label.barcode;
    case 'itemCode': return label.itemNo;
    case 'unit': return label.unit || 'Pcs';
    case 'customText': return element.customText || '';
    default: return '';
  }
}

function fontHeight(element: LabelElement, settings: BarcodePrintRequest['settings']): number {
  const base = settings?.font_size === 'small' ? 14 : settings?.font_size === 'large' ? 24 : 18;
  return Math.max(1, Math.round(base * Math.max(0.1, element.fontScale)));
}

function barcodeCommand(symbology: BarcodeSymbology, height: number): string {
  switch (symbology) {
    case 'CODE128': return `^BCN,${height},Y,N,N`;
    case 'CODE39': return `^B3N,${height},Y,N,N`;
    case 'EAN13': return `^BEN,${height},Y,N`;
    case 'QRCODE': return '^BQN,2,4';
    case 'DATAMATRIX': return '^BXN,5,200,0,0';
    default: throw new UnsupportedBarcodeElementError(`barcode symbology ${String(symbology)}`);
  }
}

function elementZpl(
  element: LabelElement,
  label: BarcodePrintLabel,
  request: BarcodePrintRequest,
  xOffset: number,
  yOffset: number,
): string {
  const x = mmToDots(xOffset + element.x, request.dpi);
  const y = mmToDots(yOffset + element.y, request.dpi);
  const w = mmToDots(element.w, request.dpi);
  const h = mmToDots(element.h, request.dpi);
  const at = `^FO${x},${y}`;
  switch (element.type) {
    case 'separator': return `${at}^GB${w},${Math.max(1, Math.min(h, 2))},1^FS`;
    case 'barcode': {
      const symbology = request.settings?.symbology ?? 'CODE128';
      const commandHeight = Math.max(1, h);
      const value = escapeZplValue(label.barcode);
      const data = symbology === 'QRCODE' ? `LA${value}` : value;
      return `${at}${barcodeCommand(symbology, commandHeight)}^FH^FD${data}^FS`;
    }
    case 'company':
    case 'itemName':
    case 'barcodeText':
    case 'itemCode':
    case 'unit':
    case 'customText': {
      const align = element.align === 'center' ? 'C' : element.align === 'right' ? 'R' : 'L';
      const value = escapeZplValue(textValue(element, label));
      return `${at}^A0N,${fontHeight(element, request.settings)},${fontHeight(element, request.settings)}^FB${w},1,0,${align},0^FH^FD${value}^FS`;
    }
    default: throw new UnsupportedBarcodeElementError(String(element.type));
  }
}

/** Corner ticks of one Slot as filled ^GB boxes; each edge is rounded on its own so ticks land on the Slot's corners. */
function cornerTickZpl(grid: ResolvedPrintGrid, dpi: BarcodeDpi, xOffset: number, yOffset: number): string {
  return cornerTicks(grid.lblW, grid.lblH).map((mark) => {
    const x0 = mmToDots(xOffset + mark.x, dpi);
    const y0 = mmToDots(yOffset + mark.y, dpi);
    const w = Math.max(1, mmToDots(xOffset + mark.x + mark.w, dpi) - x0);
    const h = Math.max(1, mmToDots(yOffset + mark.y + mark.h, dpi) - y0);
    return `^FO${x0},${y0}^GB${w},${h},${Math.min(w, h)}^FS`;
  }).join('');
}

function trackingCommand(mediaTracking: MediaTracking): string {
  return mediaTracking === 'continuous' ? '^MNN' : mediaTracking === 'mark' ? '^MNM' : '^MNY';
}

/** Generate one raw ZPL job (^XA ... ^XZ) for every physical grid row. */
export function generateZpl(request: BarcodePrintRequest): string {
  if (!Number.isFinite(request.widthMm) || request.widthMm <= 0 || !Number.isFinite(request.heightMm) || request.heightMm <= 0) {
    throw new Error('Invalid print dimensions');
  }
  if (request.grid && request.grid.rowsPerSheet > 1) {
    throw new UnsupportedBarcodeElementError('multi-row print grids');
  }
  const grid = request.grid;
  const cols = grid?.cols ?? (request.labels.length || 1);
  const sheetWidth = mmToDots(request.widthMm, request.dpi);
  const rowHeight = mmToDots(request.heightMm, request.dpi);
  const rows = grid ? Math.max(1, Math.ceil(request.labels.length / cols)) : 1;
  const output: string[] = [];
  for (let row = 0; row < rows; row += 1) {
    const start = row * cols;
    const rowLabels = request.labels.slice(start, start + cols);
    const body: string[] = [];
    for (let col = 0; col < rowLabels.length; col += 1) {
      const label = rowLabels[col];
      const position = label.position;
      const xOffset = position && grid ? grid.mLeft + position.col * (grid.lblW + grid.gapX) : grid ? grid.mLeft + col * (grid.lblW + grid.gapX) : 0;
      const yOffset = grid ? grid.mTop : 0;
      for (const element of label.elements) {
        if (element.visible) body.push(elementZpl(element, label, request, xOffset, yOffset));
      }
      if (label.cornerTicks && grid) body.push(cornerTickZpl(grid, request.dpi, xOffset, yOffset));
    }
    output.push(`^XA^CI28^PW${sheetWidth}^LL${rowHeight}${trackingCommand(request.mediaTracking)}${body.join('')}^XZ`);
  }
  return output.join('\n');
}
