// `pnpm docs:build`: the docs step of `pnpm build`. Captures the screenshots and
// builds the Astro docs into public/docs, or, when DOCS_PREBUILT_DIR names a
// folder of already built docs (the CI `docs` artifact), copies that instead.
//
// Screenshots are warn-and-ship: even a crash of the capture process itself
// (a bad fixture, a failed import, …) only warns, and the docs are built
// without screenshots. A failing Astro build still fails.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENSHOT_DIR } from '../docs/src/screenshots.ts';
import { PREBUILT_DOCS_ENV, usePrebuiltDocs } from './prebuilt-docs.ts';
import { firstLine, warn } from './docs-screenshots/shared.ts';

export interface DocsBuildIo {
  /** Runs `pnpm <args>`; throws when the command fails. */
  run: (...args: string[]) => void;
  /** Removes whatever images a crashed capture left behind. */
  clearScreenshots: () => void;
  usePrebuilt: (dir: string) => void;
  warn: (message: string) => void;
  log: (message: string) => void;
}

export function buildDocs(prebuilt: string | undefined, io: DocsBuildIo) {
  if (prebuilt) {
    io.usePrebuilt(prebuilt);
    io.log(`docs: using prebuilt docs from ${prebuilt}; skipping screenshots and the Astro build`);
    return;
  }
  try {
    io.run('docs:screenshots');
  } catch (error) {
    io.warn(`the screenshot capture crashed (${firstLine(error)}); building the docs without screenshots`);
    io.clearScreenshots();
  }
  io.run('--dir', 'docs', 'build');
}

if (import.meta.main) {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  buildDocs(process.env[PREBUILT_DOCS_ENV]?.trim() || undefined, {
    run: (...args) => execFileSync('pnpm', args, { cwd: repoRoot, stdio: 'inherit' }),
    clearScreenshots: () => rmSync(join(repoRoot, SCREENSHOT_DIR), { recursive: true, force: true }),
    usePrebuilt: (dir) => usePrebuiltDocs(resolve(dir), join(repoRoot, 'public', 'docs')),
    warn,
    log: console.log,
  });
}
