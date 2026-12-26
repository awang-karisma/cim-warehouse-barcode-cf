import { describe, expect, it } from 'vitest';
import { SEED_RECORDS, seedPlan, type SeedState } from './accurate-seed.ts';
import { loadFixture } from './mock-data/fixture.ts';

const fixture = loadFixture();

const empty: SeedState = { warehouses: ['Utama'], itemCodes: [], adjustments: [], orders: [], memorizedReports: [] };

const seeded: SeedState = {
  warehouses: ['Utama', 'GUDANG PUSAT', 'GUDANG CABANG BARAT', 'GUDANG CABANG TIMUR'],
  itemCodes: fixture.items.map((item) => item.code),
  adjustments: [SEED_RECORDS.openingStock],
  orders: [
    { number: 'OPO.00002', description: SEED_RECORDS.processedOrder, status: 'Selesai' },
    { number: 'OPO.00001', description: SEED_RECORDS.countingOrder, status: 'Dalam Penghitungan' },
  ],
  memorizedReports: [SEED_RECORDS.snapshotReport],
};

describe('seedPlan', () => {
  it('fills an empty docs Data Usaha with everything the docs show', () => {
    expect(seedPlan(empty, fixture).map((step) => step.kind)).toEqual([
      'warehouses', 'items', 'opening-stock',
      'create-order', 'start-counting',
      'create-order', 'start-counting', 'process-order',
      'snapshot-report',
    ]);
  });

  it('creates the fixture warehouses and items', () => {
    const [warehouses, items] = seedPlan(empty, fixture);
    expect(warehouses).toEqual({ kind: 'warehouses', names: ['GUDANG PUSAT', 'GUDANG CABANG BARAT', 'GUDANG CABANG TIMUR'] });
    expect(items).toEqual({ kind: 'items', codes: fixture.items.map((item) => item.code) });
  });

  it('counts the counting session warehouse and processes the verified session warehouse', () => {
    const orders = seedPlan(empty, fixture).filter((step) => step.kind === 'create-order');
    expect(orders).toEqual([
      { kind: 'create-order', warehouse: 'GUDANG PUSAT', description: SEED_RECORDS.countingOrder },
      { kind: 'create-order', warehouse: 'GUDANG CABANG TIMUR', description: SEED_RECORDS.processedOrder },
    ]);
  });

  it('adds nothing to a docs Data Usaha that is already seeded', () => {
    expect(seedPlan(seeded, fixture)).toEqual([]);
  });

  it('adds only what an interrupted seed left out', () => {
    const interrupted: SeedState = {
      ...seeded,
      itemCodes: seeded.itemCodes.slice(0, 5),
      adjustments: [],
      orders: [{ number: 'OPO.00001', description: SEED_RECORDS.countingOrder, status: 'Menunggu Eksekusi' }],
      memorizedReports: [],
    };
    expect(seedPlan(interrupted, fixture)).toEqual([
      { kind: 'items', codes: fixture.items.slice(5).map((item) => item.code) },
      { kind: 'opening-stock' },
      { kind: 'start-counting', description: SEED_RECORDS.countingOrder },
      { kind: 'create-order', warehouse: 'GUDANG CABANG TIMUR', description: SEED_RECORDS.processedOrder },
      { kind: 'start-counting', description: SEED_RECORDS.processedOrder },
      { kind: 'process-order', description: SEED_RECORDS.processedOrder },
      { kind: 'snapshot-report' },
    ]);
  });

  it('finishes processing an order that is still counting', () => {
    const counting = { ...seeded, orders: [seeded.orders[1], { ...seeded.orders[0], status: 'Dalam Penghitungan' }] };
    expect(seedPlan(counting, fixture)).toEqual([{ kind: 'process-order', description: SEED_RECORDS.processedOrder }]);
  });

  it('never imports stock twice, even when items were added by hand afterwards', () => {
    expect(seedPlan({ ...seeded, itemCodes: [...seeded.itemCodes, 'EXTRA1'] }, fixture)).toEqual([]);
  });
});
