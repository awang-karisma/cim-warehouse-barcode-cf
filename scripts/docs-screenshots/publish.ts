// Moving a capture run into the committed screenshot folder. The capture writes
// into a staging folder; publishing then
// - writes a staged image only when its picture differs from the committed one,
//   so a screen that did not change leaves git untouched,
// - keeps the committed image of every entry that was skipped or not selected,
// - deletes committed images that no capture-list entry names any more.
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { DOCS_LANGUAGES, screenshotFileName, type Screenshot } from '../../docs/src/screenshots.ts';

/** Every image file the capture list asks for, in both languages. */
export function expectedFiles(entries: readonly Screenshot[]): Set<string> {
  return new Set(entries.flatMap((entry) => DOCS_LANGUAGES.map((lang) => screenshotFileName(entry, lang))));
}

/**
 * The entries a run captures. `only` holds `app`, `accurate` or capture-list IDs;
 * empty means every entry. An unknown word throws, so a typo never captures nothing.
 */
export function selectEntries<T extends Screenshot>(entries: readonly T[], only: readonly string[]): T[] {
  if (only.length === 0) return [...entries];
  const unknown = only.filter((word) => word !== 'app' && word !== 'accurate' && !entries.some((entry) => entry.id === word));
  if (unknown.length > 0) {
    throw new Error(`--only: no capture-list entry or source named ${unknown.map((word) => `"${word}"`).join(', ')}`);
  }
  return entries.filter((entry) => only.includes(entry.source) || only.includes(entry.id));
}

/** Reads `--only a,b --only c` (or `--only=a`) from command-line arguments. */
export function parseOnly(args: readonly string[]): string[] {
  const words: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const value = arg === '--only' ? args[++i] : arg.startsWith('--only=') ? arg.slice('--only='.length) : undefined;
    if (arg === '--only' && value === undefined) throw new Error('--only needs a value: app, accurate or capture-list IDs');
    if (value !== undefined) words.push(...value.split(',').map((word) => word.trim()).filter(Boolean));
  }
  return words;
}

/**
 * Largest per-channel difference (0–255) still counted as the same pixel.
 * Chromium's anti-aliasing varies between runs of the same screen by 1–2 at
 * element edges, which no one can see; changed text or colour moves pixels by
 * far more than this.
 */
export const RENDERING_NOISE = 8;

/** True when both PNG files hold the same picture, whatever their encoding. */
export function samePicture(pathA: string, pathB: string): boolean {
  const a = PNG.sync.read(readFileSync(pathA));
  const b = PNG.sync.read(readFileSync(pathB));
  if (a.width !== b.width || a.height !== b.height) return false;
  for (let i = 0; i < a.data.length; i++) {
    if (Math.abs(a.data[i] - b.data[i]) > RENDERING_NOISE) return false;
  }
  return true;
}

export interface PublishResult {
  /** New or changed images, written into the committed folder. */
  written: string[];
  /** Captured, but the same picture as the committed image: left alone. */
  unchanged: string[];
  /** Committed images no capture-list entry names: deleted. */
  removed: string[];
}

export function publishScreenshots(options: {
  stagingDir: string;
  outputDir: string;
  /** Files captured successfully into `stagingDir`. */
  captured: readonly string[];
  /** Files the whole capture list asks for (see `expectedFiles`). */
  expected: ReadonlySet<string>;
}): PublishResult {
  const result: PublishResult = { written: [], unchanged: [], removed: [] };
  for (const file of options.captured) {
    const staged = join(options.stagingDir, file);
    const committed = join(options.outputDir, file);
    if (existsSync(committed) && samePicture(staged, committed)) {
      result.unchanged.push(file);
    } else {
      copyFileSync(staged, committed);
      result.written.push(file);
    }
  }
  for (const file of readdirSync(options.outputDir)) {
    if (file.endsWith('.png') && !options.expected.has(file)) {
      rmSync(join(options.outputDir, file));
      result.removed.push(file);
    }
  }
  return result;
}
