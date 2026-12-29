// `pnpm docs:build`: the docs step of `pnpm build`. Builds the Astro docs into
// public/docs with the committed screenshots (no browser, no capture: refresh
// them with `pnpm docs:screenshots`), or, when DOCS_PREBUILT_DIR names a folder
// of already built docs (the CI `docs` artifact), copies that instead.
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PREBUILT_DOCS_ENV, usePrebuiltDocs } from './prebuilt-docs.ts';

export interface DocsBuildIo {
  /** Runs `pnpm <args>`; throws when the command fails. */
  run: (...args: string[]) => void;
  usePrebuilt: (dir: string) => void;
  log: (message: string) => void;
}

export function buildDocs(prebuilt: string | undefined, io: DocsBuildIo) {
  if (prebuilt) {
    io.usePrebuilt(prebuilt);
    io.log(`docs: using prebuilt docs from ${prebuilt}; skipping the Astro build`);
    return;
  }
  io.run('--dir', 'docs', 'build');
}

if (import.meta.main) {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  buildDocs(process.env[PREBUILT_DOCS_ENV]?.trim() || undefined, {
    run: (...args) => execFileSync('pnpm', args, { cwd: repoRoot, stdio: 'inherit' }),
    usePrebuilt: (dir) => usePrebuiltDocs(resolve(dir), join(repoRoot, 'public', 'docs')),
    log: console.log,
  });
}
