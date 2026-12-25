// Accurate Online captures for `pnpm docs:screenshots`.
//
// Account safety: the capture logs into the Accurate *test* account and only ever
// opens (or, when missing, creates) the docs Data Usaha named DOCS_DATA_USAHA. It
// never opens any other Data Usaha of the account, saves only in the one-time
// seed step (accurate-seed.ts) and only to the docs Data Usaha, never while
// capturing, and cuts Accurate's top bar (account name) off every image.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import type { Browser, BrowserContext, Page } from 'playwright';
import { screenshotFileName, type AccurateScreenshot } from '../../docs/src/screenshots.ts';
import { seedDocsDataUsaha } from './accurate-seed.ts';

/** Fixed name of the Data Usaha that holds the docs mock data. */
export const DOCS_DATA_USAHA = 'Docs Mock Data';
/** Every docs Data Usaha name, including an override, starts with this. */
const DOCS_NAME_PREFIX = 'Docs Mock';

export interface AccurateSettings {
  email: string;
  password: string;
  /** Exact name (Accurate "Nama Alias") of the only Data Usaha the capture may open. */
  dataUsaha: string;
}

/**
 * Reads the Accurate login: the process environment (CI secrets) first, then the
 * local `.env` text. Only ACCURATE_* keys are read from `.env`.
 */
export function readAccurateSettings(
  processEnv: Record<string, string | undefined>,
  dotenvText: string,
): AccurateSettings | { skip: string } {
  const dotenv = parseEnv(dotenvText);
  const read = (key: string) => (processEnv[key] || dotenv[key] || '').trim();
  const email = read('ACCURATE_EMAIL');
  const password = read('ACCURATE_PASSWORD');
  if (!email || !password) return { skip: 'ACCURATE_EMAIL and ACCURATE_PASSWORD are not set' };
  const dataUsaha = read('ACCURATE_DOCS_DATA_USAHA') || DOCS_DATA_USAHA;
  if (!dataUsaha.startsWith(DOCS_NAME_PREFIX)) {
    return {
      skip: `ACCURATE_DOCS_DATA_USAHA "${dataUsaha}" is not a docs Data Usaha: its name must start with "${DOCS_NAME_PREFIX}"`,
    };
  }
  return { email, password, dataUsaha };
}

export interface LoginState {
  url: string;
  /** Text of the login page's visible dialogs and messages. */
  visibleText: string;
  /** A reCAPTCHA challenge (image puzzle) is showing. */
  captchaChallenge: boolean;
  /** Accurate's pre-login answer asked for an OTP, 2FA app or email code. */
  oneTimeCodeRequested: boolean;
}

export type LoginOutcome =
  | { ok: true }
  | { ok: false; reason: string; blocked?: 'captcha' | 'one-time code' | 'locked account' | 'rejected login' };

/** Tells a finished login from one Accurate stopped. Never bypass a block: skip instead. */
export function classifyLogin(state: LoginState): LoginOutcome {
  const url = new URL(state.url);
  if (url.hostname === 'account.accurate.id' && url.pathname.startsWith('/manage')) return { ok: true };
  if (state.captchaChallenge) return { ok: false, blocked: 'captcha', reason: 'Accurate login asked for a captcha' };
  const text = state.visibleText.trim();
  if (state.oneTimeCodeRequested || /\b(otp|2fa)\b|kode verifikasi|one[- ]time|authenticator/i.test(text)) {
    return { ok: false, blocked: 'one-time code', reason: 'Accurate login asked for a one-time code' };
  }
  if (/terkunci|diblokir|locked|blocked/i.test(text)) {
    return { ok: false, blocked: 'locked account', reason: 'Accurate reports the account as locked' };
  }
  if (/salah|tidak (valid|sesuai|terdaftar)|incorrect|invalid/i.test(text)) {
    return { ok: false, blocked: 'rejected login', reason: `Accurate rejected the login (${text.split('\n')[0]})` };
  }
  return { ok: false, reason: `Accurate login did not finish (still on ${url.pathname})` };
}

/** Requests that would change Accurate data; the capture aborts them. */
export function isWriteRequest(method: string, url: string): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  const action = new URL(url).pathname.split('/').pop() ?? '';
  return /save|delete|process|import|upload|memorize|approve|void|close|duplicate/i.test(action);
}

