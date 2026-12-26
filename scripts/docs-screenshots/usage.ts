// Checks the capture list against the docs pages that use it (<Screenshot id="..." />).
// Whether an image file exists is deliberately not checked: captures may be skipped.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { DocsLanguage, Screenshot } from '../../docs/src/screenshots.ts';

export interface DocsPage {
  /** Path relative to the docs content folder, e.g. `id/stock/sessions.mdx`. */
  path: string;
  lang: DocsLanguage;
  content: string;
}

const LANGUAGE_NAMES: Record<DocsLanguage, string> = { en: 'English', id: 'Indonesian (id)' };
const CAPTURE_LIST = 'docs/src/screenshots.ts';
const REFERENCE = /<Screenshot\b[^>]*?\bid=["']([^"']+)["']/g;

/** The same page in the other docs language: `stock/x.mdx` <-> `id/stock/x.mdx`. */
function counterpart(path: string, lang: DocsLanguage): string {
  return lang === 'id' ? `id/${path}` : path.replace(/^id\//, '');
}

// Every message names the file to edit and the fix, so it can be acted on as is.
export function findScreenshotProblems(
  entries: readonly Screenshot[],
  pages: readonly DocsPage[],
): string[] {
  const problems: string[] = [];
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
  for (const [id, count] of counts) {
    if (count > 1) {
      problems.push(
        `Screenshot ID "${id}" appears ${count} times in ${CAPTURE_LIST}: give each entry its own ID, or merge them.`,
      );
    }
  }

  const usedIn = new Map<string, Map<DocsLanguage, string[]>>();
  for (const page of pages) {
    for (const [, id] of page.content.matchAll(REFERENCE)) {
      if (!counts.has(id)) {
        problems.push(
          `${page.path} uses screenshot "${id}", which is not in ${CAPTURE_LIST}: fix the id, or add an entry with id "${id}" to SCREENSHOTS.`,
        );
        continue;
      }
      const byLang = usedIn.get(id) ?? new Map<DocsLanguage, string[]>();
      byLang.set(page.lang, [...(byLang.get(page.lang) ?? []), page.path]);
      usedIn.set(id, byLang);
    }
  }

  for (const id of counts.keys()) {
    const entry = entries.find((candidate) => candidate.id === id)!;
    const byLang = usedIn.get(id);
    if (!byLang) {
      problems.push(
        `Screenshot "${id}" in ${CAPTURE_LIST} is used by no docs page: add <Screenshot id="${id}" alt="…" /> to the English page and its Indonesian copy under id/, or remove the entry.`,
      );
      continue;
    }
    if (!entry.perLanguage) continue;
    for (const lang of Object.keys(LANGUAGE_NAMES) as DocsLanguage[]) {
      if (byLang.has(lang)) continue;
      const usedPaths = [...byLang.values()].flat();
      const targets = usedPaths.map((path) => counterpart(path, lang));
      const language = LANGUAGE_NAMES[lang].replace(/ \(id\)$/, '');
      problems.push(
        `App screenshot "${id}" is used in ${usedPaths.join(', ')} but in no ${LANGUAGE_NAMES[lang]} page: add <Screenshot id="${id}" alt="…" /> to ${targets.join(', ')}, with alt and caption in ${language}.`,
      );
    }
  }
  return problems;
}

/** Reads every Markdown/MDX page under the Starlight content folder. */
export function loadDocsPages(contentDir: string): DocsPage[] {
  return readdirSync(contentDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.mdx?$/.test(file))
    .map((file) => {
      const path = relative(contentDir, join(contentDir, file)).split(sep).join('/');
      return {
        path,
        lang: path.startsWith('id/') ? 'id' : 'en',
        content: readFileSync(join(contentDir, file), 'utf8'),
      } satisfies DocsPage;
    });
}
