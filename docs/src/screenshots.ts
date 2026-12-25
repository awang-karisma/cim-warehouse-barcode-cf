// Capture list: every docs screenshot, captured by `pnpm docs:screenshots`.
// Pages refer to an entry only by its ID: <Screenshot id="..." />.
// Keep this file free of imports and non-erasable TypeScript: it is loaded by
// Astro, Vitest and the capture script (Node type stripping).

export type DocsLanguage = 'en' | 'id';

export const DOCS_LANGUAGES: readonly DocsLanguage[] = ['en', 'id'];

/** CSS selector of the element to crop to, or the whole 1280×800 viewport. */
export type Crop = { selector: string } | 'full-screen';

export interface AppScreenshot {
  id: string;
  source: 'app';
  /** Captured once per docs language, with the app in that language. */
  perLanguage: true;
  /** App screen to open, as a path on the local app. */
  screen: { path: string };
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
];

/** Gitignored build output; Astro optimises the images. */
export const SCREENSHOT_DIR = 'docs/src/assets/screenshots';

/** File name of an entry's image, relative to SCREENSHOT_DIR. */
export function screenshotFileName(entry: Screenshot, lang: DocsLanguage): string {
  return entry.perLanguage ? `${entry.id}.${lang}.png` : `${entry.id}.png`;
}
