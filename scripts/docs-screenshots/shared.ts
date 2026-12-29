// Helpers shared by the docs screenshot scripts (capture.ts, seed-app.ts,
// accurate.ts, accurate-seed.ts) and scripts/docs-build.ts. Import-free apart
// from Node built-ins, so a failing capture module never takes this down too.

/** Browser viewport of every capture: app and Accurate, full-screen images. */
export const VIEWPORT = { width: 1280, height: 800 } as const;

/** First line of an error message: Playwright errors carry a long call log. */
export function firstLine(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).split('\n')[0].trim();
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** An in-memory workbook for Playwright's `setInputFiles` / `FileChooser.setFiles`. */
export interface XlsxFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

export function xlsxFile(name: string, bytes: Uint8Array): XlsxFile {
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(bytes) };
}

/** True inside GitHub Actions, where warnings become workflow annotations. */
export const inGitHubActions = process.env.GITHUB_ACTIONS === 'true';

/** Prints a warning; in GitHub Actions as a "Docs screenshots" annotation. */
export function warn(message: string) {
  if (!inGitHubActions) return console.warn(`warning: ${message}`);
  const escaped = message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  console.warn(`::warning title=Docs screenshots::${escaped}`);
}