/** The Data Usaha session ids (`_dsi`) a request names, in its URL, form body or multipart body. */
function dataUsahaIds(url: string, body: string): string[] {
  const ids = new URL(url).searchParams.getAll('_dsi');
  if (body.includes('Content-Disposition')) {
    for (const match of body.matchAll(/name="_dsi"\r?\n\r?\n([^\r\n]*)/g)) ids.push(match[1]);
  } else {
    ids.push(...new URLSearchParams(body).getAll('_dsi'));
  }
  return ids;
}

export interface WriteGuardState {
  /** On only inside the one-time seed step. */
  seeding: boolean;
  /** Session id (`_dsi`) of the docs Data Usaha, once opened and checked. */
  dsi: string;
}

/**
 * Lets screens load and aborts every write, except the seed's writes to the
 * docs Data Usaha: while seeding, a write must name the docs Data Usaha's
 * session id and no other.
 */
export function allowRequest(method: string, url: string, body: string, guard: WriteGuardState): boolean {
  if (!isWriteRequest(method, url)) return true;
  if (!guard.seeding || !guard.dsi) return false;
  const ids = dataUsahaIds(url, body);
  return ids.length > 0 && ids.every((id) => id === guard.dsi);
}

/** Removes the account email and password from text that may be printed. */
export function redact(text: string, secrets: readonly string[]): string {
  return secrets.filter(Boolean).reduce((out, secret) => out.split(secret).join('<redacted>'), text);
}

export interface CaptureResult {
  file: string;
  skipped?: string;
}

interface Options {
  entries: readonly AccurateScreenshot[];
  outputDir: string;
  repoRoot: string;
}

const ACCOUNT_URL = 'https://account.accurate.id/';
const VIEWPORT = { width: 1280, height: 800 };
const LOGIN_TIMEOUT_MS = 60_000;
// Accurate's assistant launcher floats over every screen.
const HIDE_OVERLAYS = '.chat-ailita-launcher, .chat-ailita-profile { display: none !important; }';
// Settings for a new, empty docs Data Usaha (Buat Data Usaha dialog).
const NEW_DATA_USAHA = { levelDistribution: '51' /* DISTRIBUTOR */, industryTypeId: '5016' /* Others */, totalEmployeesId: '50' /* < 5 */ };

type Session = { results: CaptureResult[] } | { retryHeaded: string };

/**
 * Captures every Accurate entry, or skips them all with one reason (no login,
 * login blocked, Accurate down, docs Data Usaha not found). Never throws.
 */
export async function captureAccurateScreenshots({ entries, outputDir, repoRoot }: Options): Promise<CaptureResult[]> {
  if (entries.length === 0) return [];
  const files = entries.map((entry) => screenshotFileName(entry, 'id'));
  const skipAll = (reason: string) => files.map((file) => ({ file, skipped: reason }));

  const dotenvPath = join(repoRoot, '.env');
  const settings = readAccurateSettings(process.env, existsSync(dotenvPath) ? readFileSync(dotenvPath, 'utf8') : '');
  if ('skip' in settings) return skipAll(settings.skip);
  const secrets = [settings.email, settings.password];

  // Headless first; a visible browser (virtual display in CI) only if Accurate rejects headless.
  const canShowBrowser = Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  let headlessProblem = '';
  for (const headless of canShowBrowser ? [true, false] : [true]) {
    let browser: Browser;
    try {
      const { chromium } = await import('playwright');
      browser = await chromium.launch({ headless });
    } catch (error) {
      return skipAll(`Chromium is not available for Accurate (${firstLine(error)})`);
    }
    try {
      const session = await runSession(browser, settings, entries, outputDir);
      if ('results' in session) return session.results.map((r) => (r.skipped ? { ...r, skipped: redact(r.skipped, secrets) } : r));
      if (!headless) return skipAll(redact(`${session.retryHeaded} (also in a visible browser)`, secrets));
      headlessProblem = session.retryHeaded;
      console.warn(`warning: ${redact(headlessProblem, secrets)} in headless Chromium; retrying Accurate in a visible browser`);
    } catch (error) {
      return skipAll(redact(`Accurate capture failed (${firstLine(error)})`, secrets));
    } finally {
      await browser.close();
    }
  }
  return skipAll(redact(`${headlessProblem}; no display for a visible browser`, secrets));
}

