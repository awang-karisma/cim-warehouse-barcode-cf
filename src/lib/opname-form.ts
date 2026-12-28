import { readSheet } from 'read-excel-file/universal-single-thread'
import writeXlsxFile, { type Cell, type Feature, type Row } from 'write-excel-file/universal-single-thread'
import { formProtection } from './form-protection'

export type StokOpnameTrackingType = 'unknown' | 'none' | 'lot' | 'serial'

export interface StokOpnameFormIdentity {
  sessionId: string
  revision: number
  itemCodes: string[]
  signature: string
  issuedAt?: string
  snapshotNonce?: string
}

export interface StokOpnameFormRow {
  no?: number
  /** Excel row the parser read this item from. */
  sourceRow?: number
  itemName: string
  itemCode: string
  brand?: string
  quantity?: string | number
  expectedQty?: string | number
  unit: string
  physicalQty: string | number | null
  status: string
  expiredDate?: string
  expirationDate?: string
  lot?: string
  keterangan?: string
  catatan?: string
  notes?: string
  operatorNotes?: string
  trackingType?: StokOpnameTrackingType
}

export interface StokOpnameFormWorkbook {
  companyName: string
  sessionDate: string
  rows: StokOpnameFormRow[]
  identity: StokOpnameFormIdentity
  brands?: ReadonlyArray<{ itemCode: string; brand: string }>
}

export interface ParsedStokOpnameFormWorkbook {
  companyName: string
  sessionDate: string
  rows: StokOpnameFormRow[]
  identity: StokOpnameFormIdentity
}

export const STOK_OPNAME_FORM_HEADERS = [
  'No.',
  'Nama Barang',
  'Kode Barang',
  'Merk Barang',
  'Kuantitas',
  'Satuan',
  'Fisik',
  'Sesuai/Tidak Sesuai',
  'Expired Date',
  'No. Lot',
  'Keterangan',
  'Catatan',
] as const

/** Sheet holding the carried-forward brand lookup, as in the November workbook. */
export const BRAND_SHEET = 'Merek Barang'

const HEADER_ROW = 3
const DATA_ROW = HEADER_ROW + 1

type RawCell = string | number | boolean | Date | null | undefined

function text(value: RawCell): string {
  if (value == null) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value)
}

function stringCell(value: string | number | null | undefined): { value: string; type: StringConstructor } | null {
  const result = value == null ? '' : String(value)
  return result === '' ? null : { value: result, type: String }
}

function editableCell(value: string | number | null | undefined, wrap = false): { value: string; type: StringConstructor; fontSize: number; wrap?: boolean } {
  return { value: value == null ? '' : String(value), type: String, fontSize: 11, ...(wrap ? { wrap: true } : {}) }
}
function lockedCell(cell: Cell): Cell {
  if (!cell || typeof cell !== 'object' || cell instanceof Date) return cell
  return { ...cell, format: '@' } as Cell
}

function formulaCell(formula: string): { value: string; type: 'Formula' } {
  return { value: formula, type: 'Formula' }
}

function identityRows(identity: StokOpnameFormIdentity): Row[] {
  const rows: Row[] = [
    [{ value: 'Field', type: String }, { value: 'Value', type: String }],
    [stringCell('sessionId'), stringCell(identity.sessionId)],
    [stringCell('revision'), { value: identity.revision, type: Number }],
    [stringCell('itemCodes'), stringCell(JSON.stringify(identity.itemCodes))],
    [stringCell('signature'), stringCell(identity.signature)],
  ]
  if (identity.issuedAt !== undefined) rows.push([stringCell('issuedAt'), stringCell(identity.issuedAt)])
  if (identity.snapshotNonce !== undefined) rows.push([stringCell('snapshotNonce'), stringCell(identity.snapshotNonce)])
  return rows
}

type FileContent = ArrayBuffer | Blob

function supportSheetProtection(): Feature<FileContent> {
  return {
    files: {
      transform: {
        'xl/worksheets/sheet{id}.xml': {
          transform(xml, _options, properties) {
            if (properties.sheetIndex === 0 || xml.includes('<sheetProtection')) return xml
            return xml.replace(/<sheetData\s*\/>|<\/sheetData>/, (tag) => `${tag}<sheetProtection sheet="1" objects="1" scenarios="1"/>`)
          },
        },
      },
    },
  }
}

