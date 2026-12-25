import { describe, expect, it } from 'vitest';
import { DOCS_LANGUAGES, SCREENSHOTS } from '../../docs/src/screenshots.ts';
import { screenshotUiTextKeys, uiTextPattern } from './ui-text.ts';

describe('uiTextPattern', () => {
  it('matches the whole UI label in the capture language', () => {
    expect(uiTextPattern('localCount.takeover', 'en').test('Take over')).toBe(true);
    expect(uiTextPattern('localCount.takeover', 'id').test('Ambil alih')).toBe(true);
    expect(uiTextPattern('localCount.takeover', 'en').test('Take over now')).toBe(false);
  });

  it('accepts any value in place of a {{placeholder}}', () => {
    expect(uiTextPattern('localCount.lineFilterUncounted', 'en').test('Uncounted (6)')).toBe(true);
  });

  it('matches inside longer text when partial', () => {
    expect(uiTextPattern('nativeImport.warehouse', 'en', { partial: true }).test('Choose warehouse from report GUDANG PUSAT')).toBe(true);
  });

  it('rejects a key that is not a UI label', () => {
    expect(() => uiTextPattern('localCount.noSuchLabel', 'en')).toThrow(/localCount\.noSuchLabel/);
    expect(() => uiTextPattern('localCount', 'en')).toThrow(/localCount/);
  });
});

describe('capture-list UI labels', () => {
  // A wrong key would otherwise only show up as a 30 s timeout during capture.
  it('exist in every docs language', () => {
    const keys = screenshotUiTextKeys(SCREENSHOTS);
    expect(keys.length).toBeGreaterThan(0);
    for (const lang of DOCS_LANGUAGES) {
      for (const key of keys) expect(() => uiTextPattern(key, lang), `${key} (${lang})`).not.toThrow();
    }
  });
});
