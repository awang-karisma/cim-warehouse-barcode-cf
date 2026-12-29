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
  | 'replacement-invalid.xlsx'
  | 'replacement-preview.xlsx'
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

/**
 * A user action on the screen before capture, in order. Never save, delete or
 * confirm anything, unless the entry sets `restoreData`.
 * - `press`: press `key` (a Playwright key name such as `Enter`) in the element.
 * - `hold`: hold Space down on the element until `until` is visible, then
 *   release it (the camera's Hold to scan button).
 */
export type ScreenStep =
  | { click: Target }
  | { fill: Target; text: string }
  | { select: Target; value: string }
  | { upload: Target; file: MockUpload }
  | { press: Target; key: string }
  | { hold: Target; until: Target }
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
  /**
   * The steps write to the mock data, because the screen exists only after a
   * write (a counted scan for the Last Scan card). The capture puts the seeded
   * data back after each capture of this entry, so other entries and repeat
   * runs see the same data. Use only when the screen cannot be reached otherwise.
   */
  restoreData?: true;
}

/** Mock file an Accurate screen can be given through its Excel import; built from the mock dataset at capture time. */
export type AccurateUpload =
  /** Hasil Stok Opname import (Ambil → Impor dari Excel) with the counting session's counts. */
  'hasil-stok-opname.xlsx';

/**
 * A user action on an Accurate screen before capture, in order. Each target is a
 * Playwright selector on the whole page (dialogs and menus sit outside the
 * module). Never save, delete, process or memorize anything: the capture also
 * aborts every such request.
 * - `click`: the first matching element.
 * - `pick`: type `text` into a Cari/Pilih lookup and choose the first result containing it.
 * - `fill`: type `text` into a field, then press `press` (e.g. `Enter`) if given.
 * - `upload`: click the control that opens the file chooser and give it a mock file.
 * - `waitFor`: wait until the element is visible.
 * - `pause`: wait this many milliseconds (report output, which renders inside an iframe).
 */
export type AccurateStep =
  | { click: string }
  | { pick: string; text: string }
  | { fill: string; text: string; press?: string }
  | { upload: string; file: AccurateUpload }
  | { waitFor: string }
  | { pause: number };

export interface AccurateScreen {
  /** Accurate Online module to open in the docs Data Usaha, as in its menu link `#<module>`. */
  module: string;
  steps?: readonly AccurateStep[];
}

export interface AccurateScreenshot {
  id: string;
  source: 'accurate';
  /** Accurate is Indonesian only: captured once, shared by both docs languages. */
  perLanguage: false;
  /** Module to open in a fresh page of the docs Data Usaha, and the steps to take there. */
  screen: AccurateScreen;
  /**
   * Accurate's top bar (account name) is always cut off, whatever the crop, and
   * any text showing the account holder's name or email (Dikerjakan oleh, …)
   * is painted over.
   */
  crop: Crop;
}

export type Screenshot = AppScreenshot | AccurateScreenshot;