function buildMainRows(input: StokOpnameFormWorkbook): Row[] {
  const rows: Row[] = [
    [{ value: input.companyName, type: String, fontWeight: 'bold' }],
    [{ value: 'Tanggal Stok Opname', type: String, fontWeight: 'bold' }, { value: input.sessionDate, type: String, fontWeight: 'bold' }],
    STOK_OPNAME_FORM_HEADERS.map((header) => ({ value: header, type: String, fontWeight: 'bold' })),
  ]
  const hasLookup = Boolean(input.brands?.length)
  for (const [index, row] of input.rows.entries()) {
    const excelRow = DATA_ROW + index
    const brand = hasLookup
      ? formulaCell(`=IFERROR(VLOOKUP(C${excelRow},'${BRAND_SHEET}'!$A:$B,2,FALSE),"")`)
      : stringCell(row.brand)
    rows.push([
      lockedCell({ value: row.no ?? index + 1, type: Number }),
      lockedCell(stringCell(row.itemName)),
      lockedCell(stringCell(row.itemCode)),
      lockedCell(brand),
      lockedCell(stringCell(row.quantity ?? row.expectedQty ?? '')),
      lockedCell(stringCell(row.unit)),
      editableCell(row.physicalQty),
      editableCell(row.status),
      editableCell(row.expiredDate ?? row.expirationDate),
      editableCell(row.lot),
      editableCell(row.keterangan ?? row.notes, true),
      editableCell(row.catatan ?? row.operatorNotes),
    ])
  }
  return rows
}

export async function buildStokOpnameFormWorkbookBlob(input: StokOpnameFormWorkbook): Promise<Blob> {
  if (!input.rows.length) throw new Error('Stok Opname Form must contain at least one item')
  if (!input.identity.sessionId || !input.identity.signature) throw new Error('Stok Opname Form identity is incomplete')
  if (!Number.isSafeInteger(input.identity.revision) || input.identity.revision < 0) throw new Error('Stok Opname Form revision is invalid')
  const sheets: Array<{ sheet: string; data: Row[] }> = [
    { sheet: 'Stok Opname Form', data: buildMainRows(input) },
  ]
  if (input.brands?.length) {
    sheets.push({
      sheet: BRAND_SHEET,
      data: [
        [{ value: 'Kode Barang', type: String }, { value: 'Nama Merek Barang', type: String }],
        ...input.brands.map((brand) => [stringCell(brand.itemCode), stringCell(brand.brand)]),
      ],
    })
  }
  sheets.push({ sheet: 'Identity', data: identityRows(input.identity) })
  return writeXlsxFile(sheets, {
    features: [formProtection(DATA_ROW, DATA_ROW + input.rows.length - 1), supportSheetProtection()],
  }).toBlob()
}

function numberValue(value: string | number | null, field: string): number {
  const raw = value == null ? '' : String(value).trim()
  if (!raw) throw new Error(`${field} is required`)
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`${field} must be a non-negative number`)
  return parsed
}

function equalQuantity(left: number, right: number): boolean {
  return Math.abs(left - right) <= 1e-9
}

function splitEntries(value: string): string[] {
  return value.split(';').map((entry) => entry.trim()).filter(Boolean)
}

function parseLotEntry(entry: string, row: number): { identifier: string; quantity: number } {
  const match = /^(.*?)\s*\(\s*([^()]+)\s*\)$/.exec(entry)
  if (!match || !match[1].trim()) throw new Error(`row ${row}: Lot must use identifier (quantity)`)
  const quantity = numberValue(match[2], `row ${row} Lot quantity`)
  if (quantity <= 0) throw new Error(`row ${row}: Lot quantity must be positive`)
  return { identifier: match[1].trim(), quantity }
}

function parseDateEntry(entry: string, row: number): { value: string; quantity?: number } {
  const match = /^(.*?)\s*\(\s*([^()]+)\s*\)$/.exec(entry)
  if (!match) return { value: entry.trim() }
  if (!match[1].trim()) throw new Error(`row ${row}: Expired Date is invalid`)
  return { value: match[1].trim(), quantity: numberValue(match[2], `row ${row} Expired Date quantity`) }
}

