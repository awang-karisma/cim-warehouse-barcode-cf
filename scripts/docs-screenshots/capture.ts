// `pnpm docs:screenshots`: captures every capture-list entry into the gitignored
// screenshot folder and prints a captured/skipped report. A skipped screenshot is
// a warning, never a failure: the docs then render without that image.
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from 'playwright';
import {
  DOCS_LANGUAGES,
  SCREENSHOT_DIR,
  SCREENSHOTS,
  screenshotFileName,
  type AppScreenshot,
  type DocsLanguage,
} from '../../docs/src/screenshots.ts';
import { startLocalApp, type LocalApp } from './local-app.ts';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUTPUT_DIR = join(REPO_ROOT, SCREENSHOT_DIR);
const VIEWPORT = { width: 1280, height: 800 };
const LANGUAGE_MENU_ITEMS: Record<DocsLanguage, string> = { en: 'English', id: 'Bahasa Indonesia' };
// Development-only overlays that are not part of the app's UI.
const HIDE_DEV_OVERLAYS = '[data-solid-dev-toolbar] { display: none !important; }';

interface Result {
  file: string;
  skipped?: string;
}

async function main(): Promise<Result[]> {
  // Captures are build output: start clean so a skipped entry has no stale image.
  rmSync(OUTPUT_DIR, { recursive: true, force: true });
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const shots = SCREENSHOTS.flatMap((entry) =>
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
    const results: Result[] = [];
    for (const { entry, lang, file } of shots) {
      try {
        await captureApp(browser, app.url, entry, lang, join(OUTPUT_DIR, file));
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

async function captureApp(browser: Browser, baseUrl: string, entry: AppScreenshot, lang: DocsLanguage, path: string) {
  const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'light', locale: lang === 'id' ? 'id-ID' : 'en-US' });
  try {
    const page = await context.newPage();
    await page.goto(new URL(entry.screen.path, baseUrl).href, { waitUntil: 'networkidle' });
    await useLanguage(page, lang);
    await page.addStyleTag({ content: HIDE_DEV_OVERLAYS });
    await page.evaluate(() => document.fonts.ready);
    if (entry.crop === 'full-screen') {
      await page.screenshot({ path });
    } else {
      await page.locator(entry.crop.selector).screenshot({ path });
    }
  } finally {
    await context.close();
  }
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

function report(results: Result[]) {
  const skipped = results.filter((result) => result.skipped);
  for (const result of results) {
    if (result.skipped) console.warn(`warning: skipped screenshot ${result.file}: ${result.skipped}`);
    else console.log(`captured screenshot ${result.file}`);
  }
  console.log(`docs screenshots: ${results.length - skipped.length} captured, ${skipped.length} skipped`);
}

try {
  report(await main());
} catch (error) {
  console.warn(`warning: docs screenshots skipped: ${firstLine(error)}`);
}
