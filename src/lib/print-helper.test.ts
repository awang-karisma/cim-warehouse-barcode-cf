import { describe, expect, it, vi } from 'vitest';
import { createBarcodePrintClient } from './barcode-print-client';
import { createPrintHelperClient, type HelperStatus } from './print-helper';

const ready: HelperStatus = { version: '0.1.0', printer: 'KASSEN E4602', ready: true, busy: false };
const failureCodes = [
  'printer_not_found',
  'out_of_paper',
  'cover_open',
  'paused',
  'printer_not_answering',
  'interrupted',
  'invalid_request',
  'unsupported_language',
  'request_too_large',
  'address_not_allowed',
] as const;

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('print Helper HTTP adapter', () => {
  it('uses the versioned status and print endpoints with the expected payload', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response(ready))
      .mockResolvedValueOnce(response({ printer: 'KASSEN E4602' }));
    const helper = createPrintHelperClient('http://127.0.0.1:17980', fetchImpl);
    await expect(helper.status()).resolves.toEqual(ready);
    await expect(helper.printZpl('^XA^CI28^XZ')).resolves.toEqual({ ok: true, printer: 'KASSEN E4602' });
    expect(fetchImpl).toHaveBeenNthCalledWith(1, 'http://127.0.0.1:17980/v1/status');
    expect(fetchImpl).toHaveBeenNthCalledWith(2, 'http://127.0.0.1:17980/v1/print', expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'zpl', data: '^XA^CI28^XZ' }),
    }));
  });

  it.each(failureCodes)('preserves the %s code, message, and mayHaveSent flag', async (code) => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ error: { code, message: `message for ${code}`, mayHaveSent: code === 'interrupted' } }, code === 'interrupted' ? 502 : 503));
    const result = await createPrintHelperClient('http://127.0.0.1:17980', fetchImpl).printZpl('^XA^XZ');
    expect(result).toEqual({ ok: false, code, message: `message for ${code}`, mayHaveSent: code === 'interrupted' });
  });


  it('rejects malformed status JSON instead of treating it as ready', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ version: '0.1.0', printer: 'KASSEN E4602', ready: false, busy: false }));
    const helper = createPrintHelperClient('http://127.0.0.1:17980', fetchImpl);
    await expect(helper.status()).resolves.toMatchObject({ ready: false, busy: false });
    const result = await createBarcodePrintClient(helper).status();
    expect(result).toMatchObject({ ok: false, error: { kind: 'unavailable', mayHaveSent: false } });
  });
  it('treats a lost print response as possibly sent and never retries it', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('network lost'));
    const helper = createPrintHelperClient('http://127.0.0.1:17980', fetchImpl);
    const first = await helper.printZpl('^XA^CI28^XZ');
    expect(first).toEqual({ ok: false, code: 'connection_lost', mayHaveSent: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('maps status failure codes to user-facing client errors without posting', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ ...ready, ready: false, error: { code: 'cover_open', message: 'cover is open', mayHaveSent: false } }));
    const client = createBarcodePrintClient(createPrintHelperClient('http://127.0.0.1:17980', fetchImpl));
    const result = await client.status();
    expect(result).toMatchObject({ ok: false, error: { kind: 'cover-open', code: 'cover_open', message: 'cover is open', mayHaveSent: false } });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('keeps interrupted and lost-connection results non-retryable', async () => {
    for (const result of [
      { ok: false as const, code: 'interrupted', message: 'interrupted', mayHaveSent: true },
      { ok: false as const, code: 'connection_lost', mayHaveSent: true },
    ]) {
      const helper = { status: async () => ready, printZpl: async () => result };
      const clientResult = await createBarcodePrintClient(helper).print({
        widthMm: 10, heightMm: 10, dpi: 203, mediaTracking: 'continuous', labels: [],
      });
      expect(clientResult).toMatchObject({ ok: false, error: { mayHaveSent: true } });
    }
  });
});
