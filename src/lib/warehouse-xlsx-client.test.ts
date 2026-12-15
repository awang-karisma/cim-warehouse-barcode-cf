import { afterEach, expect, it, vi } from 'vitest';
import { ExcelWorkerSession } from './warehouse-xlsx-client';

afterEach(() => vi.unstubAllGlobals());

it('correlates worker responses and rejects pending work on close', async () => {
  class FakeWorker {
    static instance: FakeWorker;
    onmessage?: (event: MessageEvent) => void;
    onerror?: (event: ErrorEvent) => void;
    onmessageerror?: () => void;
    sent: unknown[] = [];
    terminated = false;
    constructor() { FakeWorker.instance = this; }
    postMessage(message: unknown) { this.sent.push(message); }
    terminate() { this.terminated = true; }
  }
  vi.stubGlobal('Worker', FakeWorker);
  const session = new ExcelWorkerSession();
  const first = session.request({ kind: 'sheet', sheet: 'First' });
  const second = session.request({ kind: 'headers', headerRow: 1 });
  const worker = FakeWorker.instance;
  worker.onmessage!({ data: { id: 2, ok: true, result: 'second' } } as MessageEvent);
  expect(await second).toBe('second');
  const rejection = expect(first).rejects.toMatchObject({ name: 'AbortError' });
  session.close();
  await rejection;
  expect(worker.terminated).toBe(true);
  await expect(session.request({ kind: 'headers', headerRow: 1 })).rejects.toThrow(/closed/);
});
