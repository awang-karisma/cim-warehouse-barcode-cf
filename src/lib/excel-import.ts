import readXlsxFile, { InvalidInputError, readSheet, SheetNotFoundError } from 'read-excel-file/universal-single-thread';

export type ExcelDestination = 'opname' | 'barcode';
export type ExcelField = 'item_code' | 'item_name' | 'unit' | 'expected_qty' | 'quantity';
export type ExcelMapping = Partial<Record<ExcelField, number>> & { combinedUnit?: boolean };
export type ExcelCell = string | number | boolean | Date | { raw: string } | null | undefined;
export interface ExcelSheet {
  name: string;
  rows: ExcelCell[][];
  formulas: Set<string>;
  nonText: Set<string>;
  rowExtent: number;
}
export interface ExcelFieldDescriptor {
  id: ExcelField;
  required: boolean;
  aliases: readonly string[];
}

const codeAliases = ['Kode Barang', 'Item Code', 'SKU'];
const nameAliases = ['Nama Barang', 'Item Name'];
export const excelFields: Record<ExcelDestination, readonly ExcelFieldDescriptor[]> = {
  opname: [
    { id: 'item_code', required: true, aliases: codeAliases },
    { id: 'item_name', required: true, aliases: nameAliases },
    { id: 'unit', required: true, aliases: ['Nilai Satuan', 'Satuan Barang', 'Satuan', 'Unit'] },
    { id: 'expected_qty', required: true, aliases: ['Kuantitas', 'Stok Sistem', 'Expected Stock', 'Expected Quantity', 'Available Stock'] },
  ],
  barcode: [
    { id: 'item_code', required: true, aliases: [...codeAliases, 'Barcode', 'Kode Barcode'] },
    { id: 'item_name', required: true, aliases: nameAliases },
    { id: 'quantity', required: false, aliases: ['Kuantitas', 'Qty', 'Quantity', 'Jumlah'] },
    { id: 'unit', required: false, aliases: ['Satuan Barang', 'Satuan', 'Unit', 'UOM', 'Nilai Satuan'] },
  ],
};

export function cellText(cell: ExcelCell): string {
  if (cell == null) return '';
  if (cell instanceof Date) return cell.toISOString();
  if (typeof cell === 'object') return cell.raw;
  return String(cell);
}

export function columnLetters(column: number): string {
  let result = '';
  while (column > 0) {
    column--;
    result = String.fromCharCode(65 + column % 26) + result;
    column = Math.floor(column / 26);
  }
  return result;
}

export function cellKey(row: number, column: number): string {
  return `${row}:${column}`;
}

type WorkbookInput = Blob | ArrayBuffer | Uint8Array;
function checkSize(input: WorkbookInput): void {
  const size = input instanceof Blob ? input.size : input.byteLength;
  if (!size || size > 8 * 1024 * 1024) throw new Error(size ? 'Workbook exceeds 8 MiB compressed limit' : 'Workbook is empty');
}
function readError(error: unknown): never {
  if (error instanceof InvalidInputError && error.message.includes('UNZIP_SIZE_LIMIT_EXCEEDED')) throw new Error('Workbook exceeds 64 MiB decompressed limit');
  throw new Error(`Unable to read workbook: ${error instanceof Error ? error.message : 'invalid workbook'}`);
}

export async function workbookSheetNames(input: WorkbookInput): Promise<string[]> {
  checkSize(input);
  try {
    await readSheet(input as Blob | ArrayBuffer, Number.MAX_SAFE_INTEGER);
  } catch (error) {
    if (error instanceof SheetNotFoundError) {
      const sheets = 'sheets' in error ? error.sheets : undefined;
      if (Array.isArray(sheets) && sheets.every((name) => typeof name === 'string')) {
        if (!sheets.length) throw new Error('Workbook has no worksheets');
        return sheets;
      }
      try {
        const result = await readXlsxFile(input as Blob | ArrayBuffer);
        const names = result.map((sheet) => sheet.sheet);
        if (!names.length) throw new Error('Workbook has no worksheets');
        return names;
      } catch (fallbackError) { return readError(fallbackError); }
    }
    return readError(error);
  }
  throw new Error('Unable to inspect workbook worksheets');
}

