import { barcodeExcelRows, type BarcodeQueueRow } from './barcode-queue-row';
import { openBarcodeQueue } from './barcode-queue-db';
import { discoverColumns, readExcelSheet, workbookSheetNames, type ExcelDestination, type ExcelMapping, type ExcelSheet } from './excel-import';
import { serializeStockRows, stockExcelRows, type MappedStockRow } from './warehouse-xlsx-parse';

export type ExcelSessionRequest =
  | { kind: 'open'; file: File; destination: ExcelDestination }
  | { kind: 'sheet'; sheet: string }
  | { kind: 'headers'; headerRow: number }
  | { kind: 'review'; mapping: ExcelMapping }
  | { kind: 'commit-stock'; reviewId: number }
  | { kind: 'commit-barcode'; reviewId: number; owner: string; mode: 'append' | 'replace'; expectedRevision: number };

export type ExcelPreviewRow = { row: number; value: MappedStockRow | BarcodeQueueRow };
export interface ExcelSessionResults {
  open: { sheets: string[] };
  sheet: { rowExtent: number };
  headers: { columns: { column: number; heading: string }[]; suggestions: ExcelMapping };
  review: { rowCount: number; preview: ExcelPreviewRow[]; reviewId: number };
  'commit-stock': { rows: Blob; rowCount: number };
  'commit-barcode': number;
}

/** Worker-owned workbook state; worksheet matrices never leave the worker. */
export class ExcelImportSession {
  private file: File | undefined;
  private destination: ExcelDestination | undefined;
  private names: string[] = [];
  private sheet: ExcelSheet | undefined;
  private headerRow = 0;
  private review: { id: number; mapping: ExcelMapping } | undefined;
  private nextReviewId = 1;

  async execute(request: ExcelSessionRequest): Promise<unknown> {
    switch (request.kind) {
      case 'open': {
        this.file = undefined;
        this.sheet = undefined;
        this.review = undefined;
        this.headerRow = 0;
        if (!/\.xlsx$/i.test(request.file.name)) throw new Error('Select an .xlsx workbook');
        const names = await workbookSheetNames(request.file);
        this.file = request.file;
        this.destination = request.destination;
        this.names = names;
        return { sheets: names };
      }
      case 'sheet': {
        this.sheet = undefined;
        this.review = undefined;
        this.headerRow = 0;
        if (!this.file || !this.names.includes(request.sheet)) throw new Error('Select a workbook worksheet');
        const sheet = await readExcelSheet(this.file, request.sheet);
        this.sheet = sheet;
        return { rowExtent: sheet.rowExtent };
      }
      case 'headers': {
        this.review = undefined;
        this.headerRow = 0;
        if (!this.sheet || !this.destination) throw new Error('Select a worksheet');
        const result = discoverColumns(this.sheet, request.headerRow, this.destination);
        this.headerRow = request.headerRow;
        return result;
      }
      case 'review': {
        this.review = undefined;
        if (!this.sheet || !this.destination || !this.headerRow) throw new Error('Select a header row');
        const mapping = { ...request.mapping };
        const iterator = this.destination === 'opname'
          ? stockExcelRows(this.sheet, this.headerRow, mapping)
          : barcodeExcelRows(this.sheet, this.headerRow, mapping);
        const preview: ExcelPreviewRow[] = [];
        let rowCount = 0;
        for (const entry of iterator) {
          rowCount++;
          if (preview.length < 5) preview.push(entry);
        }
        const id = this.nextReviewId++;
        this.review = { id, mapping };
        return { rowCount, preview, reviewId: id };
      }
      case 'commit-stock': {
        if (this.destination !== 'opname' || !this.sheet || !this.review || this.review.id !== request.reviewId) throw new Error('Review is no longer current');
        return serializeStockRows(this.sheet, this.headerRow, this.review.mapping);
      }
      case 'commit-barcode': {
        if (this.destination !== 'barcode' || !this.sheet || !this.review || this.review.id !== request.reviewId) throw new Error('Review is no longer current');
        const sheet = this.sheet;
        const headerRow = this.headerRow;
        const mapping = this.review.mapping;
        const values = function* () {
          for (const entry of barcodeExcelRows(sheet, headerRow, mapping)) yield entry.value;
        };
        const queue = await openBarcodeQueue(request.owner);
        try { return await queue.writeRows(values(), request.mode, request.expectedRevision); }
        finally { queue.close(); }
      }
    }
  }
}
