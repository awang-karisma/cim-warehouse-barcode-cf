import { describe, expect, it } from 'vitest';
import { createDefaultLayout, deserializeLayout, resolveActivePresetKey, serializeLayout } from './barcodeWorkspace';

describe('historical barcode layouts', () => {
  it('removes price while preserving every other valid element', () => {
    const name = { id: 'name', type: 'itemName', x: 7, y: 3, w: 12, h: 4, align: 'left', fontScale: 0.7, visible: true };
    const price = { id: 'price', type: 'price', x: 2, y: 8, w: 10, h: 2, align: 'right', fontScale: 1, visible: true };
    const result = deserializeLayout(JSON.stringify([price, name]), 38, 19);
    expect(result).toEqual([name]);
    expect(serializeLayout(result)).not.toContain('price');
  });
  it('uses dimension-aware defaults if no valid elements remain', () => {
    expect(deserializeLayout('[{"type":"price"}]', 30, 15)).toEqual(createDefaultLayout(30, 15));
    expect(createDefaultLayout(30, 15).find((element) => element.type === 'itemCode')?.w).toBeCloseTo(21.6);
  });

describe('selected barcode preset persistence', () => {
  it('restores built-ins and available server presets', () => {
    expect(resolveActivePresetKey('tj-121', [])).toBe('tj-121');
    expect(resolveActivePresetKey('server-7', ['server-7'])).toBe('server-7');
  });

  it('falls back to the default when the stored preset was deleted', () => {
    expect(resolveActivePresetKey('server-7', ['server-8'])).toBe('tj-108');
    expect(resolveActivePresetKey('missing', [])).toBe('tj-108');
  });
});
});