export async function readExcelSheet(input: WorkbookInput, name: string): Promise<ExcelSheet> {
  checkSize(input);
  const formulas = new Set<string>();
  const nonText = new Set<string>();
  let rowExtent = 0;
  try {
    const rows = await readSheet(input as Blob | ArrayBuffer, name, {
      trim: false,
      parseNumber: (raw: string) => ({ raw }),
      validateRawCell(cell) {
        const key = cellKey(cell.row, cell.column);
        if (cell.hasFormula) { formulas.add(key); rowExtent = Math.max(rowExtent, cell.row); }
        if (cell.hasValue && cell.type !== 's' && cell.type !== 'inlineStr') nonText.add(key);
      },
    }) as unknown as ExcelCell[][];
    rowExtent = Math.max(rowExtent, rows.length);
    if (!rowExtent) throw new Error(`Worksheet ${name} is empty`);
    return { name, rows, formulas, nonText, rowExtent };
  } catch (error) { return readError(error); }
}

const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');
export function discoverColumns(sheet: ExcelSheet, headerRow: number, destination: ExcelDestination): { columns: { column: number; heading: string }[]; suggestions: ExcelMapping } {
  if (!Number.isSafeInteger(headerRow) || headerRow < 1 || headerRow > sheet.rowExtent) throw new Error('Header row is outside the worksheet');
  const header = sheet.rows[headerRow - 1] ?? [];
  if (!header.some((cell) => cellText(cell).trim())) throw new Error('Header row is blank');
  const used = new Set<number>();
  for (let index = headerRow - 1; index < sheet.rows.length; index++) {
    sheet.rows[index].forEach((cell, i) => { if (cellText(cell).trim()) used.add(i + 1); });
  }
  for (const key of sheet.formulas) {
    const [row, column] = key.split(':').map(Number);
    if (row >= headerRow) used.add(column);
  }
  const columns = [...used].sort((a, b) => a - b).map((column) => ({ column, heading: cellText(header[column - 1]).trim() }));
  const fields = excelFields[destination];
  const matches = fields.map((field) => columns.filter(({ heading }) => heading && field.aliases.some((alias) => normalize(alias) === normalize(heading))));
  const suggestions: ExcelMapping = {};
  fields.forEach((field, i) => {
    if (matches[i].length === 1 && matches.filter((list) => list.some((match) => match.column === matches[i][0].column)).length === 1) suggestions[field.id] = matches[i][0].column;
  });
  if (destination === 'opname') {
    const combined = columns.filter(({ heading }) => normalize(heading) === 'multi unit');
    if (combined.length === 1) {
      suggestions.expected_qty = combined[0].column;
      suggestions.combinedUnit = true;
      delete suggestions.unit;
    }
  }
  return { columns, suggestions };
}

export class ExcelValidationError extends Error {
  constructor(
    public readonly sheet: string,
    public readonly row: number,
    public readonly column: number,
    public readonly field: ExcelField,
    public readonly reason: string,
    public readonly firstRow?: number,
  ) {
    super(`${sheet}: row ${row} column ${columnLetters(column)} (${field}): ${reason}`);
  }
}

export function* mappedRows(sheet: ExcelSheet, headerRow: number, mapping: ExcelMapping, destination: ExcelDestination): Generator<{ row: number; cells: ExcelCell[] }> {
  const { columns } = discoverColumns(sheet, headerRow, destination);
  const available = new Set(columns.map(({ column }) => column));
  const seen = new Set<number>();
  for (const field of excelFields[destination]) {
    if (destination === 'opname' && mapping.combinedUnit && field.id === 'unit') continue;
    const column = mapping[field.id];
    if (column === undefined) {
      if (field.required) throw new Error(`Missing mapping for ${field.id}`);
    } else if (!Number.isSafeInteger(column) || !available.has(column) || seen.has(column)) {
      throw new Error(`Invalid or duplicate mapping for ${field.id}`);
    } else {
      seen.add(column);
    }
  }
  for (let row = headerRow + 1; row <= sheet.rowExtent; row++) {
    const cells = sheet.rows[row - 1] ?? [];
    // A stock sheet can contain a separate lookup table beside the item list.
    let hasData = destination === 'barcode' && cells.some((cell) => cellText(cell).trim());
    for (const column of seen) {
      if (hasData || cellText(cells[column - 1]).trim() || sheet.formulas.has(cellKey(row, column))) {
        hasData = true;
        break;
      }
    }
    if (!hasData) continue;
    yield { row, cells };
  }
}

export function assertNoMappedFormula(sheet: ExcelSheet, row: number, column: number | undefined, field: ExcelField): void {
  if (column !== undefined && sheet.formulas.has(cellKey(row, column))) {
    throw new ExcelValidationError(sheet.name, row, column, field, 'Formula not allowed; use Paste Values');
  }
}
