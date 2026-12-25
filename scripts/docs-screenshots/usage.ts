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
const REFERENCE = /<Screenshot\b[^>]*?\bid=["']([^"']+)["']/g;

export function findScreenshotProblems(
  entries: readonly Screenshot[],
  pages: readonly DocsPage[],
): string[] {
  const problems: string[] = [];
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
  for (const [id, count] of counts) {
    if (count > 1) problems.push(`Screenshot ID "${id}" appears ${count} times in the capture list.`);
  }

  const usedIn = new Map<string, Set<DocsLanguage>>();
  for (const page of pages) {
    for (const [, id] of page.content.matchAll(REFERENCE)) {
      if (!counts.has(id)) {
        problems.push(`${page.path} uses screenshot "${id}", which is not in the capture list.`);
        continue;
      }
      const langs = usedIn.get(id) ?? new Set();
      langs.add(page.lang);
      usedIn.set(id, langs);
    }
  }

  for (const id of counts.keys()) {
    const entry = entries.find((candidate) => candidate.id === id)!;
    const langs = usedIn.get(id);
    if (!langs) {
      problems.push(`Screenshot "${id}" is in the capture list but no docs page uses it.`);
      continue;
    }
    if (!entry.perLanguage) continue;
    const used = (Object.keys(LANGUAGE_NAMES) as DocsLanguage[]).filter((lang) => langs.has(lang));
    const missing = (Object.keys(LANGUAGE_NAMES) as DocsLanguage[]).filter((lang) => !langs.has(lang));
    if (missing.length > 0) {
      problems.push(
        `App screenshot "${id}" is used in ${used.map((l) => LANGUAGE_NAMES[l]).join(', ')} pages but not in ${missing.map((l) => LANGUAGE_NAMES[l]).join(', ')} pages.`,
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