// Accurate modules and steps used by several Accurate entries. Records are found
// by the Keterangan the seed gave them (SEED_RECORDS in accurate-seed.ts).
const ORDER = 'accurate__inventory__stock-opname-order';
const RESULT = 'accurate__inventory__stock-opname-result';
const REPORTS = 'accurate__report__report';
const ACCESS = 'accurate__company__access-privilege';
const ORDER_LIST: AccurateStep = { click: `#module-${ORDER} button[name=btnToggleList]` };
const OPEN_COUNTING_ORDER: AccurateStep = { click: `#module-${ORDER} .slick-row:has-text("(Dalam Penghitungan)")` };
const OPEN_PROCESSED_ORDER: AccurateStep = { click: `#module-${ORDER} .slick-row:has-text("(Selesai)")` };
// Hasil Stok Opname: the only order still open for a Hasil is the counting one.
const RESULT_FOR_COUNTING_ORDER: readonly AccurateStep[] = [
  { pick: `#module-${RESULT} input[name=order]:visible`, text: 'OPO' },
  { click: `#module-${RESULT} button[name=btnGetFrom]:visible` },
  { waitFor: '.dropdown-menu:visible:has-text("Impor dari Excel")' },
];
const SNAPSHOT_REPORT: readonly AccurateStep[] = [
  // Lists the memorized reports (MEMORIZED_REPORTS_CATEGORY in accurate.ts, the
  // one Memorize target a step may click).
  { click: `#module-${REPORTS} >> text="Memorize" >> visible=true` },
  { click: `#module-${REPORTS} >> text="Kuantitas Barang per Gudang (Snapshot)" >> visible=true` },
  { pick: '.window:visible:has-text("Parameter Laporan") input[placeholder="Cari/Pilih..."]:visible >> nth=0', text: 'Semua Kategori' },
  { click: '.window:visible:has-text("Parameter Laporan") button:has-text("Tampilkan")' },
  { waitFor: `#module-${REPORTS} button[data-bind*="modifyReport"]:visible` },
  { pause: 5000 },
];
const SNAPSHOT_REPORT_MODIFY: readonly AccurateStep[] = [
  ...SNAPSHOT_REPORT,
  { click: `#module-${REPORTS} button[data-bind*="modifyReport"]:visible` },
  { waitFor: '.window:visible:has-text("Kolom Digunakan")' },
];
const MODIFY_DIALOG = '.window:visible:has-text("Kolom Digunakan")';
const TRACKING_REPORT_PARAMETERS: readonly AccurateStep[] = [
  { click: `#module-${REPORTS} >> text="Gudang" >> visible=true` },
  { click: `#module-${REPORTS} >> text="Stok Nomor Seri/Produksi per Gudang" >> visible=true` },
  // Tracked items of the mock dataset: Lot (LFN485, 180258, RV555) and Serial Numbers (KEJ662).
  ...['LFN485', '180258', 'RV555', 'KEJ662'].map(
    (code): AccurateStep => ({ pick: '.window:visible:has-text("Parameter Laporan") input[placeholder="Cari/Pilih..."]:visible', text: code }),
  ),
  // Closes the lookup's result list.
  { click: '.window:visible:has-text("Parameter Laporan") >> text="Parameter Tambahan"' },
];
const PARAMETERS_DIALOG = '.window:visible:has-text("Parameter Laporan")';
const HAK_AKSES: AccurateStep = { click: `#module-${ACCESS} a:has-text("Hak Akses")` };

// Steps used by several Stock opname entries.
const TAKE_OVER: ScreenStep = { click: { role: 'button', name: 'localCount.takeover' } };
const TRACK_LFN485: ScreenStep = { click: { role: 'button', name: 'localCount.step3Title', within: 'tr:has-text("LFN485")' } };
// Counts one LFN485 from the scan bar: only for entries with restoreData.
const SCAN_LFN485: readonly ScreenStep[] = [
  { fill: { role: 'textbox', name: 'localCount.scan' }, text: 'LFN485' },
  { click: { role: 'button', name: 'localCount.count', within: '#opname-scan-bar' } },
  { waitFor: '#opname-last-scan [data-testid="last-scan-running"]' },
];
// Types an existing LFN485 Lot and an ED (DDMMYYYY) into the Last Scan card, without Enter.
const LFN485_LOT_ED = (expiration: string): readonly ScreenStep[] => [
  { fill: '#opname-last-scan-lot', text: 'X14AWT536' },
  { fill: '#opname-last-scan-ed', text: expiration },
];

