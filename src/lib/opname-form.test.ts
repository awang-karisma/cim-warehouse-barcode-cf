import { inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  buildStokOpnameFormWorkbookBlob,
  parseStokOpnameFormWorkbook,
  validateCorrectionRows,
  type StokOpnameFormWorkbook,
} from './opname-form'

function readZipEntries(zipBytes: Uint8Array): Record<string, Uint8Array> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength)
  let eocdOffset = -1
  for (let i = zipBytes.byteLength - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) throw new Error('EOCD not found')
  const cdSize = view.getUint32(eocdOffset + 12, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)
  const entries: Record<string, Uint8Array> = {}
  let pos = cdOffset
  while (pos < cdOffset + cdSize) {
    if (view.getUint32(pos, true) !== 0x02014b50) break
    const method = view.getUint16(pos + 10, true)
    const compressedSize = view.getUint32(pos + 20, true)
    const nameLength = view.getUint16(pos + 28, true)
    const extraLength = view.getUint16(pos + 30, true)
    const commentLength = view.getUint16(pos + 32, true)
    const localOffset = view.getUint32(pos + 42, true)
    const name = new TextDecoder().decode(zipBytes.subarray(pos + 46, pos + 46 + nameLength))
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const compressed = zipBytes.subarray(dataStart, dataStart + compressedSize)
    entries[name] = method === 0 ? new Uint8Array(compressed) : new Uint8Array(inflateRawSync(compressed))
    pos += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

const fixture: StokOpnameFormWorkbook = {
  companyName: 'PT Contoh',
  sessionDate: '2026-12-28',
  identity: {
    sessionId: 'session-1',
    revision: 4,
    itemCodes: ['0001', '0002'],
    signature: 'signed-identity',
    issuedAt: '2026-12-28T09:00:00Z',
    snapshotNonce: 'nonce-1',
  },
  brands: [{ itemCode: '0001', brand: 'Merek A' }],
  rows: [
    {
      no: 1,
      itemName: 'Barang Satu',
      itemCode: '0001',
      quantity: '5',
      unit: 'PCS',
      physicalQty: '5',
      status: 'SESUAI',
      expiredDate: '2027-01-31 (2);- (3)',
      lot: 'lot1 (2);lot2 (3)',
      keterangan: '2 dari PT A',
      catatan: 'dicek',
      trackingType: 'lot',
    },
    {
      no: 2,
      itemName: 'Barang Dua',
      itemCode: '0002',
      quantity: 0,
      unit: 'PCS',
      physicalQty: 0,
      status: 'SESUAI',
      trackingType: 'none',
    },
  ],
}

describe('Stok Opname Form workbook', () => {
  it('writes the exact twelve-column table and protected lookup formula', async () => {
    const blob = await buildStokOpnameFormWorkbookBlob(fixture)
    const files = readZipEntries(new Uint8Array(await blob.arrayBuffer()))
    const workbookXml = new TextDecoder().decode(files['xl/workbook.xml'])
    const sheetXml = new TextDecoder().decode(files['xl/worksheets/sheet1.xml'])
    const stylesXml = new TextDecoder().decode(files['xl/styles.xml'])
    expect(workbookXml).toContain('name="Identity"')
    expect(workbookXml).toContain('state="veryHidden"')
    expect(workbookXml).toContain('name="Merek Barang"')
    expect(workbookXml).not.toContain('name="Lookup"')
    expect(sheetXml).toContain(`<f>=IFERROR(VLOOKUP(C4,'Merek Barang'!$A:$B,2,FALSE),"")</f>`)
    const lookupXml = new TextDecoder().decode(files['xl/worksheets/sheet2.xml'])
    expect(lookupXml).toContain('<sheetProtection')
    expect(Object.values(files).map((bytes) => new TextDecoder().decode(bytes)).join('')).toContain('Nama Merek Barang')
    expect(sheetXml).toContain('<sheetProtection sheet="1" objects="1" scenarios="1"/>')
    expect(sheetXml).toMatch(/r="G4"[^>]*s="\d+"/)
    expect(sheetXml).toMatch(/r="A4"[^>]*s="\d+"/)
    const lockedStyle = /r="A4"[^>]*s="(\d+)"/.exec(sheetXml)?.[1]
    const editableStyle = /r="G4"[^>]*s="(\d+)"/.exec(sheetXml)?.[1]
    expect(lockedStyle).not.toBe(editableStyle)
    expect(stylesXml).toContain('<protection locked="0"/>')
  })

  it('round-trips identity and editable values', async () => {
    const blob = await buildStokOpnameFormWorkbookBlob(fixture)
    const parsed = await parseStokOpnameFormWorkbook(blob)
    expect(parsed.companyName).toBe(fixture.companyName)
    expect(parsed.sessionDate).toBe(fixture.sessionDate)
    expect(parsed.identity).toEqual(fixture.identity)
    expect(parsed.rows).toHaveLength(2)
    expect(parsed.rows[0]).toMatchObject({ itemCode: '0001', quantity: '5', physicalQty: '5', status: 'SESUAI', lot: 'lot1 (2);lot2 (3)' })
  })

  it('keeps real line breaks in Keterangan and wraps the cell', async () => {
    const rows = [{ ...fixture.rows[0], keterangan: '2 dari PT A\nSelisih +1 PCS' }, fixture.rows[1]]
    const blob = await buildStokOpnameFormWorkbookBlob({ ...fixture, rows })
    const files = readZipEntries(new Uint8Array(await blob.arrayBuffer()))
    const stylesXml = new TextDecoder().decode(files['xl/styles.xml'])
    expect(stylesXml).toContain('wrapText="1"')
    const parsed = await parseStokOpnameFormWorkbook(blob)
    expect(parsed.rows[0].keterangan).toBe('2 dari PT A\nSelisih +1 PCS')
    expect(parsed.rows[0].keterangan).not.toContain('\\n')
  })

  it('leaves brands blank without lookup data', async () => {
    const blob = await buildStokOpnameFormWorkbookBlob({ ...fixture, brands: [] })
    const files = readZipEntries(new Uint8Array(await blob.arrayBuffer()))
    expect(new TextDecoder().decode(files['xl/workbook.xml'])).not.toContain('Merek Barang')
    expect(new TextDecoder().decode(files['xl/worksheets/sheet1.xml'])).not.toContain('VLOOKUP')
  })

  it('rejects statuses other than SESUAI and invalid physical counts', () => {
    expect(() => validateCorrectionRows([{ ...fixture.rows[0], status: 'TIDAK SESUAI' }])).toThrow(/status must be SESUAI/)
    expect(() => validateCorrectionRows([{ ...fixture.rows[0], physicalQty: '-1' }])).toThrow(/Fisik must be a non-negative number/)
    expect(() => validateCorrectionRows([{ ...fixture.rows[0], physicalQty: '4' }])).toThrow(/Lot quantities must sum to Fisik/)
  })
})
