export const HELPER_BASE_URL = 'http://127.0.0.1:17980';

export interface HelperFailure {
  code: string;
  message: string;
  mayHaveSent: boolean;
}

export interface HelperStatus {
  version: string;
  printer: string | null;
  ready: boolean;
  busy: boolean;
  error?: HelperFailure;
}

export type HelperPrintResult =
  | { ok: true; printer: string }
  | { ok: false; code: string; mayHaveSent: boolean; message?: string };

export interface PrintHelperClient {
  status(): Promise<HelperStatus | undefined>;
  printZpl(zpl: string): Promise<HelperPrintResult>;
}

function parseFailure(value: unknown): HelperFailure | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.code !== 'string' || typeof candidate.message !== 'string' || typeof candidate.mayHaveSent !== 'boolean') return undefined;
  return { code: candidate.code, message: candidate.message, mayHaveSent: candidate.mayHaveSent };
}

function parseStatus(value: unknown): HelperStatus | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.version !== 'string' || (typeof candidate.printer !== 'string' && candidate.printer !== null) || typeof candidate.ready !== 'boolean' || typeof candidate.busy !== 'boolean') return undefined;
  const error = candidate.error === undefined ? undefined : parseFailure(candidate.error);
  if (candidate.error !== undefined && !error) return undefined;
  return { version: candidate.version, printer: candidate.printer, ready: candidate.ready, busy: candidate.busy, ...(error ? { error } : {}) };
}

export function createPrintHelperClient(
  baseUrl = HELPER_BASE_URL,
  fetchImpl: typeof fetch = fetch,
): PrintHelperClient {
  const endpoint = (path: string) => `${baseUrl}${path}`;
  return {
    async status(): Promise<HelperStatus | undefined> {
      try {
        const response = await fetchImpl(endpoint('/v1/status'));
        if (!response.ok) return undefined;
        return parseStatus(await response.json());
      } catch {
        return undefined;
      }
    },
    async printZpl(zpl: string): Promise<HelperPrintResult> {
      try {
        const response = await fetchImpl(endpoint('/v1/print'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language: 'zpl', data: zpl }),
        });
        const body = await response.json();
        if (response.ok) {
          if (body === null || typeof body !== 'object' || typeof (body as Record<string, unknown>).printer !== 'string') return { ok: false, code: 'invalid_response', mayHaveSent: true };
          return { ok: true, printer: (body as Record<string, unknown>).printer as string };
        }
        const error = body !== null && typeof body === 'object' ? parseFailure((body as Record<string, unknown>).error) : undefined;
        if (!error) return { ok: false, code: 'invalid_response', mayHaveSent: true };
        return { ok: false, code: error.code, mayHaveSent: error.mayHaveSent, message: error.message };
      } catch {
        // A lost print reply is ambiguous: the Helper may have printed the batch.
        return { ok: false, code: 'connection_lost', mayHaveSent: true };
      }
    },
  };
}
