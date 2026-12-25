// `pnpm docs:build`: the docs step of `pnpm build`. Captures the screenshots and
// builds the Astro docs into public/docs, or, when DOCS_PREBUILT_DIR names a
// folder of already built docs (the CI `docs` artifact), copies that instead.
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PREBUILT_DOCS_ENV, usePrebuiltDocs } from './prebuilt-docs.ts';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const prebuilt = process.env[PREBUILT_DOCS_ENV]?.trim();

if (prebuilt) {
  usePrebuiltDocs(resolve(prebuilt), join(REPO_ROOT, 'public', 'docs'));
  console.log(`docs: using prebuilt docs from ${prebuilt}; skipping screenshots and the Astro build`);
} else {
  const run = (...args: string[]) => execFileSync('pnpm', args, { cwd: REPO_ROOT, stdio: 'inherit' });
  run('docs:screenshots');
  run('--dir', 'docs', 'build');
}