async function runSession(
  browser: Browser,
  settings: AccurateSettings,
  entries: readonly AccurateScreenshot[],
  outputDir: string,
): Promise<Session> {
  const skipAll = (reason: string): Session => ({
    results: entries.map((entry) => ({ file: screenshotFileName(entry, 'id'), skipped: reason })),
  });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    colorScheme: 'light',
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
  });
  try {
    const account = await context.newPage();
    const login = await logIn(account, settings);
    if (!login.ok) {
      // A captcha or a login that never finishes may be a headless block.
      if (login.blocked === 'captcha' || !login.blocked) return { retryHeaded: login.reason };
      return skipAll(login.reason);
    }

    const found = await ensureDocsDataUsaha(account, settings.dataUsaha);
    if (found !== 'ok') return skipAll(found);

    const app = await openDocsDataUsaha(context, account, settings.dataUsaha);
    if (typeof app === 'string') return skipAll(app);

    // From here on, nothing may change Accurate data: abort every write request,
    // except the seed's own writes to this, the docs, Data Usaha.
    const guard: WriteGuardState = { seeding: false, dsi: new URL(app.url()).searchParams.get('_dsi') ?? '' };
    await context.route('**/*', (route) => {
      const request = route.request();
      let body = '';
      try {
        body = request.postData() ?? '';
      } catch {
        // A body Playwright cannot read as text names no Data Usaha: a write is then aborted.
      }
      return allowRequest(request.method(), request.url(), body, guard) ? route.continue() : route.abort('blockedbyclient');
    });

    try {
      const seeded = await seedDocsDataUsaha(app, guard);
      if (seeded.length) {
        console.log(`Accurate: seeded the docs Data Usaha (${seeded.length} steps)`);
        // Start the captures from a clean screen, not the seed's last form.
        await app.goto(app.url().split('#')[0], { waitUntil: 'load' });
        await app.locator('.user-id-name .first-name').first().filter({ hasText: /\S/ }).waitFor({ timeout: 90_000 });
      } else {
        console.log('Accurate: the docs Data Usaha is already seeded; nothing added');
      }
    } catch (error) {
      return skipAll(`seeding the docs Data Usaha failed (${firstLine(error)})`);
    } finally {
      guard.seeding = false;
    }
    await app.addStyleTag({ content: HIDE_OVERLAYS });

    const results: CaptureResult[] = [];
    for (const entry of entries) {
      const file = screenshotFileName(entry, 'id');
      try {
        await captureEntry(app, entry, join(outputDir, file), settings.email);
        results.push({ file });
      } catch (error) {
        results.push({ file, skipped: `capture failed (${firstLine(error)})` });
      }
    }
    return { results };
  } finally {
    await context.close();
  }
}

async function logIn(page: Page, settings: AccurateSettings): Promise<LoginOutcome> {
  let response;
  try {
    response = await page.goto(ACCOUNT_URL, { waitUntil: 'load' });
  } catch (error) {
    return { ok: false, reason: `Accurate is unavailable (${firstLine(error)})` };
  }
  if (!response || response.status() >= 500) {
    return { ok: false, reason: `Accurate is unavailable (HTTP ${response?.status() ?? 'no response'})` };
  }
  // The page holds a second, hidden account field (Reset Password).
  await page.locator('input[data-bind="value: login.account"]').fill(settings.email);
  await page.locator('input#password[name="password"]').fill(settings.password);
  // Accurate answers the login form with pre-login.do; it says when a code is needed.
  let oneTimeCodeRequested = false;
  page.on('response', (response) => {
    if (!response.url().includes('/pre-login.do')) return;
    response
      .json()
      .then((body: { d?: Record<string, unknown> }) => {
        const d = body.d ?? {};
        if (d.requireTotp || d.useTotp || d.isEmail2FA || d.registerOtp) oneTimeCodeRequested = true;
      })
      .catch(() => {});
  });
  await page.locator('#btn-login').click();

  const deadline = Date.now() + LOGIN_TIMEOUT_MS;
  let outcome: LoginOutcome;
  do {
    await page.waitForTimeout(1000);
    outcome = classifyLogin({ ...(await readLoginState(page)), oneTimeCodeRequested });
    if (outcome.ok || outcome.blocked) return outcome;
  } while (Date.now() < deadline);
  return outcome;
}

async function readLoginState(page: Page): Promise<Omit<LoginState, 'oneTimeCodeRequested'>> {
  const url = page.url();
  const visibleText = await page
    .evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.message-error, .modal.show, .alert, .invalid-feedback, .toast, .swal2-popup, [role=alert]')]
        .filter((element) => element.checkVisibility())
        .map((element) => element.innerText)
        .join('\n'),
    )
    .catch(() => '');
  const captchaChallenge = await page
    .locator('iframe[src*="recaptcha/api2/bframe"]')
    .evaluateAll((frames) => frames.some((frame) => (frame as HTMLElement).checkVisibility() && frame.getBoundingClientRect().height > 100))
    .catch(() => false);
  return { url, visibleText, captchaChallenge };
}

