// Prebuilt docs: the CI `docs` job builds the Astro site (with the committed
// screenshots) once and
// hands the result to `worker-build` and the Docker image, which then skip their own
// docs build (see scripts/docs-build.ts and the Dockerfile).
import { cpSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Environment variable naming the folder of prebuilt docs for `pnpm build`. */
export const PREBUILT_DOCS_ENV = 'DOCS_PREBUILT_DIR';

/** Replaces `servedDir` (public/docs) with the built docs in `prebuiltDir`. */
export function usePrebuiltDocs(prebuiltDir: string, servedDir: string) {
  if (!existsSync(join(prebuiltDir, 'index.html'))) {
    throw new Error(`${PREBUILT_DOCS_ENV}=${prebuiltDir} holds no built docs (index.html is missing)`);
  }
  if (resolve(prebuiltDir) === resolve(servedDir)) return;
  rmSync(servedDir, { recursive: true, force: true });
  cpSync(prebuiltDir, servedDir, { recursive: true });
}