function isTrackingTypeMap(value: ReadonlyMap<string, StokOpnameTrackingType> | Record<string, StokOpnameTrackingType>): value is ReadonlyMap<string, StokOpnameTrackingType> {
  return typeof value === 'object' && value !== null && 'get' in value && typeof value.get === 'function'
}

function trackingTypeFor(row: StokOpnameFormRow, trackingTypes?: ReadonlyMap<string, StokOpnameTrackingType> | Record<string, StokOpnameTrackingType>): StokOpnameTrackingType | undefined {
  if (row.trackingType) return row.trackingType
  if (!trackingTypes) return undefined
  if (isTrackingTypeMap(trackingTypes)) return trackingTypes.get(row.itemCode)
  return trackingTypes[row.itemCode]
}

export function validateCorrectionRows(
  rows: readonly StokOpnameFormRow[],
  trackingTypes?: ReadonlyMap<string, StokOpnameTrackingType> | Record<string, StokOpnameTrackingType>,
): void {
  const seenCodes = new Set<string>()
  for (const [index, row] of rows.entries()) {
    const rowNumber = index + DATA_ROW
    if (!row.itemCode.trim()) throw new Error(`row ${rowNumber}: Kode Barang is required`)
    if (seenCodes.has(row.itemCode)) throw new Error(`row ${rowNumber} ${row.itemCode}: duplicate item code`)
    seenCodes.add(row.itemCode)
    if (row.status.trim().toUpperCase() !== 'SESUAI') throw new Error(`row ${rowNumber} ${row.itemCode}: status must be SESUAI`)
    const physical = numberValue(row.physicalQty, `row ${rowNumber} ${row.itemCode} Fisik`)
    const lotText = (row.lot ?? '').trim()
    const expiredText = (row.expiredDate ?? row.expirationDate ?? '').trim()
    const trackingType = trackingTypeFor(row, trackingTypes)
    if (trackingType === 'unknown') throw new Error(`row ${rowNumber} ${row.itemCode}: tracking type must be resolved`)
    if (trackingType === 'lot' || (!trackingType && lotText.includes('('))) {
      const lots = splitEntries(lotText)
      if (physical === 0 && !lots.length) {
        if (expiredText) throw new Error(`row ${rowNumber} ${row.itemCode}: zero Lot stock cannot have Expired Date`)
        continue
      }
      if (!lots.length) throw new Error(`row ${rowNumber} ${row.itemCode}: Lot is required`)
      const parsedLots = lots.map((entry) => parseLotEntry(entry, rowNumber))
      const total = parsedLots.reduce((sum, lot) => sum + lot.quantity, 0)
      if (!equalQuantity(total, physical)) throw new Error(`row ${rowNumber} ${row.itemCode}: Lot quantities must sum to Fisik`)
      if (expiredText) {
        const dates = splitEntries(expiredText)
        if (dates.length !== parsedLots.length) throw new Error(`row ${rowNumber} ${row.itemCode}: Expired Date must align with each Lot`)
        dates.forEach((entry, dateIndex) => {
          const parsedDate = parseDateEntry(entry, rowNumber)
          if (parsedDate.quantity !== undefined && !equalQuantity(parsedDate.quantity, parsedLots[dateIndex].quantity)) {
            throw new Error(`row ${rowNumber} ${row.itemCode}: Expired Date quantity conflicts with Lot ${parsedLots[dateIndex].identifier}`)
          }
        })
      }
      continue
    }
    if (trackingType === 'serial') {
      const serials = splitEntries(lotText)
      if (physical === 0 && !serials.length) {
        if (expiredText) throw new Error(`row ${rowNumber} ${row.itemCode}: zero Serial stock cannot have Expired Date`)
        continue
      }
      if (!Number.isInteger(physical) || serials.length !== physical) throw new Error(`row ${rowNumber} ${row.itemCode}: Serial numbers must match Fisik`)
      const unique = new Set(serials.map((serial) => serial.toLowerCase()))
      if (unique.size !== serials.length || serials.some((serial) => /\([^)]*\)/.test(serial))) throw new Error(`row ${rowNumber} ${row.itemCode}: Serial numbers must be unique and uncounted`)
      if (expiredText && splitEntries(expiredText).length !== serials.length) throw new Error(`row ${rowNumber} ${row.itemCode}: Expired Date must align with each Serial`)
    }
    if (trackingType === 'none' && lotText) throw new Error(`row ${rowNumber} ${row.itemCode}: untracked item cannot have identifiers`)
  }
}

