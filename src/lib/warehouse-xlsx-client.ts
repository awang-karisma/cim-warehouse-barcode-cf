import type { StockExportRow } from '../types';
import type {
  WarehouseXlsxWorkerRequest,
  WarehouseXlsxWorkerResponse,
} from './warehouse-xlsx.worker';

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

export async function parseWarehouseXlsxInWorker(
  file: File,
  signal?: AbortSignal,
): Promise<{ rows: Blob; rowCount: number }> {
  const res = await runWorkerTask<
    Extract<WarehouseXlsxWorkerResponse, { ok: true; kind: 'import' }>
  >({ kind: 'import', file }, signal);
  return { rows: res.rows, rowCount: res.rowCount };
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
