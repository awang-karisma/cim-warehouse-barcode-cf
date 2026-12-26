import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Screenshot } from '../../docs/src/screenshots.ts';
import { expectedFiles, parseOnly, publishScreenshots, samePicture, selectEntries } from './publish.ts';

function png(color: [number, number, number], options: { deflateLevel?: number } = {}): Buffer {
  const image = new PNG({ width: 2, height: 2 });
  for (let i = 0; i < image.data.length; i += 4) image.data.set([...color, 255], i);
  return PNG.sync.write(image, { deflateLevel: options.deflateLevel ?? 9 });
}

function folders() {
  const root = mkdtempSync(join(tmpdir(), 'publish-test-'));
  const stagingDir = join(root, 'staging');
  const outputDir = join(root, 'committed');
  mkdirSync(stagingDir);
  mkdirSync(outputDir);
  return { stagingDir, outputDir };
}

const RED: [number, number, number] = [255, 0, 0];
const BLUE: [number, number, number] = [0, 0, 255];

describe('publishScreenshots', () => {
  it('writes new images and changed pictures, and leaves the same picture alone', () => {
    const { stagingDir, outputDir } = folders();
    writeFileSync(join(stagingDir, 'new.en.png'), png(RED));
    writeFileSync(join(stagingDir, 'changed.en.png'), png(BLUE));
    writeFileSync(join(outputDir, 'changed.en.png'), png(RED));
    // Same picture, different PNG encoding: still unchanged.
    writeFileSync(join(stagingDir, 'same.en.png'), png(RED, { deflateLevel: 1 }));
    const committedSame = png(RED, { deflateLevel: 9 });
    writeFileSync(join(outputDir, 'same.en.png'), committedSame);

    const result = publishScreenshots({
      stagingDir,
      outputDir,
      captured: ['new.en.png', 'changed.en.png', 'same.en.png'],
      expected: new Set(['new.en.png', 'changed.en.png', 'same.en.png']),
    });

    expect(result).toEqual({ written: ['new.en.png', 'changed.en.png'], unchanged: ['same.en.png'], removed: [] });
    expect(samePicture(join(outputDir, 'changed.en.png'), join(stagingDir, 'changed.en.png'))).toBe(true);
    expect(readFileSync(join(outputDir, 'same.en.png')).equals(committedSame)).toBe(true);
  });

  it('keeps the committed image of an entry that was skipped or not selected', () => {
    const { stagingDir, outputDir } = folders();
    writeFileSync(join(outputDir, 'accurate-report.png'), png(RED));

    const result = publishScreenshots({ stagingDir, outputDir, captured: [], expected: new Set(['accurate-report.png']) });

    expect(result).toEqual({ written: [], unchanged: [], removed: [] });
    expect(existsSync(join(outputDir, 'accurate-report.png'))).toBe(true);
  });

  it('deletes committed images that no capture-list entry names', () => {
    const { stagingDir, outputDir } = folders();
    writeFileSync(join(outputDir, 'dropped.en.png'), png(RED));
    writeFileSync(join(outputDir, 'kept.en.png'), png(RED));

    const result = publishScreenshots({ stagingDir, outputDir, captured: [], expected: new Set(['kept.en.png']) });

    expect(result.removed).toEqual(['dropped.en.png']);
    expect(readdirSync(outputDir)).toEqual(['kept.en.png']);
  });
});

const app = (id: string): Screenshot => ({ id, source: 'app', perLanguage: true, screen: { path: '/' }, crop: 'full-screen' });
const accurate = (id: string): Screenshot => ({
  id,
  source: 'accurate',
  perLanguage: false,
  screen: { module: 'accurate__inventory__stock-opname-order' },
  crop: 'full-screen',
});

describe('samePicture', () => {
  it('ignores anti-aliasing noise but not a visible change', () => {
    const { stagingDir } = folders();
    const write = (name: string, color: [number, number, number]) => {
      writeFileSync(join(stagingDir, name), png(color));
      return join(stagingDir, name);
    };
    const base = write('base.png', [200, 200, 200]);
    expect(samePicture(base, write('noise.png', [202, 199, 200]))).toBe(true);
    expect(samePicture(base, write('visible.png', [200, 200, 230]))).toBe(false);
  });
});

describe('selectEntries', () => {
  const entries = [app('queue'), app('design'), accurate('report')];

  it('selects every entry by default', () => {
    expect(selectEntries(entries, [])).toEqual(entries);
  });

  it('selects by source and by capture-list ID', () => {
    expect(selectEntries(entries, ['accurate']).map((entry) => entry.id)).toEqual(['report']);
    expect(selectEntries(entries, ['design', 'report']).map((entry) => entry.id)).toEqual(['design', 'report']);
  });

  it('refuses an unknown word', () => {
    expect(() => selectEntries(entries, ['desing'])).toThrow('--only: no capture-list entry or source named "desing"');
  });
});

describe('expectedFiles', () => {
  it('names per-language images twice and shared ones once', () => {
    expect([...expectedFiles([app('queue'), accurate('report')])].sort()).toEqual(['queue.en.png', 'queue.id.png', 'report.png']);
  });
});

describe('parseOnly', () => {
  it('reads repeated and comma-separated --only values', () => {
    expect(parseOnly(['--only', 'app', '--only=queue, design'])).toEqual(['app', 'queue', 'design']);
    expect(parseOnly([])).toEqual([]);
  });

  it('refuses --only without a value', () => {
    expect(() => parseOnly(['--only'])).toThrow('--only needs a value');
  });
});
