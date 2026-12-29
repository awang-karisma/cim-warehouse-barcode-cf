// `pnpm docs:screenshots [--only app|accurate|<entry id>,…]`: captures the
// capture-list entries and updates the committed screenshot folder (see
// publish.ts): only changed pictures are written, a skipped entry keeps its
// committed image, and images of removed entries are deleted. A skipped
// screenshot is a warning, never a failure. Builds never run this: they use the
// committed images.
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import JsBarcode from 'jsbarcode';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Locator, Page } from 'playwright';
import {
  DOCS_LANGUAGES,
  SCREENSHOT_DIR,
  SCREENSHOTS,
  screenshotFileName,
  type AccurateScreenshot,
  type AppScreenshot,
  type DocsLanguage,
  type MockSessionState,
  type MockUpload,
  type ScreenStep,
  type Target,
} from '../../docs/src/screenshots.ts';
import { captureAccurateScreenshots } from './accurate.ts';
import { startLocalApp, type LocalApp } from './local-app.ts';
import { snapshotReport, trackingReferenceReport } from './mock-data/accurate-reports.ts';
import { loadFixture, type MockFixture } from './mock-data/fixture.ts';
import { printQueueWorkbook, seedApp, type SeededApp } from './seed-app.ts';
import { expectedFiles, parseOnly, publishScreenshots, selectEntries, type PublishResult } from './publish.ts';
import { firstLine, inGitHubActions, VIEWPORT, warn, xlsxFile } from './shared.ts';
import { uiTextPattern } from './ui-text.ts';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUTPUT_DIR = join(REPO_ROOT, SCREENSHOT_DIR);
const LANGUAGE_MENU_ITEMS: Record<DocsLanguage, string> = { en: 'English', id: 'Bahasa Indonesia' };
// Development-only overlays that are not part of the app's UI, and toasts:
// transient feedback from the capture steps (taking over a lock, …).
const HIDE_OVERLAYS = [
  '[data-solid-dev-toolbar] { display: none !important; }',
  '[role="region"][aria-label^="Notifications"] { display: none !important; }',
].join('\n');
const MOCK_UPLOADS: Record<MockUpload, (fixture: MockFixture, seed: SeededApp) => Promise<Parameters<Page['setInputFiles']>[1]>> = {
  'replacement-invalid.xlsx': async (_, seed) => seed.forms!.invalid,
  'replacement-preview.xlsx': async (_, seed) => seed.forms!.preview,
  'print-queue.xlsx': async (fixture) => (await printQueueWorkbook(fixture)).file,
  'kuantitas-barang-per-gudang.xlsx': async (fixture) => xlsxFile('kuantitas-barang-per-gudang.xlsx', await snapshotReport(fixture)),
  'stok-nomor-seri-gudang-pusat.xlsx': async (fixture) =>
    xlsxFile('stok-nomor-seri-gudang-pusat.xlsx', await trackingReferenceReport(fixture, 'GUDANG PUSAT')),
};

interface Result {
  file: string;
  skipped?: string;
}

async function main(): Promise<{ results: Result[]; published: PublishResult }> {
  const selected = selectEntries(SCREENSHOTS, parseOnly(process.argv.slice(2)));
  const stagingDir = mkdtempSync(join(tmpdir(), 'docs-screenshots-'));
  try {
    const results: Result[] = [];
    const apps = selected.filter((entry): entry is AppScreenshot => entry.source === 'app');
    if (apps.length > 0) results.push(...(await captureAppScreenshots(loadFixture(), apps, stagingDir)));
    // Accurate entries: logs into the Accurate test account, docs Data Usaha only.
    const accurate = selected.filter((entry): entry is AccurateScreenshot => entry.source === 'accurate');
    if (accurate.length > 0) {
      results.push(...(await captureAccurateScreenshots({ entries: accurate, outputDir: stagingDir, repoRoot: REPO_ROOT })));
    }
    mkdirSync(OUTPUT_DIR, { recursive: true });
    const published = publishScreenshots({
      stagingDir,
      outputDir: OUTPUT_DIR,
      captured: results.filter((result) => !result.skipped).map((result) => result.file),
      expected: expectedFiles(SCREENSHOTS),
    });
    return { results, published };
  } finally {
    rmSync(stagingDir, { recursive: true, force: true });
  }
}

