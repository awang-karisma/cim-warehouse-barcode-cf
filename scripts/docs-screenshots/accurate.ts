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
import { screenshotFileName, type AccurateScreenshot, type AccurateStep, type AccurateUpload } from '../../docs/src/screenshots.ts';
import { openModule, seedDocsDataUsaha } from './accurate-seed.ts';
import { stockOpnameResultWorkbook } from './mock-data/accurate-imports.ts';
import { loadFixture } from './mock-data/fixture.ts';
import { escapeRegExp, firstLine, VIEWPORT, xlsxFile, type XlsxFile } from './shared.ts';

/** Fixed name of the Data Usaha that holds the docs mock data. */
export const DOCS_DATA_USAHA = 'Docs Mock Data';
/** Every docs Data Usaha name, including an override, starts with this. */
const DOCS_NAME_PREFIX = 'Docs Mock';
/** Explicit opt-in for the Accurate capture (`DOCS_ACCURATE=1`), read from the process environment only. */
export const ACCURATE_SWITCH = 'DOCS_ACCURATE';

export interface AccurateSettings {
  email: string;
  password: string;
  /** Exact name (Accurate "Nama Alias") of the only Data Usaha the capture may open. */
  dataUsaha: string;
}

/**
 * Reads the Accurate login: the process environment (CI secrets) first, then the
 * local `.env` text. Only ACCURATE_* keys are read from `.env`. The capture runs
 * only when the login is there *and* the run opts in with `DOCS_ACCURATE=1` in
 * the process environment (the refresh-screenshots workflow sets it), so a run
 * with `.env` never logs into Accurate by accident.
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
  if (processEnv[ACCURATE_SWITCH]?.trim() !== '1') {
    return { skip: `Accurate capture is not enabled: set ${ACCURATE_SWITCH}=1 to capture with the Accurate test account` };
  }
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

/**
 * Accurate's read endpoints: the non-GET requests the captured screens load
 * their modules, lists, lookups, dashboard and reports with (observed in a
 * capture run of every Accurate entry). Paths on an Accurate host
 * (`*.accurate.id`); everything not listed here counts as a write, including
 * update-global-search.do (recently used menus), which the screens do without.
 */
const READ_ENDPOINTS: readonly RegExp[] = [
  // Start page: session, dashboard and its widgets, news, chat badge.
  /^\/accurate\/(init|dashboard|latest-chat|dynamic-filter)\.do$/,
  /^\/accurate\/widget\/[a-z-]+-widget\.do$/,
  /^\/accurate\/company\/(news-page|data-setup)\.do$/,
  // The browser's time zone for this login session (no Data Usaha record):
  // Accurate opens no module without it.
  /^\/accurate\/company\/set-time-zone-offset\.do$/,
  // Lists and lookups (search-item, …), module definitions (init-…) and an opened record (detail-…).
  /^\/accurate\/[a-z]+\/(search|init|detail)-[a-z-]+\.do$/,
  // Opening the Stock Opname and Hak Akses modules (saving is save-…/bg-save-…).
  /^\/accurate\/inventory\/stock-opname-(order|result)\.do$/,
  /^\/accurate\/company\/access-privilege\.do$/,
  // Opening a saved Perintah Stok Opname: Accurate builds its Rincian/selisih
  // list from the order (body: orderId only). The order screens need it.
  /^\/accurate\/inventory\/create-detail-item-list-opname-order\.do$/,
  // Reports: parameters, output, the Modifikasi dialog (opened, never saved) and background execution.
  /^\/accurate\/report\/(report|report-input|report-modify|bg-execute-report)\.do$/,
  /^\/accurate\/company\/bg-proc-response\.do$/,
  // Impor dari Excel into an unsaved form: Accurate reads the workbook and returns the rows.
  /^\/accurate\/inventory\/(item-list|item-properties)-from-excel\.do$/,
];

/**
 * Requests that could change data; the capture aborts them. An allow-list:
 * every non-GET request is a write unless it is a READ_ENDPOINTS path on an
 * Accurate host, so an unknown Accurate action is blocked, not let through.
 */
export function isWriteRequest(method: string, url: string): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  if (method !== 'POST') return true;
  const { hostname, pathname } = new URL(url);
  if (hostname !== 'accurate.id' && !hostname.endsWith('.accurate.id')) return true;
  return !READ_ENDPOINTS.some((endpoint) => endpoint.test(pathname));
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

/** Text a capture paints over wherever it shows: `word` terms match whole words only. */
export interface PrivateTerm {
  text: string;
  word: boolean;
}

