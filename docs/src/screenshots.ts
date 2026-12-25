// Capture list: every docs screenshot, captured by `pnpm docs:screenshots`.
// Pages refer to an entry only by its ID: <Screenshot id="..." />.
// Keep this file free of imports and non-erasable TypeScript: it is loaded by
// Astro, Vitest and the capture script (Node type stripping).

export type DocsLanguage = 'en' | 'id';

export const DOCS_LANGUAGES: readonly DocsLanguage[] = ['en', 'id'];

/** Selector of the element to crop to (see `Target`), or the whole 1280×800 viewport. */
export type Crop = { selector: string } | 'full-screen';

/** Opname Session states in the docs mock dataset (one session each). */
export type MockSessionState = 'counting' | 'submitted' | 'verified';

/** Mock file a screen can be given through a file input; built from the mock dataset at capture time. */
export type MockUpload =
  | 'print-queue.xlsx'
  /** Snapshot in Accurate's Kuantitas Barang per Gudang report format, every warehouse. */
  | 'kuantitas-barang-per-gudang.xlsx'
  /** Tracking Reference in Accurate's Stok Nomor Seri/Produksi per Gudang format, GUDANG PUSAT. */
  | 'stok-nomor-seri-gudang-pusat.xlsx';

/**
 * An element on the screen. Steps run in the capture language, so never name
 * an element by translated text:
 * - a Playwright selector string: an ID, a `data-*` attribute, a stable class,
 *   or mock data, which is the same in both languages (`tr:has-text("VGM772")`);
 * - `{ role, name }`: ARIA role and the app's UI text key from `src/i18n/en.ts`,
 *   e.g. `{ role: 'button', name: 'localCount.takeover' }`. `{{placeholders}}`
 *   in the text match anything; `within` narrows it to a selector;
 * - `{ label }`: the form field labelled by that UI text key.
 */
export type Target = string | { role: string; name: string; within?: string } | { label: string };

/** A user action on the screen before capture, in order. Never save, delete or confirm anything. */
export type ScreenStep =
  | { click: Target }
  | { fill: Target; text: string }
  | { select: Target; value: string }
  | { upload: Target; file: MockUpload }
  | { waitFor: Target };

export interface AppScreen {
  /** Path on the local app. */
  path: string;
  /** Opens this mock Opname Session from Select Session first (path must be `/opname`). */
  session?: MockSessionState;
  steps?: readonly ScreenStep[];
}

export interface AppScreenshot {
  id: string;
  source: 'app';
  /** Captured once per docs language, with the app in that language. */
  perLanguage: true;
  /** App screen to open, and the steps to take there. */
  screen: AppScreen;
  crop: Crop;
}

export interface AccurateScreenshot {
  id: string;
  source: 'accurate';
  /** Accurate is Indonesian only: captured once, shared by both docs languages. */
  perLanguage: false;
  /** Accurate Online module to open in the docs Data Usaha, as in its menu link `#<module>`. */
  screen: { module: string };
  /** Accurate's top bar (account name) is always cut off, whatever the crop. */
  crop: Crop;
}

export type Screenshot = AppScreenshot | AccurateScreenshot;

// Steps used by several Stock opname entries.
const TAKE_OVER: ScreenStep = { click: { role: 'button', name: 'localCount.takeover' } };
const TRACK_LFN485: ScreenStep = { click: { role: 'button', name: 'localCount.step3Title', within: 'tr:has-text("LFN485")' } };

