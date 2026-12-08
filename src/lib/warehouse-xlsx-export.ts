import writeXlsxFile, { type Row } from 'write-excel-file/universal-single-thread';
import type { StockExportRow } from '../types';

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

export async function buildExportWorkbookBlob(
  rows: StockExportRow[],
): Promise<Blob> {
  const matrix = buildExportSheetMatrix(rows);
  return writeXlsxFile(matrix, { sheet: 'Hasil Stok Opname' }).toBlob();
}
