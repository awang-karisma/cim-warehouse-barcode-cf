// `pnpm docs:screenshots`: captures every capture-list entry into the gitignored
// screenshot folder and prints a captured/skipped report. A skipped screenshot is
// a warning, never a failure: the docs then render without that image.
import { appendFileSync, mkdirSync, rmSync } from 'node:fs';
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
import { loadFixture } from './mock-data/fixture.ts';
import { printQueueWorkbook, seedApp, xlsxFile, type StorageState } from './seed-app.ts';
import { uiTextPattern } from './ui-text.ts';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUTPUT_DIR = join(REPO_ROOT, SCREENSHOT_DIR);
const VIEWPORT = { width: 1280, height: 800 };
const LANGUAGE_MENU_ITEMS: Record<DocsLanguage, string> = { en: 'English', id: 'Bahasa Indonesia' };
// Development-only overlays that are not part of the app's UI, and toasts:
// transient feedback from the capture steps (taking over a lock, …).
const HIDE_OVERLAYS = [
  '[data-solid-dev-toolbar] { display: none !important; }',
  '[role="region"][aria-label^="Notifications"] { display: none !important; }',
].join('\n');
const FIXTURE = loadFixture();
const MOCK_UPLOADS: Record<MockUpload, () => Promise<Parameters<Page['setInputFiles']>[1]>> = {
  'print-queue.xlsx': async () => (await printQueueWorkbook(FIXTURE)).file,
  'kuantitas-barang-per-gudang.xlsx': async () => xlsxFile('kuantitas-barang-per-gudang.xlsx', await snapshotReport(FIXTURE)),
  'stok-nomor-seri-gudang-pusat.xlsx': async () => xlsxFile('stok-nomor-seri-gudang-pusat.xlsx', await trackingReferenceReport(FIXTURE, 'GUDANG PUSAT')),
};

interface Result {
  file: string;
  skipped?: string;
}

async function main(): Promise<Result[]> {
  // Captures are build output: start clean so a skipped entry has no stale image.
  rmSync(OUTPUT_DIR, { recursive: true, force: true });
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const results = await captureAppScreenshots();
  // Accurate entries: logs into the Accurate test account, docs Data Usaha only.
  const accurate = SCREENSHOTS.filter((entry): entry is AccurateScreenshot => entry.source === 'accurate');
  results.push(...(await captureAccurateScreenshots({ entries: accurate, outputDir: OUTPUT_DIR, repoRoot: REPO_ROOT })));
  return results;
}

async function captureAppScreenshots(): Promise<Result[]> {
  const apps = SCREENSHOTS.filter((entry): entry is AppScreenshot => entry.source === 'app');
  const shots = apps.flatMap((entry) =>
    DOCS_LANGUAGES.map((lang) => ({ entry, lang, file: screenshotFileName(entry, lang) })),
  );
  const skipAll = (reason: string) => shots.map(({ file }) => ({ file, skipped: reason }));

  let browser: Browser;
  try {
    const { chromium } = await import('playwright');
    browser = await chromium.launch();
  } catch (error) {
    return skipAll(`headless Chromium is not available (${firstLine(error)}); run \`pnpm exec playwright install chromium\``);
  }

  let app: LocalApp | undefined;
  try {
    app = await startLocalApp(REPO_ROOT);
    let storageState: StorageState;
    try {
      storageState = await seedApp(browser, app.url);
    } catch (error) {
      return skipAll(`the mock data could not be loaded (${firstLine(error)})`);
    }
    const results: Result[] = [];
    for (const { entry, lang, file } of shots) {
      try {
        await captureApp(browser, app.url, storageState, entry, lang, join(OUTPUT_DIR, file));
        results.push({ file });
      } catch (error) {
        results.push({ file, skipped: `capture failed (${firstLine(error)})` });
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

async function captureApp(browser: Browser, baseUrl: string, storageState: StorageState, entry: AppScreenshot, lang: DocsLanguage, path: string) {
  const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'light', locale: lang === 'id' ? 'id-ID' : 'en-US', storageState });
  try {
    const page = await context.newPage();
    await page.goto(new URL(entry.screen.path, baseUrl).href, { waitUntil: 'networkidle' });
    await useLanguage(page, lang);
    await page.addStyleTag({ content: HIDE_OVERLAYS });
    if (entry.screen.session) await openSession(page, entry.screen.session, lang);
    for (const step of entry.screen.steps ?? []) await runStep(page, step, lang);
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
async function openSession(page: Page, state: MockSessionState, lang: DocsLanguage) {
  const session = FIXTURE.app.sessions.find((candidate) => candidate.state === state);
  if (!session) throw new Error(`the mock dataset has no ${state} session`);
  await page.getByRole('row')
    .filter({ has: page.getByText(session.warehouse, { exact: true }) })
    .getByRole('button', { name: uiTextPattern('localCount.openSession', lang) })
    .click();
  await page.waitForLoadState('networkidle');
}

async function runStep(page: Page, step: ScreenStep, lang: DocsLanguage) {
  if ('click' in step) await locate(page, step.click, lang).click();
  else if ('fill' in step) await locate(page, step.fill, lang).fill(step.text);
  else if ('select' in step) await locate(page, step.select, lang).selectOption(step.value);
  else if ('upload' in step) await locate(page, step.upload, lang).setInputFiles(await MOCK_UPLOADS[step.file]());
  else await locate(page, step.waitFor, lang).first().waitFor();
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

function firstLine(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).split('\n')[0].trim();
}

// In GitHub Actions a warning becomes a workflow annotation, and the report also
// goes to the job summary (Actions shows only the first 10 annotations per step).
const inGitHubActions = process.env.GITHUB_ACTIONS === 'true';

function warn(message: string) {
  if (!inGitHubActions) return console.warn(`warning: ${message}`);
  const escaped = message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  console.warn(`::warning title=Docs screenshots::${escaped}`);
}

function report(results: Result[]) {
  const skipped = results.filter((result) => result.skipped);
  const summary = `docs screenshots: ${results.length - skipped.length} captured, ${skipped.length} skipped`;
  for (const result of results) {
    if (result.skipped) warn(`skipped screenshot ${result.file}: ${result.skipped}`);
    else console.log(`captured screenshot ${result.file}`);
  }
  console.log(summary);
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (inGitHubActions && summaryFile) {
    const lines = skipped.map((result) => `- \`${result.file}\`: ${result.skipped}`);
    appendFileSync(summaryFile, [`### ${summary}`, '', ...lines, ''].join('\n'));
  }
}

try {
  report(await main());
} catch (error) {
  warn(`docs screenshots skipped: ${firstLine(error)}`);
}
