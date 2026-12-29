import { nativeCompanyName, parseNativeSnapshot, type NativeSnapshotRow } from './native-stock-report';
import { parseNativeTracking, type NativeTrackingReport } from './native-tracking-report';
import { reviewNativeReference, type NativeReferenceComparison } from './native-report-review';
import { barcodeExcelRows, type BarcodeQueueRow } from './barcode-queue-row';
import { openBarcodeQueue } from './barcode-queue-db';
import { cellText, discoverColumns, readExcelSheet, workbookSheetNames, type ExcelDestination, type ExcelMapping, type ExcelSheet } from './excel-import';
import { serializeStockRows, stockExcelRows, type MappedStockRow } from './warehouse-xlsx-parse';

export type ExcelSessionRequest =
  | { kind: 'open'; file: File; destination: ExcelDestination }
  | { kind: 'sheet'; sheet: string }
  | { kind: 'headers'; headerRow: number }
  | { kind: 'review'; mapping: ExcelMapping }
  | { kind: 'native-review'; warehouse: string; cutoff: string; combinedColumn?: number; reference?: File; referenceItemCodes?: Record<number, string> }
  | { kind: 'commit-stock'; reviewId: number }
  | { kind: 'commit-barcode'; reviewId: number; owner: string; mode: 'append' | 'replace'; expectedRevision: number };

export type ExcelPreviewRow = { row: number; value: MappedStockRow | BarcodeQueueRow };
export interface ExcelSessionResults {
  open: { sheets: string[] };
  sheet: { rowExtent: number; native?: { warehouses: string[]; combinedColumns: { column: number; warehouse: string }[] } };
  headers: { columns: { column: number; heading: string }[]; suggestions: ExcelMapping };
  review: { rowCount: number; preview: ExcelPreviewRow[]; reviewId: number };
  'native-review': { rowCount: number; rows: NativeSnapshotRow[]; comparisons: NativeReferenceComparison[]; warning: string | null; reviewId: number };
  'commit-stock': { rows: Blob; rowCount: number; companyName?: string };
  'commit-barcode': number;
}

/** Worker-owned workbook state; worksheet matrices never leave the worker. */
export class ExcelImportSession {
  private file: File | undefined;
  private destination: ExcelDestination | undefined;
  private names: string[] = [];
  private sheet: ExcelSheet | undefined;
  private headerRow = 0;
  private review: { id: number; mapping: ExcelMapping } | { id: number; rows: NativeSnapshotRow[]; references: Array<{ report: NativeTrackingReport; sourceFilename: string; identitySource: string }> } | undefined;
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
        const native = this.destination === 'opname' && (sheet.rows[1] ?? []).some((cell) => cellText(cell).trim() === 'Kuantitas Barang per Gudang');
        if (!native) return { rowExtent: sheet.rowExtent };
        const headers = sheet.rows[4] ?? [];
        const subheaders = sheet.rows[5] ?? [];
        const warehouses = headers.flatMap((cell, index) => {
          const name = cellText(cell).trim();
          return name && !/^total\b/i.test(name) && cellText(subheaders[index]).trim() === 'Kuantitas' ? [name] : [];
        });
        const combinedColumns: { column: number; warehouse: string }[] = [];
        let heading = '';
        for (let column = 0; column < subheaders.length; column++) {
          heading = cellText(headers[column]).trim() || heading;
          if (heading && !/^total\b/i.test(heading) && /^multi unit$/i.test(cellText(subheaders[column]).trim())) {
            combinedColumns.push({ column: column + 1, warehouse: heading });
            warehouses.push(heading);
          }
        }
        return { rowExtent: sheet.rowExtent, native: { warehouses: [...new Set(warehouses)], combinedColumns } };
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
      case 'native-review': {
        this.review = undefined;
        if (this.destination !== 'opname' || !this.sheet) throw new Error('Select a Snapshot worksheet');
        const { rows } = parseNativeSnapshot(this.sheet, request.warehouse, request.cutoff, request.combinedColumn);
        let references: Array<{ report: NativeTrackingReport; sourceFilename: string; identitySource: string }> = [];
        let warning: string | null = null;
        if (request.reference) {
          try {
            if (!/\.xlsx$/i.test(request.reference.name)) throw new Error('Select an .xlsx Tracking Reference');
            const names = await workbookSheetNames(request.reference);
            const reports = parseNativeTracking(await readExcelSheet(request.reference, names[0]), request.warehouse, request.cutoff);
            references = reports.map((report) => {
              const mappedCode = request.referenceItemCodes?.[report.groupRow]?.trim();
              let identitySource = 'report';
              if (mappedCode) {
                if (report.itemCode && report.itemCode !== mappedCode) throw new Error('The supplied item code conflicts with the report code');
                const matched = rows.find((row) => row.item_code === mappedCode);
                if (!matched) throw new Error('The supplied item code is not in the Snapshot');
                if (!report.itemCode) identitySource = 'manual';
                report.itemCode = matched.item_code;
              }
              if (report.itemName.length > 240 || report.entries.length > 20000 || report.entries.some((entry) => [...entry.identifier].length > 240)) throw new Error('Tracking Reference exceeds supported limits');
              return { report, sourceFilename: request.reference!.name, identitySource };
            });
          } catch (error) {
            references = [];
            warning = error instanceof Error ? error.message : 'Unable to read Tracking Reference';
          }
        }
        const id = this.nextReviewId++;
        this.review = { id, rows, references };
        return { rowCount: rows.length, rows, comparisons: reviewNativeReference(rows, references), warning, reviewId: id };
      }
      case 'commit-stock': {
        if (this.destination !== 'opname' || !this.sheet || !this.review || this.review.id !== request.reviewId) throw new Error('Review is no longer current');
        if ('mapping' in this.review) return serializeStockRows(this.sheet, this.headerRow, this.review.mapping);
        const lines = this.review.rows.map((row) => JSON.stringify({ item_code: row.item_code, item_name: row.item_name, unit: row.unit, expected_qty: row.expected_qty, snapshot_tracking_type: row.trackingType, snapshot_expiration_required: row.expirationRequired === null ? '' : row.expirationRequired ? '1' : '0' }) + '\n');
        for (const { report, sourceFilename, identitySource } of this.review.references) {
          lines.push(JSON.stringify({ kind: 'reference', source_filename: sourceFilename, item_code: report.itemCode ?? '', item_name: report.itemName, identity_source: identitySource, source_group_row: String(report.groupRow), source_warehouse: report.warehouse ?? '', source_cutoff: report.cutoff ?? '', source_unit: '' }) + '\n');
          for (const entry of report.entries) lines.push(JSON.stringify({ kind: 'reference_entry', identifier: entry.identifier, quantity: entry.quantity, expiration_date: entry.expirationDate ?? '', source_row: String(entry.row) }) + '\n');
        }
        const companyName = nativeCompanyName(this.sheet);
        return { rows: new Blob(lines, { type: 'application/x-ndjson' }), rowCount: this.review.rows.length, ...(companyName ? { companyName } : {}) };
      }
      case 'commit-barcode': {
        if (this.destination !== 'barcode' || !this.sheet || !this.review || this.review.id !== request.reviewId || !('mapping' in this.review)) throw new Error('Review is no longer current');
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