// Replace Chromium's moving test pattern with a single looping barcode frame.
function cameraArgs(outputDir: string): string[] {
  const barcode = {} as { encodings: { data: string }[] };
  JsBarcode(barcode as unknown as HTMLCanvasElement, 'LFN485', { format: 'CODE128' });
  const bits = barcode.encodings[0].data;
  const frame = Buffer.alloc(640 * 480 * 1.5, 128);
  frame.fill(235, 0, 640 * 480);
  const left = (640 - bits.length * 4) / 2;
  for (let y = 120; y < 264; y++) {
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] === '1') frame.fill(16, y * 640 + left + i * 4, y * 640 + left + i * 4 + 4);
    }
  }
  const path = join(outputDir, 'camera.y4m');
  writeFileSync(path, Buffer.concat([Buffer.from('YUV4MPEG2 W640 H480 F30:1 Ip A1:1 C420\nFRAME\n'), frame]));
  return ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${path}`];
}

async function captureAppScreenshots(fixture: MockFixture, apps: AppScreenshot[], outputDir: string): Promise<Result[]> {
  const shots = apps.flatMap((entry) =>
    DOCS_LANGUAGES.map((lang) => ({ entry, lang, file: screenshotFileName(entry, lang) })),
  );
  const skipAll = (reason: string) => shots.map(({ file }) => ({ file, skipped: reason }));

  let browser: Browser;
  try {
    const { chromium } = await import('playwright');
    const args = apps.some((entry) => entry.id === 'opname-camera-scan') ? cameraArgs(outputDir) : [];
    browser = await chromium.launch({ args });
  } catch (error) {
    return skipAll(`headless Chromium is not available (${firstLine(error)}); run \`pnpm exec playwright install chromium\``);
  }

  let app: LocalApp | undefined;
  try {
    app = await startLocalApp(REPO_ROOT);
    let seed: SeededApp;
    try {
      const issueForms = apps.some(entry => entry.screen.steps?.some(step => 'upload' in step && step.file.startsWith('replacement-')));
      seed = await seedApp(browser, app.url, fixture, issueForms);
      await app.pinTimestamps();
      if (apps.some((entry) => entry.restoreData)) await app.snapshotData();
    } catch (error) {
      return skipAll(`the mock data could not be loaded (${firstLine(error)})`);
    }
    const results: Result[] = [];
    for (const { entry, lang, file } of shots) {
      try {
        await captureApp(browser, app.url, seed, fixture, entry, lang, join(outputDir, file));
        results.push({ file });
      } catch (error) {
        results.push({ file, skipped: `capture failed (${firstLine(error)})` });
      } finally {
        // Its steps wrote to the mock data: put the seeded data back for the next capture.
        if (entry.restoreData) await app.restoreData();
      }
    }
    return results;
  } catch (error) {
    return skipAll(`the local app did not start (${firstLine(error)})`);
  } finally {
    app?.stop();
    await browser.close();
  }
}

async function captureApp(
  browser: Browser,
  baseUrl: string,
  seed: SeededApp,
  fixture: MockFixture,
  entry: AppScreenshot,
  lang: DocsLanguage,
  path: string,
) {
  const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'light', locale: lang === 'id' ? 'id-ID' : 'en-US', storageState: seed.storageState });
  try {
    const page = await context.newPage();
    await page.goto(new URL(entry.screen.path, baseUrl).href, { waitUntil: 'networkidle' });
    await useLanguage(page, lang);
    await page.addStyleTag({ content: HIDE_OVERLAYS });
    if (entry.screen.session) await openSession(page, fixture, entry.screen.session, lang);
    for (const step of entry.screen.steps ?? []) await runStep(page, fixture, seed, step, lang);
    // No focus ring or hover state left over from the steps.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.mouse.move(0, VIEWPORT.height - 1);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    if (entry.crop === 'full-screen') {
      await page.screenshot({ path, animations: 'disabled' });
    } else {
      await page.locator(entry.crop.selector).screenshot({ path, animations: 'disabled' });
    }
  } finally {
    await context.close();
  }
}