/**
 * What identifies the account holder on Accurate's screens (Dikerjakan oleh,
 * Riwayat Hasil Stok Opname, user lookups): the full name, each part of it,
 * the email and its local part.
 */
export function privateTerms(name: string, email: string): PrivateTerm[] {
  const fullName = name.trim();
  const terms: PrivateTerm[] = [];
  const add = (text: string, word: boolean) => {
    if (text.length >= 3 && !terms.some((term) => term.text.toLowerCase() === text.toLowerCase())) terms.push({ text, word });
  };
  add(fullName, false);
  for (const part of fullName.split(/\s+/)) add(part, true);
  add(email.trim(), false);
  add(email.trim().split('@')[0], false);
  return terms;
}

/**
 * Daftar Laporan's "Memorize" category: it only lists the memorized reports, so
 * it is the one target naming Memorize that a step may click. Exactly this
 * selector, nothing scoped below it (`>> button`, …).
 */
export const MEMORIZED_REPORTS_CATEGORY = '#module-accurate__report__report >> text="Memorize" >> visible=true';

/**
 * A capture step that would click a save, delete, process or memorize control.
 * Memorize actions are the report toolbar's Memorize button and its dialog
 * (Nama, "used by all users", Lanjut): any target naming memorize/memorise or
 * that dialog is unsafe, except MEMORIZED_REPORTS_CATEGORY.
 */