async function dataUsahaNames(page: Page): Promise<string[]> {
  await page.locator('.btn-create-db').waitFor();
  // The list is filled by a request after the page shows.
  await page.waitForTimeout(3000);
  return (await page.locator('.db-list h3.title').allTextContents()).map((name) => name.trim());
}

/**
 * Makes sure exactly one Data Usaha named `name` exists, creating it (empty) when
 * Accurate has not got one yet or has deleted it. Returns a skip reason otherwise.
 */
async function ensureDocsDataUsaha(page: Page, name: string): Promise<'ok' | string> {
  let count = (await dataUsahaNames(page)).filter((candidate) => candidate === name).length;
  if (count === 0) {
    console.log(`Accurate: creating the docs Data Usaha "${name}"`);
    await page.locator('.btn-create-db').click();
    const dialog = page.locator('#databaseDialog');
    await dialog.getByText('Accurate Online', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Selanjutnya' }).click();
    await dialog.locator('#companyName').fill(name);
    await dialog.locator('#alias').fill(name);
    for (const [field, value] of Object.entries(NEW_DATA_USAHA)) await dialog.locator(`#${field}`).selectOption(value);
    await dialog.getByRole('button', { name: 'Buat Data Usaha' }).click();
    await page.getByText(`Data Usaha "${name}" berhasil disimpan`).waitFor({ timeout: 60_000 });
    await page.reload({ waitUntil: 'load' });
    count = (await dataUsahaNames(page)).filter((candidate) => candidate === name).length;
  }
  if (count === 0) return `the docs Data Usaha "${name}" could not be created`;
  if (count > 1) return `the account has ${count} Data Usaha named "${name}"; refusing to guess which is the docs one`;
  return 'ok';
}

/** Opens only the Data Usaha whose name is exactly `name`, and checks Accurate opened that one. */
async function openDocsDataUsaha(context: BrowserContext, page: Page, name: string): Promise<Page | string> {
  const cards = page
    .locator('.db-list .card-db')
    .filter({ has: page.locator('h3.title', { hasText: new RegExp(`^\\s*${escapeRegExp(name)}\\s*$`) }) });
  if ((await cards.count()) !== 1) return `refusing to open a Data Usaha: "${name}" is not listed exactly once`;
  const opened = context.waitForEvent('page', { timeout: 60_000 });
  await cards.locator('[data-bind*="selectOpenedDatabase"]').click();
  const app = await opened;
  const alias = app.locator('.user-id-name .first-name').first();
  await alias.filter({ hasText: /\S/ }).waitFor({ timeout: 90_000 });
  const openedName = ((await alias.textContent()) ?? '').trim();
  if (openedName !== name) {
    await app.close();
    return `Accurate opened a Data Usaha other than "${name}"; closed it without capturing`;
  }
  return app;
}

async function captureEntry(app: Page, entry: AccurateScreenshot, path: string, email: string) {
  const module = entry.screen.module;
  await app.evaluate((hash) => {
    location.hash = hash;
  }, `#${module}`);
  const container = app.locator(`#module-${module}`);
  await container.waitFor({ state: 'visible' });
  // Module screens load their fields and lists after the frame shows.
  await app.waitForTimeout(3000);
  await app.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await app.mouse.move(VIEWPORT.width - 1, VIEWPORT.height - 1);

  const target = entry.crop === 'full-screen' ? app.locator('body') : app.locator(entry.crop.selector);
  if ((await target.innerText()).includes(email)) throw new Error('the cropped area shows the account email');
  const box = await target.boundingBox();
  const topBar = await app.locator('nav.navigation-bar').boundingBox();
  if (!box || !topBar) throw new Error('the screen or Accurate top bar was not found');
  // Cut Accurate's top bar (Data Usaha and account name) off every image.
  const top = Math.max(box.y, topBar.y + topBar.height);
  const bottom = Math.min(box.y + box.height, VIEWPORT.height);
  if (bottom - top < 50) throw new Error('nothing to capture below the Accurate top bar');
  await app.screenshot({
    path,
    clip: { x: Math.max(0, box.x), y: top, width: Math.min(box.width, VIEWPORT.width - box.x), height: bottom - top },
  });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function firstLine(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).split('\n')[0].trim();
}