// Opens the mock Opname Session in `state` from Select Session, as a user would.
async function openSession(page: Page, fixture: MockFixture, state: MockSessionState, lang: DocsLanguage) {
  const session = fixture.app.sessions.find((candidate) => candidate.state === state);
  if (!session) throw new Error(`the mock dataset has no ${state} session`);
  await page.getByRole('row')
    .filter({ has: page.getByText(session.warehouse, { exact: true }) })
    .getByRole('button', { name: uiTextPattern('localCount.openSession', lang) })
    .click();
  await page.waitForLoadState('networkidle');
}

async function runStep(page: Page, fixture: MockFixture, seed: SeededApp, step: ScreenStep, lang: DocsLanguage) {
  if ('click' in step) await locate(page, step.click, lang).click();
  else if ('fill' in step) await locate(page, step.fill, lang).fill(step.text);
  else if ('select' in step) await locate(page, step.select, lang).selectOption(step.value);
  else if ('upload' in step) await locate(page, step.upload, lang).setInputFiles(await MOCK_UPLOADS[step.file](fixture, seed));
  else if ('press' in step) await locate(page, step.press, lang).press(step.key);
  else if ('hold' in step) {
    await locate(page, step.hold, lang).focus();
    await page.keyboard.down('Space');
    try {
      await locate(page, step.until, lang).first().waitFor();
    } finally {
      await page.keyboard.up('Space');
    }
  } else await locate(page, step.waitFor, lang).first().waitFor();
  await page.waitForLoadState('networkidle');
}

function locate(page: Page, target: Target, lang: DocsLanguage): Locator {
  if (typeof target === 'string') return page.locator(target);
  if ('label' in target) return page.getByLabel(uiTextPattern(target.label, lang, { partial: true }));
  const scope = target.within ? page.locator(target.within) : page;
  return scope.getByRole(target.role as Parameters<Page['getByRole']>[0], { name: uiTextPattern(target.name, lang) });
}

// The no-sign-in user always starts in English, so pick the language the way a
// user would: through the header's language menu.
async function useLanguage(page: Page, lang: DocsLanguage) {
  if ((await page.locator('html').getAttribute('lang')) === lang) return;
  await page.getByRole('button', { name: /^(Change language|Ganti bahasa)$/ }).click();
  await page.getByRole('menuitem', { name: LANGUAGE_MENU_ITEMS[lang] }).click();
  await page.locator(`html[lang="${lang}"]`).waitFor();
  // The menu returns focus to its button once closed; drop it so no focus ring shows.
  await page.getByRole('menu').waitFor({ state: 'detached' });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(0, VIEWPORT.height - 1);
  await page.waitForLoadState('networkidle');
}

// In GitHub Actions each warning becomes a workflow annotation, and the report
// also goes to the job summary (Actions shows only the first 10 annotations per step).
function report({ results, published }: { results: Result[]; published: PublishResult }) {
  const skipped = results.filter((result) => result.skipped);
  const summary =
    `docs screenshots: ${published.written.length} written, ${published.unchanged.length} unchanged, ` +
    `${skipped.length} skipped (committed image kept), ${published.removed.length} removed`;
  for (const result of skipped) warn(`skipped screenshot ${result.file}: ${result.skipped}`);
  for (const file of published.written) console.log(`written screenshot ${file}`);
  for (const file of published.removed) console.log(`removed screenshot ${file} (no capture-list entry)`);
  console.log(summary);
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (inGitHubActions && summaryFile) {
    const lines = skipped.map((result) => `- \`${result.file}\`: ${result.skipped}`);
    appendFileSync(summaryFile, [`### ${summary}`, '', ...lines, ''].join('\n'));
  }
}

// A skipped screenshot only warns; a crash (bad --only, broken fixture, …) fails
// the command, so nothing is half-published silently.
try {
  report(await main());
} catch (error) {
  console.error(`docs screenshots failed: ${firstLine(error)}`);
  process.exitCode = 1;
}
