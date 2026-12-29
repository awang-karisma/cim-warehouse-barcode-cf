// Seam B (first half): the Accurate report workbooks built from the docs mock
// dataset read back, through the app's own native report parsers, as exactly the
// fixture's stock.
import { describe, expect, it } from 'vitest';
import { readExcelSheet, workbookSheetNames } from '../../../src/lib/excel-import';
import { parseNativeSnapshot } from '../../../src/lib/native-stock-report';
import { parseNativeTracking } from '../../../src/lib/native-tracking-report';
import { snapshotReport, trackingReferenceReport } from './accurate-reports';
import { loadFixture } from './fixture';

const fixture = loadFixture();

async function firstSheet(bytes: Uint8Array) {
  return readExcelSheet(bytes, (await workbookSheetNames(bytes))[0]);
}

describe('docs mock dataset as Accurate reports', () => {
  it('covers plain, Lot and Serial Number items with Expiration Dates in every warehouse', () => {
    expect(fixture.warehouses.length).toBeGreaterThan(1);
    expect(new Set(fixture.items.map((item) => item.tracking))).toEqual(new Set(['none', 'lot', 'serial']));
    expect(fixture.items.some((item) => item.expirationRequired)).toBe(true);
    for (const item of fixture.items) expect(Object.keys(item.stock).sort()).toEqual([...fixture.warehouses].sort());
  });

  it.each(fixture.warehouses)('Snapshot of %s yields the fixture items and quantities', async (warehouse) => {
    const sheet = await firstSheet(await snapshotReport(fixture));
    const { rows } = parseNativeSnapshot(sheet, warehouse, fixture.cutoff);
    expect(rows).toEqual(fixture.items.map((item) => ({
      item_code: item.code,
      item_name: item.name,
      unit: item.unit,
      expected_qty: String(item.stock[warehouse].quantity),
      trackingType: item.tracking,
      expirationRequired: item.expirationRequired,
    })));
  });

  it.each(fixture.warehouses)('Tracking Reference of %s yields the fixture Lot and Serial Numbers', async (warehouse) => {
    const sheet = await firstSheet(await trackingReferenceReport(fixture, warehouse));
    const reports = parseNativeTracking(sheet, warehouse, fixture.cutoff);
    expect(reports.map(({ itemCode, itemName, entries }) => ({
      itemCode,
      itemName,
      entries: entries.map(({ identifier, quantity, expirationDate }) => ({ identifier, quantity, expirationDate })),
    }))).toEqual(fixture.items.filter((item) => item.tracking !== 'none').map((item) => ({
      itemCode: item.code,
      itemName: item.name,
      entries: (item.stock[warehouse].numbers ?? []).map((number) => ({ ...number, quantity: String(number.quantity) })),
    })));
  });
});