export const SCREENSHOTS: readonly Screenshot[] = [
  {
    id: 'opname-session-list',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname' },
    crop: 'full-screen',
  },

  // --- Barcode printing (labels/), Access, Install helper, Troubleshooting ---
  // Install helper and Troubleshooting have no app screens to show. Printing
  // through the local Helper or the browser's print window needs real hardware
  // or a native dialog and is not captured.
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
    id: 'barcode-test-print-dialog',
    source: 'app',
    perLanguage: true,
    screen: { path: '/barcode?tab=presets', steps: [{ click: '[data-test-print-preset="tj-108"]' }, { click: '#test-print-dialog input[value="alignment"]' }] },
    crop: { selector: '#test-print-dialog' },
  },
  {
    id: 'barcode-test-print-roll',
    source: 'app',
    perLanguage: true,
    screen: { path: '/barcode?tab=presets', steps: [{ click: '[data-test-print-preset="thermal-50-30"]' }, { fill: '#test-print-count', text: '3' }] },
    crop: { selector: '#test-print-dialog' },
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
    // Counts one LFN485 (restoreData), then types a Lot and ED without saving them.
    id: 'opname-last-scan',
    source: 'app',
    perLanguage: true,
    restoreData: true,
    screen: { path: '/opname', session: 'counting', steps: [TAKE_OVER, ...SCAN_LFN485, ...LFN485_LOT_ED('08042029')] },
    crop: { selector: '#opname-scan-bar' },
  },
  {
    // The Lot X14AWT536 already holds 18 BOX with ED 08/04/2029; Enter in ED with another date asks first.
    id: 'opname-lot-conflict',
    source: 'app',
    perLanguage: true,
    restoreData: true,
    screen: {
      path: '/opname', session: 'counting',
      steps: [
        TAKE_OVER, ...SCAN_LFN485, ...LFN485_LOT_ED('08042030'),
        { press: '#opname-last-scan-ed', key: 'Enter' },
        { waitFor: '#opname-lot-conflict' },
      ],
    },
    crop: { selector: '#opname-lot-conflict' },
  },
  {
    // The fake camera shows an LFN485 barcode (cameraArgs in capture.ts); nothing is added to Stock Opname.
    id: 'opname-camera-scan',
    source: 'app',
    perLanguage: true,
    screen: {
      path: '/opname', session: 'counting',
      steps: [
        TAKE_OVER,
        { click: { role: 'button', name: 'localCount.cameraScan' } },
        { waitFor: '#opname-camera button[data-scan]:enabled' },
        { hold: '#opname-camera button[data-scan]', until: '#opname-camera [data-testid="camera-row"]' },
        { fill: '#opname-camera [data-testid="camera-row"] input[id^="camera-lot-"]', text: 'X14AWT536' },
        { fill: '#opname-camera [data-testid="camera-row"] input[id^="camera-ed-"]', text: '08042029' },
      ],
    },
    crop: { selector: '#opname-camera' },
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
    id: 'opname-replacement-invalid',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'verified', steps: [
      { upload: '#opname-export-actions input[type=file]', file: 'replacement-invalid.xlsx' },
      { waitFor: '[role="alertdialog"] li' },
    ] },
    crop: { selector: '[role="alertdialog"]' },
  },
  {
    id: 'opname-replacement-preview',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'verified', steps: [
      { upload: '#opname-export-actions input[type=file]', file: 'replacement-preview.xlsx' },
      { waitFor: '[role="alertdialog"] input' },
    ] },
    crop: { selector: '[role="alertdialog"]' },
  },
  {
    id: 'opname-print-review',
    source: 'app',
    perLanguage: true,
    screen: { path: '/opname', session: 'counting', steps: [{ click: { role: 'button', name: 'localCount.printItems' } }] },
    crop: { selector: '[role="alertdialog"]' },
  },

  // ── Accurate Online (source 'accurate': the docs Data Usaha, shared by both languages) ──
  // stock/sessions.mdx: starting Perintah and Hasil Stok Opname
  {
    id: 'accurate-stock-opname-order-form',
    source: 'accurate',
    perLanguage: false,
    screen: { module: ORDER },
    crop: { selector: `#module-${ORDER}` },
  },
  {
    id: 'accurate-stock-opname-order-list',
    source: 'accurate',
    perLanguage: false,
    screen: { module: ORDER, steps: [ORDER_LIST, { waitFor: `#module-${ORDER} .slick-row:has-text("Dalam Penghitungan")` }] },
    crop: { selector: `#module-${ORDER}` },
  },
  // stock/sessions.mdx: exporting the Snapshot and the Tracking Reference
  {
    id: 'accurate-snapshot-report-columns',
    source: 'accurate',
    perLanguage: false,
    screen: { module: REPORTS, steps: SNAPSHOT_REPORT_MODIFY },
    crop: { selector: MODIFY_DIALOG },
  },
  {
    id: 'accurate-snapshot-report-analysis',
    source: 'accurate',
    perLanguage: false,
    screen: { module: REPORTS, steps: [...SNAPSHOT_REPORT_MODIFY, { click: `${MODIFY_DIALOG} a.popup:has-text("Analisa")` }] },
    crop: { selector: MODIFY_DIALOG },
  },
  {
    id: 'accurate-snapshot-report-export',
    source: 'accurate',
    perLanguage: false,
    screen: { module: REPORTS, steps: [...SNAPSHOT_REPORT, { click: `#module-${REPORTS} button[data-bind*="Ekspor"]:visible` }] },
    crop: { selector: `#module-${REPORTS}` },
  },
  {
    id: 'accurate-tracking-report-parameters',
    source: 'accurate',
    perLanguage: false,
    screen: { module: REPORTS, steps: TRACKING_REPORT_PARAMETERS },
    crop: { selector: PARAMETERS_DIALOG },
  },
  {
    id: 'accurate-tracking-report',
    source: 'accurate',
    perLanguage: false,
    screen: {
      module: REPORTS,
      steps: [...TRACKING_REPORT_PARAMETERS, { click: `${PARAMETERS_DIALOG} button:has-text("Tampilkan")` }, { pause: 8000 }],
    },
    crop: { selector: `#module-${REPORTS}` },
  },
  // stock/results.mdx: importing the result into Hasil Stok Opname, then Proses Opname
  {
    id: 'accurate-stock-opname-result-import',
    source: 'accurate',
    perLanguage: false,
    screen: { module: RESULT, steps: RESULT_FOR_COUNTING_ORDER },
    crop: { selector: `#module-${RESULT}` },
  },
  {
    id: 'accurate-stock-opname-result-imported',
    source: 'accurate',
    perLanguage: false,
    screen: {
      module: RESULT,
      steps: [
        ...RESULT_FOR_COUNTING_ORDER,
        { click: '.dropdown-menu:visible >> text="Impor dari Excel"' },
        { upload: '.window:visible:has-text("Pilih file Excel") >> text="Pilih file Excel"', file: 'hasil-stok-opname.xlsx' },
        // Accurate's count of imported lines; OK only closes the message.
        { click: '.window:visible:has-text("berhasil terimpor") button:has-text("OK")' },
      ],
    },
    crop: { selector: `#module-${RESULT}` },
  },
  {
    id: 'accurate-stock-opname-order-differences',
    source: 'accurate',
    perLanguage: false,
    screen: { module: ORDER, steps: [ORDER_LIST, OPEN_COUNTING_ORDER, { click: `#module-${ORDER} a[title="Rincian Barang"]:visible` }] },
    crop: { selector: `#module-${ORDER}` },
  },
  {
    id: 'accurate-stock-opname-order-process',
    source: 'accurate',
    perLanguage: false,
    screen: { module: ORDER, steps: [ORDER_LIST, OPEN_COUNTING_ORDER, { waitFor: `#module-${ORDER} button[name=btnProcessAdjustment]:visible` }] },
    crop: { selector: `#module-${ORDER}` },
  },
  {
    id: 'accurate-stock-opname-order-processed',
    source: 'accurate',
    perLanguage: false,
    screen: {
      module: ORDER,
      steps: [ORDER_LIST, OPEN_PROCESSED_ORDER, { click: `#module-${ORDER} a[title="Informasi Proses Stok Opname"]:visible` }],
    },
    crop: { selector: `#module-${ORDER}` },
  },
  // access.mdx: Accurate permissions (Pengaturan → Akses Grup, a new, unsaved group)
  {
    id: 'accurate-access-group-company',
    source: 'accurate',
    perLanguage: false,
    screen: { module: ACCESS, steps: [HAK_AKSES] },
    crop: { selector: `#module-${ACCESS}` },
  },
  {
    id: 'accurate-access-group-inventory',
    source: 'accurate',
    perLanguage: false,
    screen: { module: ACCESS, steps: [HAK_AKSES, { click: `#module-${ACCESS} >> text="Persediaan" >> visible=true` }] },
    crop: { selector: `#module-${ACCESS}` },
  },
  {
    id: 'accurate-access-group-reports',
    source: 'accurate',
    perLanguage: false,
    screen: {
      module: ACCESS,
      steps: [
        HAK_AKSES,
        { click: `#module-${ACCESS} >> text="Laporan" >> visible=true` },
        { fill: `#module-${ACCESS} input[placeholder="Ketik dan [Enter]"]:visible`, text: 'per Gudang', press: 'Enter' },
      ],
    },
    crop: { selector: `#module-${ACCESS}` },
  },
];

/** Committed images, refreshed by `pnpm docs:screenshots`; Astro optimises them. */
export const SCREENSHOT_DIR = 'docs/src/assets/screenshots';

/** File name of an entry's image, relative to SCREENSHOT_DIR. */
export function screenshotFileName(entry: Screenshot, lang: DocsLanguage): string {
  return entry.perLanguage ? `${entry.id}.${lang}.png` : `${entry.id}.png`;
}