export function unsafeStep(step: AccurateStep): boolean {
  const target = 'click' in step ? step.click : 'upload' in step ? step.upload : '';
  const memorizeAction = target !== MEMORIZED_REPORTS_CATEGORY && /memori[sz]e|usedAllUser/i.test(target);
  return (
    memorizeAction ||
    /btn(Save|Process|Delete|Done)/i.test(target) ||
    /data-bind\*?=["'][^"']*(save|delete|process|approve)/i.test(target) ||
    /(has-text\(|text=)["'](Simpan|Hapus|Ya|Proses|Proses Opname)["']/.test(target)
  );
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

    // From here on, nothing may change Accurate data: abort every write request
    // (any non-GET request that is not a known read, isWriteRequest), except the
    // seed's own writes to this, the docs, Data Usaha. Before this point the
    // only write is createDocsDataUsaha.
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
    // Each entry starts from a fresh page of the docs Data Usaha. Accurate keeps
    // unsaved forms as drafts in localStorage and reopens them on the next load:
    // drop them, so no entry shows another entry's unsaved form.
    await context.addInitScript(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith('draft-module-')) localStorage.removeItem(key);
    });
    const appUrl = app.url().split('#')[0];
    const holder = ((await app.locator('.user-id-name .last-name').first().textContent()) ?? '').trim();
    const terms = privateTerms(holder, settings.email);
    await app.close();

    const results: CaptureResult[] = [];
    for (const entry of entries) {
      const file = screenshotFileName(entry, 'id');
      try {
        await captureEntry(context, appUrl, settings.dataUsaha, entry, join(outputDir, file), terms);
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
    await createDocsDataUsaha(page, name);
    count = (await dataUsahaNames(page)).filter((candidate) => candidate === name).length;
  }
  if (count === 0) return `the docs Data Usaha "${name}" could not be created`;
  if (count > 1) return `the account has ${count} Data Usaha named "${name}"; refusing to guess which is the docs one`;
  return 'ok';
}

/**
 * The only write before the request guard is on: creating the empty docs Data
 * Usaha on the account's Data Usaha list (account.accurate.id), with the docs
 * name only, called only when no Data Usaha has that name. The guard cannot cover
 * it, because it starts once that Data Usaha is opened (it needs its `_dsi`).
 * Everything else before the guard is the login and opening the list.
 */
async function createDocsDataUsaha(page: Page, name: string) {
  if (!name.startsWith(DOCS_NAME_PREFIX)) throw new Error(`refusing to create a Data Usaha named "${name}"`);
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

const MASK_ATTRIBUTE = 'data-docs-private';

async function captureEntry(context: BrowserContext, appUrl: string, dataUsaha: string, entry: AccurateScreenshot, path: string, terms: PrivateTerm[]) {
  const page = await context.newPage();
  try {
    await page.goto(appUrl, { waitUntil: 'load' });
    const alias = page.locator('.user-id-name .first-name').first();
    await alias.filter({ hasText: /\S/ }).waitFor({ timeout: 90_000 });
    // Same check as on opening: never capture any other Data Usaha.
    if (((await alias.textContent()) ?? '').trim() !== dataUsaha) throw new Error(`Accurate opened a Data Usaha other than "${dataUsaha}"`);
    await page.addStyleTag({ content: HIDE_OVERLAYS });
    // Accurate opens its own start tabs (Berita, …) a moment after loading.
    await page.waitForTimeout(4000);
    await openModule(page, entry.screen.module);
    for (const step of entry.screen.steps ?? []) {
      if (unsafeStep(step)) throw new Error(`refusing a step that would change Accurate data: ${JSON.stringify(step)}`);
      await runStep(page, step);
    }
    // Module screens load their fields and lists after the frame shows.
    await page.waitForTimeout(2500);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.mouse.move(VIEWPORT.width - 1, VIEWPORT.height - 1);

    const target = entry.crop === 'full-screen' ? page.locator('body') : page.locator(entry.crop.selector).first();
    const box = await target.boundingBox();
    const topBar = await page.locator('nav.navigation-bar').boundingBox();
    if (!box || !topBar) throw new Error('the screen or Accurate top bar was not found');
    // Cut Accurate's top bar (Data Usaha and account name) off every image.
    const top = Math.max(box.y, topBar.y + topBar.height);
    const bottom = Math.min(box.y + box.height, VIEWPORT.height);
    if (bottom - top < 50) throw new Error('nothing to capture below the Accurate top bar');
    // Paint over every element showing the account holder's name or email, in
    // the page and in its frames (report output).
    const masks = [];
    for (const frame of page.frames()) {
      if ((await frame.evaluate(markPrivateText, { terms, attribute: MASK_ATTRIBUTE }).catch(() => 0)) > 0) {
        masks.push(frame.locator(`[${MASK_ATTRIBUTE}]`));
      }
    }
    await page.screenshot({
      path,
      clip: { x: Math.max(0, box.x), y: top, width: Math.min(box.width, VIEWPORT.width - box.x), height: bottom - top },
      mask: masks,
      maskColor: '#c9ced6',
    });
  } finally {
    await page.close();
  }
}

/**
 * Runs in the page: marks the smallest elements whose text, and the fields
 * whose value, contain a private term. Returns how many it marked.
 */
function markPrivateText({ terms, attribute }: { terms: PrivateTerm[]; attribute: string }): number {
  const patterns = terms.map((term) => {
    // escapeRegExp (shared.ts), inlined: this function runs in the page.
    const text = term.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(term.word ? `(^|[^\\p{L}\\p{N}])${text}($|[^\\p{L}\\p{N}])` : text, 'iu');
  });
  const hasPrivate = (text: string | null | undefined) => Boolean(text) && patterns.some((pattern) => pattern.test(text as string));
  let marked = 0;
  for (const element of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
    if (element.tagName === 'SCRIPT' || element.tagName === 'STYLE') continue;
    const value = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element.value : '';
    const ownText = hasPrivate(element.textContent) && !Array.from(element.children).some((child) => hasPrivate(child.textContent));
    if (hasPrivate(value) || ownText) {
      element.setAttribute(attribute, '');
      marked += 1;
    }
  }
  return marked;
}

const UPLOADS: Record<AccurateUpload, () => Promise<XlsxFile>> = {
  'hasil-stok-opname.xlsx': async () => {
    const fixture = loadFixture();
    const counting = fixture.app.sessions.find((session) => session.state === 'counting');
    if (!counting) throw new Error('the mock dataset has no counting session');
    return xlsxFile('hasil-stok-opname.xlsx', await stockOpnameResultWorkbook(fixture, counting.counts));
  },
};

async function runStep(page: Page, step: AccurateStep) {
  if ('click' in step) {
    await page.locator(step.click).first().click();
  } else if ('pick' in step) {
    const input = page.locator(step.pick).first();
    await input.click();
    await input.fill('');
    await input.pressSequentially(step.text, { delay: 30 });
    const hit = page.locator('ul.lookup-search-result:visible li').filter({ hasText: step.text }).first();
    await hit.waitFor({ timeout: 15_000 });
    await hit.click();
  } else if ('fill' in step) {
    const input = page.locator(step.fill).first();
    await input.fill(step.text);
    if (step.press) await input.press(step.press);
  } else if ('upload' in step) {
    const chooser = page.waitForEvent('filechooser', { timeout: 15_000 });
    await page.locator(step.upload).first().click();
    await (await chooser).setFiles(await UPLOADS[step.file]());
  } else if ('waitFor' in step) {
    await page.locator(step.waitFor).first().waitFor({ state: 'visible', timeout: 60_000 });
  } else {
    await page.waitForTimeout(step.pause);
  }
  // Accurate answers most actions with a request and an animation.
  await page.waitForTimeout(1500);
}
