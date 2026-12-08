import {
  InvalidInputError,
  InvalidSpreadsheetError,
  readSheet,
  SheetNotFoundError,
} from 'read-excel-file/universal-single-thread';
import {
  codePointLength,
  formatStockQuantity,
  parseStockQuantity,
  stockCodeKey,
} from './stock-quantity';

export const MAX_WAREHOUSE_XLSX_BYTES = 8 * 1024 * 1024;
export const MAX_WAREHOUSE_ROWS = 20_000;

const EXPECTED_HEADERS = [
  'No.',
  'Nama Barang',
  'Kode Barang',
  'Kuantitas',
  'Nilai Satuan',
  'Stok dapat dijual',
] as const;

type TaggedNumber = { raw: string };
type RawSheetCell = string | number | boolean | Date | TaggedNumber | null | undefined;

function rawCellText(cell: RawSheetCell): string {
  if (cell === null || cell === undefined) {
    return '';
  }
  if (typeof cell === 'object' && 'raw' in cell && typeof cell.raw === 'string') {
    return cell.raw;
  }
  if (cell instanceof Date) {
    return cell.toISOString();
  }
  return String(cell);
}

function isBlankRow(cells: RawSheetCell[]): boolean {
  for (const cell of cells) {
    if (rawCellText(cell).trim() !== '') {
      return false;
    }
  }
  return true;
}

function matchesHeaders(headerRow: RawSheetCell[]): boolean {
  if (headerRow.length < EXPECTED_HEADERS.length) {
    return false;
  }
  for (let i = 0; i < EXPECTED_HEADERS.length; i++) {
    if (rawCellText(headerRow[i]).trim() !== EXPECTED_HEADERS[i]) {
      return false;
    }
  }
  return true;
}

export interface ParsedWorkbookResult {
  rows: Blob;
  rowCount: number;
}

export async function parseWarehouseWorkbook(
  input: Blob | ArrayBuffer | Uint8Array,
): Promise<ParsedWorkbookResult> {
  const byteSize = input instanceof Blob ? input.size : input.byteLength;
  if (byteSize > MAX_WAREHOUSE_XLSX_BYTES) {
    throw new Error('workbook exceeds 8 MiB compressed limit');
  }

  let sheetRows: RawSheetCell[][];
  try {
    sheetRows = (await readSheet(input as Blob | ArrayBuffer, 'Daftar Gudang', {
      trim: false,
      parseNumber: (raw: string): TaggedNumber => ({ raw }),
      validateRawCell(cell) {
        if (cell.row < 2) {
          return;
        }
        if (
          cell.column === 2 ||
          cell.column === 3 ||
          cell.column === 5 ||
          cell.column === 6
        ) {
          if (cell.hasFormula) {
            throw new Error(
              `row ${cell.row}: formulas are not allowed in required cells`,
            );
          }
          if (
            cell.column === 3 &&
            cell.hasValue &&
            cell.type !== 's' &&
            cell.type !== 'inlineStr'
          ) {
            throw new Error(`row ${cell.row} column C: Kode Barang must be text`);
          }
        }
      },
    })) as unknown as RawSheetCell[][];
  } catch (err) {
    if (err instanceof SheetNotFoundError) {
      throw new Error('read sheet Daftar Gudang: sheet not found');
    }
    if (err instanceof InvalidInputError) {
      if (err.message.includes('UNZIP_SIZE_LIMIT_EXCEEDED')) {
        throw new Error('Workbook exceeds 64 MiB decompressed limit');
      }
      throw new Error(`open workbook: ${err.message}`);
    }
    if (err instanceof InvalidSpreadsheetError) {
      throw new Error(`read workbook rows: ${err.message}`);
    }
    throw err instanceof Error ? err : new Error('Failed to parse workbook');
  }

  if (sheetRows.length === 0) {
    throw new Error('sheet Daftar Gudang is empty');
  }

  if (!matchesHeaders(sheetRows[0])) {
    throw new Error(
      'Export Daftar Gudang using the smallest-unit setting (Nilai Satuan required)',
    );
  }

  const seen = new Map<string, number>();
  const ndjsonLines: string[] = [];
  let rowCount = 0;

  for (let i = 1; i < sheetRows.length; i++) {
    const sheetRow = i + 1;
    const cells = sheetRows[i];
    if (isBlankRow(cells)) {
      continue;
    }
    if (rowCount >= MAX_WAREHOUSE_ROWS) {
      throw new Error(`row ${sheetRow} exceeds 20,000 item rows`);
    }

    const name = rawCellText(cells[1]);
    const code = rawCellText(cells[2]);
    const unit = rawCellText(cells[4]);
    const expectedText = rawCellText(cells[5]);

    if (!name.trim()) {
      throw new Error(`row ${sheetRow} column B: Nama Barang is required`);
    }
    if (!code.trim()) {
      throw new Error(`row ${sheetRow} column C: Kode Barang is required`);
    }
    if (!unit.trim()) {
      throw new Error(`row ${sheetRow} column E: Nilai Satuan is required`);
    }
    if (!expectedText.trim()) {
      throw new Error(`row ${sheetRow} column F: Stok dapat dijual is required`);
    }

    if (codePointLength(name.trim()) > 240) {
      throw new Error(
        `row ${sheetRow} column B: Nama Barang exceeds 240 characters`,
      );
    }
    if (codePointLength(code.trim()) > 30) {
      throw new Error(
        `row ${sheetRow} column C: Kode Barang exceeds 30 characters`,
      );
    }
    if (codePointLength(unit.trim()) > 7) {
      throw new Error(
        `row ${sheetRow} column E: Nilai Satuan exceeds 7 characters`,
      );
    }

    let expectedMicros: bigint;
    try {
      expectedMicros = parseStockQuantity(expectedText);
    } catch (err) {
      throw new Error(
        `row ${sheetRow} column F: invalid Stok dapat dijual: ${
          err instanceof Error ? err.message : 'invalid quantity'
        }`,
      );
    }

    const key = stockCodeKey(code);
    const firstRow = seen.get(key);
    if (firstRow !== undefined) {
      throw new Error(
        `row ${sheetRow} column C: duplicate Kode Barang (first appears on row ${firstRow})`,
      );
    }
    seen.set(key, sheetRow);

    ndjsonLines.push(
      `${JSON.stringify({
        item_code: code,
        item_name: name,
        unit,
        expected_qty: formatStockQuantity(expectedMicros),
      })}\n`,
    );
    rowCount++;
  }

  if (rowCount === 0) {
    throw new Error('sheet Daftar Gudang has no items');
  }

  return {
    rows: new Blob(ndjsonLines, { type: 'application/x-ndjson' }),
    rowCount,
  };
}
