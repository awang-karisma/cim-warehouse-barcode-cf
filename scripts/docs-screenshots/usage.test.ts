import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SCREENSHOTS, type Screenshot } from '../../docs/src/screenshots.ts';
import { findScreenshotProblems, loadDocsPages, type DocsPage } from './usage.ts';

const CONTENT_DIR = fileURLToPath(new URL('../../docs/src/content/docs', import.meta.url));

describe('docs capture list', () => {
  // Images are build output and may be missing; only IDs and references are checked.
  it('matches the screenshots used by the English and Indonesian docs pages', () => {
    expect(findScreenshotProblems(SCREENSHOTS, loadDocsPages(CONTENT_DIR))).toEqual([]);
  });
});

const appEntry = (id: string): Screenshot => ({
  id,
  source: 'app',
  perLanguage: true,
  screen: { path: '/opname' },
  crop: 'full-screen',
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
    ).toEqual(['Screenshot "orphan" is in the capture list but no docs page uses it.']);
  });

  it('reports a page that refers to an unknown ID', () => {
    const pages = [...bothLanguages('list'), page('access.mdx', '<Screenshot id="missing" alt="x" />')];
    expect(findScreenshotProblems([appEntry('list')], pages)).toEqual([
      'access.mdx uses screenshot "missing", which is not in the capture list.',
    ]);
  });

  it('reports an app entry used in only one language', () => {
    const pages = [page('stock/sessions.mdx', '<Screenshot id="list" alt="List" />')];
    expect(findScreenshotProblems([appEntry('list')], pages)).toEqual([
      'App screenshot "list" is used in English pages but not in Indonesian (id) pages.',
    ]);
  });

  it('reports two entries with the same ID', () => {
    expect(
      findScreenshotProblems([appEntry('list'), appEntry('list')], bothLanguages('list')),
    ).toEqual(['Screenshot ID "list" appears 2 times in the capture list.']);
  });
});