function readIdentity(data: RawCell[][]): StokOpnameFormIdentity {
  const fields = new Map<string, string>()
  for (const row of data.slice(1)) {
    const key = text(row[0]).trim()
    if (key) fields.set(key, text(row[1]))
  }
  const sessionId = fields.get('sessionId') ?? ''
  const signature = fields.get('signature') ?? ''
  const itemCodesText = fields.get('itemCodes') ?? ''
  let itemCodes: string[]
  try {
    const parsed: unknown = JSON.parse(itemCodesText)
    if (!Array.isArray(parsed) || parsed.some((code) => typeof code !== 'string')) throw new Error('invalid item codes')
    itemCodes = parsed
  } catch {
    throw new Error('Identity itemCodes are invalid')
  }
  const revision = Number(fields.get('revision'))
  if (!sessionId || !signature || !Number.isSafeInteger(revision) || revision < 0) throw new Error('Identity sheet is incomplete')
  return {
    sessionId,
    revision,
    itemCodes,
    signature,
    ...(fields.has('issuedAt') ? { issuedAt: fields.get('issuedAt') } : {}),
    ...(fields.has('snapshotNonce') ? { snapshotNonce: fields.get('snapshotNonce') } : {}),
  }
}

export async function parseStokOpnameFormWorkbook(input: Blob | ArrayBuffer | Uint8Array): Promise<ParsedStokOpnameFormWorkbook> {
  const formulas = new Set<string>()
  const sheet = await readSheet(input as Blob | ArrayBuffer, 'Stok Opname Form', {
    trim: false,
    parseNumber: (value: string) => value,
    validateRawCell(cell) {
      if (cell.hasFormula) formulas.add(`${cell.row}:${cell.column}`)
    },
  }) as unknown as RawCell[][]
  const header = sheet[HEADER_ROW - 1] ?? []
  if (STOK_OPNAME_FORM_HEADERS.some((expected, index) => text(header[index]).trim() !== expected) || header.slice(12).some((cell) => text(cell).trim())) {
    throw new Error('Stok Opname Form must have exactly the specified 12 columns')
  }
  const companyName = text(sheet[0]?.[0]).trim()
  const sessionDate = text(sheet[1]?.[1]).trim()
  if (!companyName || !sessionDate) throw new Error('Company heading and session date are required')
  const rows: StokOpnameFormRow[] = []
  for (let index = DATA_ROW - 1; index < sheet.length; index++) {
    const values = sheet[index] ?? []
    if (!values.slice(0, 12).some((cell) => text(cell).trim()) && !values.slice(12).some((cell) => text(cell).trim())) continue
    if (values.slice(12).some((cell) => text(cell).trim())) throw new Error(`row ${index + 1}: form has more than 12 columns`)
    const rowNumber = index + 1
    for (let column = 7; column <= 12; column++) {
      if (formulas.has(`${rowNumber}:${column}`)) throw new Error(`row ${rowNumber}: formulas are not allowed in correction fields`)
    }
    rows.push({
      sourceRow: rowNumber,
      no: Number(values[0]),
      itemName: text(values[1]),
      itemCode: text(values[2]),
      brand: text(values[3]),
      quantity: text(values[4]),
      unit: text(values[5]),
      physicalQty: text(values[6]).trim() ? text(values[6]) : null,
      status: text(values[7]),
      expiredDate: text(values[8]),
      lot: text(values[9]),
      keterangan: text(values[10]),
      catatan: text(values[11]),
    })
  }
  if (!rows.length) throw new Error('Stok Opname Form has no item rows')
  const identityData = await readSheet(input as Blob | ArrayBuffer, 'Identity', { trim: false }) as unknown as RawCell[][]
  return { companyName, sessionDate, rows, identity: readIdentity(identityData) }
}

