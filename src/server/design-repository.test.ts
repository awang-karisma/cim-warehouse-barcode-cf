import { describe, expect, it } from 'vitest';
import { defaultBarcodePresetSettings, normalizeBarcodePresetSettings } from './design-repository';

describe('barcode preset settings', () => {
  it('defaults legacy settings to continuous media tracking', () => {
    expect(defaultBarcodePresetSettings().media_tracking).toBe('continuous');
    expect(normalizeBarcodePresetSettings('{}').media_tracking).toBe('continuous');
    expect(normalizeBarcodePresetSettings('{"symbology":"CODE128"}').media_tracking).toBe('continuous');
  });

  it('round-trips a selected media tracking value', () => {
    const settings = normalizeBarcodePresetSettings(JSON.stringify({
      symbology: 'CODE128',
      barcode_height: 'medium',
      font_size: 'medium',
      qty_mode: 'multiply',
      media_tracking: 'mark',
      skip_count: 0,
      show_screen_border: true,
      zoom: 1,
    }));
    expect(settings.media_tracking).toBe('mark');
  });

  it('falls back for invalid persisted media values', () => {
    expect(normalizeBarcodePresetSettings('{"media_tracking":"invalid"}').media_tracking).toBe('continuous');
  });
});
