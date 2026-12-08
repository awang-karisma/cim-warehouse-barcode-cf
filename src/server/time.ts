import 'server-only';

const SQLITE_TIMESTAMP_RE = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/;

export function toUtcRfc3339(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const sqliteMatch = SQLITE_TIMESTAMP_RE.exec(trimmed);
  if (sqliteMatch) {
    return `${sqliteMatch[1]}T${sqliteMatch[2]}Z`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }
  return parsed.toISOString().replace(/\.000Z$/, 'Z');
}
