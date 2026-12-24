import { describe, expect, it } from 'vitest';
import { resolvePrintGrid } from './barcode-print-layout';
import { buildBarcodePrintRequest, escapeZplText, generateZpl, mmToDots, type BarcodePrintRequest } from './barcode-print-request';
import { createBarcodePrintClient } from './barcode-print-client';
import type { PrintHelperClient } from './print-helper';
import type { BarcodeItem, LabelLayout, PresetConfig } from '~/types';

const config: PresetConfig = {
  name: 'roll', paper: 'Roll', paperWidthMM: 110, paperHeightMM: 17,
  labelWidthMM: 33, labelHeightMM: 15, cols: 3, rows: 1,
  gapXMM: 1, gapYMM: 0, marginTopMM: 1, marginLeftMM: 1, isAuditSheet: false,
};
const grid = resolvePrintGrid(config);
const layout: LabelLayout = [
  { id: 'barcode', type: 'barcode', x: 0, y: 2, w: 31, h: 7, align: 'center', fontScale: 1, visible: true },
  { id: 'name', type: 'itemName', x: 0, y: 0, w: 31, h: 2, align: 'left', fontScale: 1, visible: true },
];
const item = (barcode: string): BarcodeItem => ({ id: 1, selected: true, itemNo: barcode, itemName: 'Item', barcode, quantity: 1, unit: 'Pcs' });

function request(items: readonly (BarcodeItem | undefined)[] = [item('00123'), item('00456'), item('00789')]): BarcodePrintRequest {
  return buildBarcodePrintRequest(items, grid, layout, 203, 'continuous', { symbology: 'CODE128', font_size: 'medium', barcode_height: 'medium' });
}

describe('barcode print request and ZPL', () => {
  it('rounds millimetres to dots at printer dpi', () => {
    expect(mmToDots(25.4, 203)).toBe(203);
    expect(mmToDots(1, 203)).toBe(8);
    expect(mmToDots(1.25, 300)).toBe(15);
  });

  it('places labels and enables UTF-8 without adding printer metadata', () => {
    const zpl = generateZpl(request());
    expect(zpl).toContain('^XA^CI28^PW879');
    expect(zpl).toContain('^LL136');
    expect(zpl).toContain('^FO8,24');
    expect(zpl).toContain('^FO280,24');
    expect(zpl).toContain('^FO551,24');
  });

  it('escapes ZPL control characters without changing leading-zero barcode data', () => {
    expect(escapeZplText('A^B~C\n_D')).toBe('A_5EB_7EC_0A_5FD');
    const zpl = generateZpl(request([item('00123'), undefined, item('00789')]));
    expect(zpl).toContain('^FD00123^FS');
    expect(zpl).toContain('^FD00789^FS');
    expect(zpl.match(/\^XA/g)).toHaveLength(1);
    expect(zpl.match(/\^CI28/g)).toHaveLength(1);
    expect(zpl.match(/\^XZ/g)).toHaveLength(1);
  });

  it('selects each media tracking command and emits a job per output row', () => {
    expect(generateZpl(request()).match(/\^MNN/g)).toHaveLength(1);
    expect(generateZpl({ ...request(), mediaTracking: 'web' })).toContain('^MNY');
    expect(generateZpl({ ...request(), mediaTracking: 'mark' })).toContain('^MNM');
    const rows = generateZpl(request([item('1'), item('2'), item('3'), item('4'), undefined, item('6')]));
    expect(rows.match(/\^XA/g)).toHaveLength(2);
    expect(rows.match(/\^CI28/g)).toHaveLength(2);
    expect(rows.match(/\^XZ/g)).toHaveLength(2);
  });

  it('posts generated ZPL through the Helper and preserves the request', async () => {
    const original = request();
    const snapshot = JSON.stringify(original);
    let sent = '';
    const helper: PrintHelperClient = {
      status: async () => ({ version: '0.1.0', printer: 'KASSEN E4602', ready: true, busy: false }),
      printZpl: async (zpl) => { sent = zpl; return { ok: true, printer: 'KASSEN E4602' }; },
    };
    const result = await createBarcodePrintClient(helper).print(original);
    expect(result).toEqual({ ok: true, value: { printer: 'KASSEN E4602' } });
    expect(sent).toContain('^CI28');
    expect(JSON.stringify(original)).toBe(snapshot);
  });

  it('keeps an interrupted batch non-retryable', async () => {
    let calls = 0;
    const helper: PrintHelperClient = {
      status: async () => ({ version: '0.1.0', printer: 'KASSEN E4602', ready: true, busy: false }),
      printZpl: async () => { calls += 1; return { ok: false, code: 'interrupted', mayHaveSent: true, message: 'some labels may have printed' }; },
    };
    const result = await createBarcodePrintClient(helper).print(request());
    expect(result).toMatchObject({ ok: false, error: { kind: 'interrupted', mayHaveSent: true } });
    expect(calls).toBe(1);
  });

  it('rejects multi-row grids rather than misplacing labels', () => {
    expect(() => generateZpl({ ...request(), grid: { ...grid, rowsPerSheet: 2 } })).toThrow(/multi-row print grids/);
  });
});
