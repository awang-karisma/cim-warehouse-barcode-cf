import type { StockExportRow } from '../types';
import { buildExportWorkbookBlob } from './warehouse-xlsx-export';
import { ExcelImportSession, type ExcelSessionRequest } from './excel-import-session';
import { ExcelValidationError } from './excel-import';

export type ExcelSessionWorkerRequest = { id: number; request: ExcelSessionRequest };
export type ExcelSessionWorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string; diagnostic?: { sheet: string; row: number; column: number; field: string; reason: string; firstRow?: number } };

const session = new ExcelImportSession();
let sessionQueue = Promise.resolve();

async function handleSessionMessage(message: ExcelSessionWorkerRequest): Promise<void> {
  try {
    const result = await session.execute(message.request);
    self.postMessage({ id: message.id, ok: true, result } satisfies ExcelSessionWorkerResponse);
  } catch (error) {
    const diagnostic = error instanceof ExcelValidationError
      ? { sheet: error.sheet, row: error.row, column: error.column, field: error.field, reason: error.reason, firstRow: error.firstRow }
      : undefined;
    self.postMessage({ id: message.id, ok: false, error: error instanceof Error ? error.message : 'Workbook processing failed', diagnostic } satisfies ExcelSessionWorkerResponse);
  }
}

export type WarehouseXlsxWorkerRequest =
  | { kind: 'export'; rows: StockExportRow[] };

export type WarehouseXlsxWorkerResponse =
  | { ok: true; kind: 'export'; workbook: Blob }
  | { ok: false; error: string };

self.onmessage = async (event: MessageEvent<WarehouseXlsxWorkerRequest | ExcelSessionWorkerRequest>) => {
  const msg = event.data;
  if ('id' in msg) {
    sessionQueue = sessionQueue.then(() => handleSessionMessage(msg));
    return;
  }
  try {
    if (msg.kind === 'export') {
      const workbook = await buildExportWorkbookBlob(msg.rows);
      const response: WarehouseXlsxWorkerResponse = {
        ok: true,
        kind: 'export',
        workbook,
      };
      self.postMessage(response);
      return;
    }

    self.postMessage({
      ok: false,
      error: 'Unsupported workbook operation',
    } satisfies WarehouseXlsxWorkerResponse);
  } catch (err) {
    self.postMessage({
      ok: false,
      error: err instanceof Error ? err.message : 'Workbook processing failed',
    } satisfies WarehouseXlsxWorkerResponse);
  }
};
