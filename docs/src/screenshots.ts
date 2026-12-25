// Capture list: every docs screenshot, captured by `pnpm docs:screenshots`.
// Pages refer to an entry only by its ID: <Screenshot id="..." />.
// Keep this file free of imports and non-erasable TypeScript: it is loaded by
// Astro, Vitest and the capture script (Node type stripping).

export type DocsLanguage = 'en' | 'id';

export const DOCS_LANGUAGES: readonly DocsLanguage[] = ['en', 'id'];

/** CSS selector of the element to crop to, or the whole 1280×800 viewport. */
export type Crop = { selector: string } | 'full-screen';

/** Mock file a screen can be given through a file input; built from the mock dataset at capture time. */
export type MockUpload = 'print-queue.xlsx';

/**
 * A user action on the screen before capture, in order. Selectors are Playwright
 * selectors and must match in every docs language: use an ID, a `data-*`
 * attribute or a stable class, never a translated label.
 */
export type ScreenStep =
  | { click: string }
  | { fill: string; text: string }
  | { upload: string; file: MockUpload }
  | { waitFor: string };

export interface AppScreenshot {
  id: string;
  source: 'app';
  /** Captured once per docs language, with the app in that language. */
  perLanguage: true;
  /** App screen to open, as a path on the local app, and the steps to take there. */
  screen: { path: string; steps?: readonly ScreenStep[] };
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
];

/** Gitignored build output; Astro optimises the images. */
export const SCREENSHOT_DIR = 'docs/src/assets/screenshots';

/** File name of an entry's image, relative to SCREENSHOT_DIR. */
export function screenshotFileName(entry: Screenshot, lang: DocsLanguage): string {
  return entry.perLanguage ? `${entry.id}.${lang}.png` : `${entry.id}.png`;
}
