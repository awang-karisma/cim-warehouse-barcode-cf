import type { StockExportRow } from '../types';
import type {
  WarehouseXlsxWorkerRequest,
  WarehouseXlsxWorkerResponse,
} from './warehouse-xlsx.worker';
import type { ExcelSessionRequest, ExcelSessionResults } from './excel-import-session';
import type { ExcelSessionWorkerRequest, ExcelSessionWorkerResponse } from './warehouse-xlsx.worker';

export class ExcelWorkerError extends Error {
  constructor(message: string, public readonly diagnostic?: Extract<ExcelSessionWorkerResponse, { ok: false }>['diagnostic']) {
    super(message);
  }
}

export class ExcelWorkerSession {
  private readonly worker = new Worker(new URL('./warehouse-xlsx.worker.ts', import.meta.url), { type: 'module' });
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (reason: Error) => void }>();
  private nextId = 1;
  private closed = false;

  constructor() {
    this.worker.onmessage = (event: MessageEvent<ExcelSessionWorkerResponse>) => {
      const response = event.data;
      const pending = this.pending.get(response.id);
      if (!pending) return;
      this.pending.delete(response.id);
      if (response.ok) pending.resolve(response.result);
      else pending.reject(new ExcelWorkerError(response.error, response.diagnostic));
    };
    this.worker.onerror = (event) => this.close(new Error(event.message || 'Workbook worker failed'));
    this.worker.onmessageerror = () => this.close(new Error('Workbook worker message decoding failed'));
  }

  request<K extends ExcelSessionRequest['kind']>(request: Extract<ExcelSessionRequest, { kind: K }>): Promise<ExcelSessionResults[K]> {
    if (this.closed) return Promise.reject(new Error('Workbook session is closed'));
    const id = this.nextId++;
    const { promise, resolve, reject } = Promise.withResolvers<unknown>();
    this.pending.set(id, { resolve, reject });
    try { this.worker.postMessage({ id, request } satisfies ExcelSessionWorkerRequest); }
    catch (error) {
      this.pending.delete(id);
      reject(error instanceof Error ? error : new Error('Workbook worker request failed'));
    }
    // Worker responses are paired with their request IDs by this client.
    return promise as Promise<ExcelSessionResults[K]>;
  }

  close(reason: Error = new DOMException('Aborted', 'AbortError')): void {
    if (this.closed) return;
    this.closed = true;
    this.worker.terminate();
    for (const pending of this.pending.values()) pending.reject(reason);
    this.pending.clear();
  }
}

function runWorkerTask<T extends WarehouseXlsxWorkerResponse>(
  payload: WarehouseXlsxWorkerRequest,
  signal?: AbortSignal,
): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>();

  if (signal?.aborted) {
    reject(new DOMException('Aborted', 'AbortError'));
    return promise;
  }

  const worker = new Worker(
    new URL('./warehouse-xlsx.worker.ts', import.meta.url),
    { type: 'module' },
  );

  let settled = false;
  const cleanup = () => {
    signal?.removeEventListener('abort', onAbort);
    worker.terminate();
  };

  const onAbort = () => {
    if (settled) return;
    settled = true;
    cleanup();
    reject(new DOMException('Aborted', 'AbortError'));
  };

  signal?.addEventListener('abort', onAbort, { once: true });

  worker.onmessage = (event: MessageEvent<WarehouseXlsxWorkerResponse>) => {
    if (settled) return;
    settled = true;
    cleanup();
    const data = event.data;
    if (!data.ok) {
      reject(new Error(data.error));
      return;
    }
    resolve(data as T);
  };

  worker.onerror = (event) => {
    if (settled) return;
    settled = true;
    cleanup();
    reject(new Error(event.message || 'Workbook worker failed'));
  };

  worker.onmessageerror = () => {
    if (settled) return;
    settled = true;
    cleanup();
    reject(new Error('Workbook worker message decoding failed'));
  };

  worker.postMessage(payload);
  return promise;
}

export async function generateExportXlsxInWorker(
  rows: StockExportRow[],
  signal?: AbortSignal,
): Promise<Blob> {
  const res = await runWorkerTask<
    Extract<WarehouseXlsxWorkerResponse, { ok: true; kind: 'export' }>
  >({ kind: 'export', rows }, signal);
  return res.workbook;
}