export const SCREENSHOTS: readonly Screenshot[] = [
  {
    id: 'opname-session-list',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname' },
    crop: 'full-screen',
  },
  {
    id: 'accurate-stock-opname-order-form',
    source: 'accurate',
    perLanguage: false,
    screen: { module: 'accurate__inventory__stock-opname-order' },
    crop: { selector: '#module-accurate__inventory__stock-opname-order' },
  },

  // --- Barcode printing (labels/), Access, Install helper, Troubleshooting ---
  // Install helper and Troubleshooting have no app screens to show. Printing
  // through the local Helper or the browser's print window needs real hardware
  // or a native dialog and is not captured. The audit sheet print mode is due
  // for removal: do not add entries for it.
  {
    id: 'barcode-print-queue',
    source: 'app',
    perLanguage: true,
    screen: { path: '/barcode' },
    crop: 'full-screen',
  },
  {
    id: 'barcode-quick-scan',
    source: 'app',
    perLanguage: true,
    screen: {
      path: '/barcode',
      steps: [{ fill: '#barcode-quick-scan', text: 'Masker' }, { waitFor: '.bp-search-result-btn' }],
    },
    crop: { selector: '.bp-intake-pane' },
  },
  {
    id: 'barcode-import-excel',
    source: 'app',
    perLanguage: true,
    screen: {
      path: '/barcode',
      steps: [
        { click: '#barcode-import-excel' },
        { upload: '#excel-import-file', file: 'print-queue.xlsx' },
        { waitFor: '#barcode-import-panel table' },
      ],
    },
    crop: { selector: '#barcode-import-panel' },
  },
  {
    id: 'barcode-cloud-copy',
    source: 'app',
    perLanguage: true,
    screen: { path: '/barcode', steps: [{ click: '#barcode-cloud-copy' }] },
    crop: { selector: 'section[aria-labelledby="bp-queue-heading"]' },
  },
  {
    id: 'barcode-preset-library',
    source: 'app',
    perLanguage: true,
    screen: { path: '/barcode?tab=presets' },
    crop: 'full-screen',
  },
  {
    id: 'barcode-label-designer',
    source: 'app',
    perLanguage: true,
    screen: { path: '/barcode?tab=designer' },
    crop: 'full-screen',
  },
  {
    id: 'barcode-designer-sheet-proof',
    source: 'app',
    perLanguage: true,
    screen: { path: '/barcode?tab=designer', steps: [{ click: '.bp-proof-switch button >> nth=1' }] },
    crop: { selector: '.bp-proof' },
  },
  {
    id: 'barcode-print-setup',
    source: 'app',
    perLanguage: true,
    screen: { path: '/barcode?tab=designer', steps: [{ click: 'details.bp-editor-details:has(input[max="50"]) > summary' }] },
    crop: { selector: 'details.bp-editor-details[open]:has(input[max="50"])' },
  },
  {
    id: 'barcode-print-plan',
    source: 'app',
    perLanguage: true,
    screen: { path: '/barcode' },
    crop: { selector: '.bp-plan-pane' },
  },
  {
    id: 'barcode-print-batches',
    source: 'app',
    perLanguage: true,
    screen: { path: '/barcode?tab=preview' },
    crop: { selector: '.bp-preview-toolbar' },
  },
  {
    id: 'access-role-permissions',
    source: 'app',
    perLanguage: true,
    screen: { path: '/admin/roles', steps: [{ click: '[data-role-name="user"]' }] },
    crop: { selector: '#role-permission-editor' },
  },

  // ── Stock opname pages (docs/src/content/docs/stock/; opname-session-list is at the top) ──
  // sessions.mdx
  {
    id: 'opname-delete-unfinished',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'counting', steps: [{ click: { role: 'button', name: 'localCount.deleteSession' } }] },
    crop: { selector: '[role="alertdialog"]' },
  },
  {
    id: 'opname-import-accurate-report',
    source: 'app',
    perLanguage: true,
    screen: {
      path: '/opname',
      steps: [
        { click: { role: 'button', name: 'localCount.importTitle', within: '#opname-sessions' } },
        { fill: '#opname-import-snapshot-at', text: '2026-11-30T17:00' },
        { upload: '#excel-import-file', file: 'kuantitas-barang-per-gudang.xlsx' },
        { select: { label: 'nativeImport.warehouse' }, value: 'GUDANG PUSAT' },
        { upload: { label: 'nativeImport.reference' }, file: 'stok-nomor-seri-gudang-pusat.xlsx' },
      ],
    },
    crop: { selector: '#opname-import-panel' },
  },
  // counting.mdx
  {
    id: 'opname-counting-lock-notice',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'counting' },
    crop: { selector: '#opname-lock-notice' },
  },
  {
    id: 'opname-scan-bar',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'counting', steps: [TAKE_OVER] },
    crop: { selector: '#opname-scan-bar' },
  },
  {
    id: 'opname-scan-history',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'counting', steps: [TAKE_OVER, { click: { role: 'button', name: 'localCount.history' } }] },
    crop: { selector: '#opname-scan-history' },
  },
  {
    id: 'opname-adjust-count',
    source: 'app',
    perLanguage: true,
    screen: {
      path: '/opname',
      session: 'counting',
      steps: [
        TAKE_OVER,
        { fill: '#opname-count-card input[type="search"]', text: 'VGM772' },
        { click: { role: 'button', name: 'localCount.editCount', within: 'tr:has-text("VGM772")' } },
      ],
    },
    crop: { selector: '#opname-count-card' },
  },
  {
    id: 'opname-uncounted-filter',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'counting', steps: [TAKE_OVER, { click: { role: 'button', name: 'localCount.lineFilterUncounted' } }] },
    crop: { selector: '#opname-count-card' },
  },
  // results.mdx
  {
    id: 'opname-tracking-identifiers',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'counting', steps: [TAKE_OVER, TRACK_LFN485] },
    crop: { selector: '#opname-tracking-panel' },
  },
  {
    id: 'opname-pending-dispatches',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'counting', steps: [TAKE_OVER, TRACK_LFN485] },
    crop: { selector: '#opname-dispatch-panel' },
  },
  {
    id: 'opname-needs-review',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'submitted' },
    crop: { selector: '#opname-allocation-card' },
  },
  {
    id: 'opname-review-actions',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'submitted' },
    crop: { selector: '#opname-lifecycle-actions' },
  },
  {
    id: 'opname-export-actions',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'verified' },
    crop: { selector: '#opname-export-actions' },
  },
  {
    id: 'opname-print-review',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'counting', steps: [{ click: { role: 'button', name: 'localCount.printItems' } }] },
    crop: { selector: '[role="alertdialog"]' },
  },
];

/** Gitignored build output; Astro optimises the images. */
export const SCREENSHOT_DIR = 'docs/src/assets/screenshots';

/** File name of an entry's image, relative to SCREENSHOT_DIR. */
export function screenshotFileName(entry: Screenshot, lang: DocsLanguage): string {
  return entry.perLanguage ? `${entry.id}.${lang}.png` : `${entry.id}.png`;
}
