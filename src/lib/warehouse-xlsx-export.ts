import writeXlsxFile, { type Row } from 'write-excel-file/universal-single-thread';
import type { StockExportRow, StockReconciliationReportResponse } from '../types';

export const TEMPLATE_HEADERS = [
  'Nama Barang',
  'Kode',
  'Unit',
  'Kuantitas',
  'No. Seri/Produksi Aktif',
  'Merupakan No. Produksi',
  'Nomor Unik/Produksi',
  'Kuantitas Nomor Produksi',
] as const;

function optionalStringCell(value: string) {
  return value === '' ? null : { value, type: String as StringConstructor };
}

export function buildExportSheetMatrix(rows: StockExportRow[]): Row[] {
  const headerRow: Row = TEMPLATE_HEADERS.map((header) => ({
    value: header,
    type: String,
    fontWeight: 'bold' as const,
  }));

  const dataRows: Row[] = rows.map((row) => [
    { value: row[0], type: String },
    { value: row[1], type: String },
    { value: row[2], type: String },
    { value: row[3], type: Number },
    optionalStringCell(row[4]),
    optionalStringCell(row[5]),
    optionalStringCell(row[6]),
    optionalStringCell(row[7]),
  ]);

  return [headerRow, ...dataRows];
}


export const RECONCILIATION_REPORT_HEADERS = [
  'Kode',
  'Nama Barang',
  'Unit',
  'Kuantitas Diharapkan',
  'Kuantitas Fisik',
  'Status Kuantitas Fisik',
  'Kuantitas Pengiriman',
  'Status Kuantitas Pengiriman',
  'Kuantitas Rekonsiliasi',
  'Selisih',
  'Status',
  'Jenis Pelacakan',
  'Pelacakan Fisik',
  'Pelacakan Pengiriman',
  'Alokasi Akuntansi',
  'Provenance Alokasi',
  'Sumber Referensi',
  'Bukti Penerimaan',
  'Tanggal Kedaluwarsa',
  'Flag Tanggal Kedaluwarsa',
  'Penghalang Ekspor Accurate',
  'Peringatan',
] as const;

function reportCell(value: string | null): { value: string; type: StringConstructor } | null;
function reportCell(value: number): { value: number; type: NumberConstructor };
function reportCell(value: string | number | null) {
  if (value === null || value === '') return null;
  return typeof value === 'number' ? { value, type: Number } : { value, type: String };
}

export function buildReconciliationReportSheetMatrix(report: StockReconciliationReportResponse): Row[] {
  const metadata: Row[] = [
    [{ value: 'Reconciliation Report', type: String, fontWeight: 'bold' as const }],
    [{ value: 'Warehouse', type: String }, reportCell(report.metadata.warehouse_name)],
    [{ value: 'Cutoff', type: String }, reportCell(report.metadata.cutoff)],
    [{ value: 'Input source', type: String }, reportCell(report.metadata.source_filename)],
    [{ value: 'Verified revision', type: String }, reportCell(report.metadata.revision)],
    [{ value: 'Snapshot nonce', type: String }, reportCell(report.snapshot_nonce)],
    [{ value: 'Verified by', type: String }, reportCell(report.metadata.verified_by)],
    [{ value: 'Verified at', type: String }, reportCell(report.metadata.verified_at)],
    [{ value: 'Output', type: String }, { value: 'Review/report workbook; not an Accurate native import', type: String }],
    [],
  ];
  const header: Row = RECONCILIATION_REPORT_HEADERS.map((value) => ({ value, type: String, fontWeight: 'bold' as const }));
  const rows = report.rows.map((row) => [
    reportCell(row.item_code), reportCell(row.item_name), reportCell(row.unit),
    reportCell(row.expected_qty), reportCell(row.physical_qty), reportCell(row.physical_quantity_state),
    reportCell(row.dispatch_qty), reportCell(row.dispatch_quantity_state), reportCell(row.reconciled_qty),
    reportCell(row.variance), reportCell(row.quantity_status), reportCell(row.tracking_type),
    reportCell(row.physical_tracking), reportCell(row.dispatch_tracking), reportCell(row.accounting_allocations),
    reportCell(row.allocation_provenance), reportCell(row.reference_sources), reportCell(row.receipts),
    reportCell(row.expiration_dates), reportCell(row.expiration_flags), reportCell(row.blockers), reportCell(row.warnings),
  ]);
  return [...metadata, header, ...rows];
}

export async function buildReconciliationReportWorkbookBlob(report: StockReconciliationReportResponse): Promise<Blob> {
  return writeXlsxFile(buildReconciliationReportSheetMatrix(report), { sheet: 'Reconciliation Report' }).toBlob();
}

export async function buildExportWorkbookBlob(
  rows: StockExportRow[],
): Promise<Blob> {
  const matrix = buildExportSheetMatrix(rows);
  return writeXlsxFile(matrix, { sheet: 'Hasil Stok Opname' }).toBlob();
}
