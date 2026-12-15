// Build metadata injected by Vite `define` (scripts/build-info.mjs). Guarded
// with typeof so modules still load where the globals aren't defined.
function readDefine(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

export const APP_VERSION: string = readDefine(
  typeof __APP_VERSION__ === 'undefined' ? undefined : __APP_VERSION__,
  '0.0.0',
);

/** Short git commit SHA, or '' when unknown. */
export const APP_COMMIT: string = readDefine(
  typeof __APP_COMMIT__ === 'undefined' ? undefined : __APP_COMMIT__,
  '',
);

/** ISO-8601 build timestamp, or '' when unknown. */
export const APP_BUILD_DATE: string = readDefine(
  typeof __APP_BUILD_DATE__ === 'undefined' ? undefined : __APP_BUILD_DATE__,
  '',
);

export type DeployTarget = 'cloudflare' | 'docker';

export const APP_DEPLOY_TARGET: DeployTarget =
  (typeof __APP_DEPLOY_TARGET__ === 'undefined' ? undefined : __APP_DEPLOY_TARGET__) === 'docker'
    ? 'docker'
    : 'cloudflare';

export type BuildMode = 'development' | 'production';

/** Vite build mode: `development` for the dev-branch image and `pnpm dev`. */
export const APP_BUILD_MODE: BuildMode =
  import.meta.env.MODE === 'production' ? 'production' : 'development';

export const BUILD_INFO = {
  version: APP_VERSION,
  commit: APP_COMMIT,
  buildDate: APP_BUILD_DATE,
  deployTarget: APP_DEPLOY_TARGET,
  buildMode: APP_BUILD_MODE,
} as const;
