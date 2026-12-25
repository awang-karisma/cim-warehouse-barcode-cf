import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SCREENSHOTS, type Screenshot } from '../../docs/src/screenshots.ts';
import { expectedFiles } from './publish.ts';
import { findScreenshotProblems, loadDocsPages, type DocsPage } from './usage.ts';

const CONTENT_DIR = fileURLToPath(new URL('../../docs/src/content/docs', import.meta.url));
const SCREENSHOT_FOLDER = fileURLToPath(new URL('../../docs/src/assets/screenshots', import.meta.url));

describe('docs capture list', () => {
  it('matches the screenshots used by the English and Indonesian docs pages', () => {
    expect(findScreenshotProblems(SCREENSHOTS, loadDocsPages(CONTENT_DIR))).toEqual([]);
  });

  // The images are committed: builds never capture. A failure here means
  // `pnpm docs:screenshots` was not run (or its images not committed) after
  // the capture list changed; see scripts/docs-screenshots/README.md.
  it('has a committed image for every entry, and no image without one', () => {
    const committed = existsSync(SCREENSHOT_FOLDER) ? readdirSync(SCREENSHOT_FOLDER).filter((file) => file.endsWith('.png')) : [];
    const expected = expectedFiles(SCREENSHOTS);
    expect({
      missing: [...expected].filter((file) => !committed.includes(file)).sort(),
      withoutEntry: committed.filter((file) => !expected.has(file)).sort(),
    }).toEqual({ missing: [], withoutEntry: [] });
  });
});

const appEntry = (id: string): Screenshot => ({
  id,
  source: 'app',
  perLanguage: true,
  screen: { path: '/opname' },
  crop: 'full-screen',
});

const accurateEntry = (id: string): Screenshot => ({
  id,
  source: 'accurate',
  perLanguage: false,
  screen: { module: 'accurate__inventory__stock-opname-order' },
  crop: { selector: '#module-accurate__inventory__stock-opname-order' },
});

const page = (path: string, content: string): DocsPage => ({
  path,
  lang: path.startsWith('id/') ? 'id' : 'en',
  content,
});

const bothLanguages = (id: string) => [
  page('stock/sessions.mdx', `Intro\n\n<Screenshot id="${id}" alt="List" caption="Sessions" />`),
  page('id/stock/sessions.mdx', `Pengantar\n\n<Screenshot\n  id="${id}"\n  alt="Daftar"\n/>`),
];

describe('findScreenshotProblems', () => {
  it('accepts an app entry used in both languages', () => {
    expect(findScreenshotProblems([appEntry('list')], bothLanguages('list'))).toEqual([]);
  });

  it('reports an entry no page uses', () => {
    expect(
      findScreenshotProblems([appEntry('list'), appEntry('orphan')], bothLanguages('list')),
    ).toEqual([
      'Screenshot "orphan" in docs/src/screenshots.ts is used by no docs page: add <Screenshot id="orphan" alt="…" /> to the English page and its Indonesian copy under id/, or remove the entry.',
    ]);
  });

  it('reports a page that refers to an unknown ID', () => {
    const pages = [...bothLanguages('list'), page('access.mdx', '<Screenshot id="missing" alt="x" />')];
    expect(findScreenshotProblems([appEntry('list')], pages)).toEqual([
      'access.mdx uses screenshot "missing", which is not in docs/src/screenshots.ts: fix the id, or add an entry with id "missing" to SCREENSHOTS.',
    ]);
  });

  it('reports an app entry used in only one language', () => {
    const pages = [page('stock/sessions.mdx', '<Screenshot id="list" alt="List" />')];
    expect(findScreenshotProblems([appEntry('list')], pages)).toEqual([
      'App screenshot "list" is used in stock/sessions.mdx but in no Indonesian (id) page: add <Screenshot id="list" alt="…" /> to id/stock/sessions.mdx, with alt and caption in Indonesian.',
    ]);
  });

  it('points an Indonesian-only app entry at the English page', () => {
    const pages = [page('id/stock/sessions.mdx', '<Screenshot id="list" alt="Daftar" />')];
    expect(findScreenshotProblems([appEntry('list')], pages)).toEqual([
      'App screenshot "list" is used in id/stock/sessions.mdx but in no English page: add <Screenshot id="list" alt="…" /> to stock/sessions.mdx, with alt and caption in English.',
    ]);
  });

  it('reports two entries with the same ID', () => {
    expect(
      findScreenshotProblems([appEntry('list'), appEntry('list')], bothLanguages('list')),
    ).toEqual([
      'Screenshot ID "list" appears 2 times in docs/src/screenshots.ts: give each entry its own ID, or merge them.',
    ]);
  });

  it('accepts an Accurate entry used by pages in both languages', () => {
    expect(findScreenshotProblems([accurateEntry('order')], bothLanguages('order'))).toEqual([]);
  });

  // Accurate is Indonesian only: one shared image, so one language is not a mistake.
  it('accepts an Accurate entry used in only one language', () => {
    const pages = [page('id/stock/sessions.mdx', '<Screenshot id="order" alt="Formulir" />')];
    expect(findScreenshotProblems([accurateEntry('order')], pages)).toEqual([]);
  });

  it('reports an Accurate entry no page uses', () => {
    expect(
      findScreenshotProblems([appEntry('list'), accurateEntry('order')], bothLanguages('list')),
    ).toEqual([
      'Screenshot "order" in docs/src/screenshots.ts is used by no docs page: add <Screenshot id="order" alt="…" /> to the English page and its Indonesian copy under id/, or remove the entry.',
    ]);
  });
});
