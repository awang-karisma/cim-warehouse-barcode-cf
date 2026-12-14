export interface BuildInfo {
  version: string;
  commit: string;
  buildDate: string;
  deployTarget: 'cloudflare' | 'docker';
}
export function resolveBuildInfo(env?: NodeJS.ProcessEnv): BuildInfo;
export function buildInfoDefines(info?: BuildInfo): Record<string, string>;
