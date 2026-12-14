// Build metadata baked into the app at build time (see vite/vitest configs).
// CI and the Docker build pass these as env vars; local builds fall back to
// package.json and git.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

function gitShortSha() {
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

/** @returns {{ version: string; commit: string; buildDate: string; deployTarget: 'cloudflare' | 'docker' }} */
export function resolveBuildInfo(env = process.env) {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const version = env.APP_VERSION?.trim() || pkg.version;
  const commit = (env.APP_COMMIT?.trim() || env.GITHUB_SHA?.trim() || gitShortSha()).slice(0, 7);
  const buildDate = env.APP_BUILD_DATE?.trim() || new Date().toISOString();
  const deployTarget = env.APP_DEPLOY_TARGET?.trim() === 'docker' ? 'docker' : 'cloudflare';
  return { version, commit, buildDate, deployTarget };
}

/** Vite `define` entries for the globals declared in src/vite-env.d.ts. */
export function buildInfoDefines(info = resolveBuildInfo()) {
  return {
    __APP_VERSION__: JSON.stringify(info.version),
    __APP_COMMIT__: JSON.stringify(info.commit),
    __APP_BUILD_DATE__: JSON.stringify(info.buildDate),
    __APP_DEPLOY_TARGET__: JSON.stringify(info.deployTarget),
  };
}
