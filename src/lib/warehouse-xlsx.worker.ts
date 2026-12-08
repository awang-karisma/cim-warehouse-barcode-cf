import type { StockExportRow } from '../types';
import { buildExportWorkbookBlob } from './warehouse-xlsx-export';
import { parseWarehouseWorkbook } from './warehouse-xlsx-parse';

export type WarehouseXlsxWorkerRequest =
  | { kind: 'import'; file: File }
  | { kind: 'export'; rows: StockExportRow[] };

export type WarehouseXlsxWorkerResponse =
  | { ok: true; kind: 'import'; rows: Blob; rowCount: number }
  | { ok: true; kind: 'export'; workbook: Blob }
  | { ok: false; error: string };

self.onmessage = async (event: MessageEvent<WarehouseXlsxWorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.kind === 'import') {
      const result = await parseWarehouseWorkbook(msg.file);
      const response: WarehouseXlsxWorkerResponse = {
        ok: true,
        kind: 'import',
        rows: result.rows,
        rowCount: result.rowCount,
      };
      self.postMessage(response);
      return;
    }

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
