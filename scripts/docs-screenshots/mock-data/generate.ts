// One-off generator of the docs mock dataset (`fixture.json`). Not part of any
// build: re-run it only when the fixture's shape has to change.
//
//   node scripts/docs-screenshots/mock-data/generate.ts [export.xlsx ...]
//
// With no arguments it reads every workbook in the gitignored `.docs/` folder.
// It reads only the *structure* of real Accurate exports: which units occur,
// the shape of item codes and of Lot and Serial Numbers (letters, digits and
// separators). Every value it writes is invented: names come from the generic
// vocabulary below, codes and numbers are random strings of the observed shapes
// that never equal a real one. Output is the same on every run for the same input.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import readXlsxFile from 'read-excel-file/node';
import { FIXTURE_PATH, type MockCount, type MockFixture, type MockItem, type MockPendingDispatch, type MockSession, type TrackingNumber, type TrackingType } from './fixture.ts';

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const COMPANY = 'PT Contoh Alkes Nusantara';
const CUTOFF = '2026-11-30';
const WAREHOUSES = ['GUDANG PUSAT', 'GUDANG CABANG BARAT', 'GUDANG CABANG TIMUR'];
const RECIPIENTS = ['RSU Contoh Medika', 'Klinik Contoh Sehat', 'Laboratorium Contoh Diagnostika', 'Apotek Contoh Farma'];

// Generic product descriptions: no brands, no real catalogue names.
interface Kind { name: string; units: string[]; tracking: TrackingType; expiry: boolean; cost: number }
const VOCABULARY: Kind[] = [
  { name: 'Strip Uji Glukosa Darah (50 T)', units: ['BOX'], tracking: 'lot', expiry: true, cost: 185_000 },
  { name: 'Strip Uji Kolesterol (25 T)', units: ['BOX'], tracking: 'lot', expiry: true, cost: 240_000 },
  { name: 'Reagen Hematologi Diluent 20 L', units: ['JRG', 'BOTOL', 'PCS'], tracking: 'lot', expiry: true, cost: 1_350_000 },
  { name: 'Reagen Kimia Klinik ALT 200 T', units: ['KIT', 'BOX'], tracking: 'lot', expiry: true, cost: 960_000 },
  { name: 'Serum Kontrol Normal 5 x 5 mL', units: ['KIT', 'BOX'], tracking: 'lot', expiry: true, cost: 720_000 },
  { name: 'Antisera Golongan Darah A 10 mL', units: ['VIAL'], tracking: 'lot', expiry: true, cost: 95_000 },
  { name: 'Alkohol Swab Steril', units: ['BOX'], tracking: 'lot', expiry: true, cost: 28_000 },
  { name: 'Spuit Sekali Pakai 3 mL', units: ['BOX'], tracking: 'lot', expiry: true, cost: 110_000 },
  { name: 'Analyzer Hematologi 3 Diff', units: ['UNIT'], tracking: 'serial', expiry: false, cost: 98_000_000 },
  { name: 'Tensimeter Digital Lengan', units: ['UNIT'], tracking: 'serial', expiry: false, cost: 650_000 },
  { name: 'Centrifuge Mikro 12 Tabung', units: ['UNIT'], tracking: 'serial', expiry: false, cost: 14_500_000 },
  { name: 'UPS 1200 VA', units: ['UNIT'], tracking: 'serial', expiry: false, cost: 2_100_000 },
  { name: 'Sarung Tangan Nitril M (100 pcs)', units: ['BOX'], tracking: 'none', expiry: false, cost: 75_000 },
  { name: 'Masker Medis 3 Ply (50 pcs)', units: ['BOX'], tracking: 'none', expiry: false, cost: 35_000 },
  { name: 'Tabung Vakum EDTA 3 mL', units: ['PACK', 'BOX'], tracking: 'none', expiry: false, cost: 160_000 },
  { name: 'Kasa Steril 16 x 16 cm', units: ['PACK', 'BOX'], tracking: 'none', expiry: false, cost: 22_000 },
  { name: 'Apron Plastik (10 pcs)', units: ['PACK'], tracking: 'none', expiry: false, cost: 18_000 },
  { name: 'Rak Tabung Reaksi 40 Lubang', units: ['PCS', 'UNIT'], tracking: 'none', expiry: false, cost: 85_000 },
  { name: 'Cairan Desinfektan Permukaan 1 L', units: ['BOTOL'], tracking: 'none', expiry: false, cost: 64_000 },
  { name: 'Kertas Printer Thermal 57 mm', units: ['ROLL', 'PCS'], tracking: 'none', expiry: false, cost: 12_000 },
];

// Shapes used when the exports hold no example of a kind of value.
const FALLBACK_SHAPES = { code: ['999999'], lot: ['A99A999'], serial: ['AAA9AAA9AA99999999'] };

interface Profile {
  units: Map<string, number>;
  codeShapes: string[];
  lotShapes: string[];
  serialShapes: string[];
  /** Every real code and number seen, so no generated value can equal one. */
  real: Set<string>;
}

// --- reading the structure of the exports ------------------------------------

async function readProfile(files: string[]): Promise<Profile> {
  const profile: Profile = { units: new Map(), codeShapes: [], lotShapes: [], serialShapes: [], real: new Set() };
  for (const file of files) {
    for (const { data } of await readXlsxFile(readFileSync(file))) {
      const rows = data.map((row) => row.map((cell) => (cell == null ? '' : String(cell).trim())));
      const headerIndex = rows.findIndex((row) => row.includes('Kode Barang'));
      if (headerIndex < 0) continue;
      const header = rows[headerIndex];
      const column = (...names: string[]) => header.findIndex((value) => names.includes(value.replace(/\s+/g, ' ')));
      const code = column('Kode Barang');
      const unit = column('Nilai Satuan', 'Satuan', 'Nama Satuan');
      const lot = column('No. Lot');
      const serial = column('Serial Number');
      for (const row of rows.slice(headerIndex + 1)) {
        if (row[code]) { profile.codeShapes.push(shape(row[code])); profile.real.add(row[code]); }
        if (unit >= 0 && /^[A-Z]{2,7}$/.test(row[unit])) profile.units.set(row[unit], (profile.units.get(row[unit]) ?? 0) + 1);
        for (const [index, shapes] of [[lot, profile.lotShapes], [serial, profile.serialShapes]] as const) {
          if (index < 0) continue;
          for (const value of identifiers(row[index])) { shapes.push(shape(value)); profile.real.add(value); }
        }
      }
    }
  }
  return profile;
}

/** A cell may hold several numbers, one per line, with remarks in brackets. */
function identifiers(cell: string): string[] {
  return cell.split(/\r?\n/).map((value) => value.replace(/\(.*?\)/g, '').trim()).filter((value) => /^[A-Za-z0-9-/.]{3,}$/.test(value));
}

/** Letters become A or a, digits 9; separators stay. */
function shape(value: string): string {
  return value.replace(/[A-Z]/g, 'A').replace(/[a-z]/g, 'a').replace(/[0-9]/g, '9');
}

/** The most frequent shapes, each repeated by its frequency, so typical shapes dominate. */
function commonShapes(shapes: string[], fallback: string[]): string[] {
  const counts = new Map<string, number>();
  for (const value of shapes) if (!/[a-z ]/.test(value)) counts.set(value, (counts.get(value) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4);
  return top.length ? top.flatMap(([value, count]) => Array<string>(count).fill(value)) : fallback;
}

// --- inventing values --------------------------------------------------------

function random(seed: number) {
  // mulberry32: small, deterministic, good enough for test data.
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T,>(values: readonly T[]): T => values[int(0, values.length - 1)];
  return { int, pick };
}

function generate(profile: Profile): MockFixture {
  const { int, pick } = random(20261130);
  const used = new Set(profile.real);
  const invent = (shapes: string[]) => {
    for (;;) {
      const value = pick(shapes).replace(/[Aa9]/g, (c) =>
        c === '9' ? String(int(0, 9)) : String.fromCharCode((c === 'A' ? 65 : 97) + int(0, 25)));
      if (!used.has(value)) { used.add(value); return value; }
    }
  };
  const codeShapes = commonShapes(profile.codeShapes, FALLBACK_SHAPES.code);
  const lotShapes = commonShapes(profile.lotShapes, FALLBACK_SHAPES.lot);
  const serialShapes = commonShapes(profile.serialShapes, FALLBACK_SHAPES.serial);
  const commonUnit = [...profile.units].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'PCS';
  const expiry = () => addDays(CUTOFF, int(120, 900));

  const items: MockItem[] = VOCABULARY.map((kind) => {
    const stock: MockItem['stock'] = {};
    for (const warehouse of WAREHOUSES) {
      if (kind.tracking === 'none') { stock[warehouse] = { quantity: int(3, 60) }; continue; }
      const numbers: TrackingNumber[] = kind.tracking === 'serial'
        ? Array.from({ length: int(1, 3) }, () => ({ identifier: invent(serialShapes), quantity: 1, expirationDate: null }))
        : Array.from({ length: int(1, 3) }, () => ({ identifier: invent(lotShapes), quantity: int(2, 40), expirationDate: kind.expiry ? expiry() : null }))
            .sort((a, b) => (a.expirationDate ?? '').localeCompare(b.expirationDate ?? ''));
      stock[warehouse] = { quantity: numbers.reduce((sum, number) => sum + number.quantity, 0), numbers };
    }
    return {
      code: invent(codeShapes),
      name: kind.name,
      unit: kind.units.find((unit) => profile.units.has(unit)) ?? commonUnit,
      unitCost: kind.cost,
      tracking: kind.tracking,
      expirationRequired: kind.expiry,
      stock,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  let dispatchNumber = int(100, 400);
  const reference = () => `SJ/${CUTOFF.slice(0, 4)}/${CUTOFF.slice(5, 7)}/${String(dispatchNumber++).padStart(4, '0')}`;

  const session = (warehouse: string, state: MockSession['state']): MockSession => {
    // Counting: about two thirds counted. Every session: one shortage, and one
    // Lot item and one plain item partly sent out as Pending Dispatches.
    const counted = state === 'counting' ? items.filter((_, index) => index % 3 !== 2) : items;
    const lotItem = counted.find((item) => item.tracking === 'lot' && item.stock[warehouse].numbers![0].quantity > 1)!;
    const plainItems = counted.filter((item) => item.tracking === 'none');
    const plainItem = pick(plainItems);
    const shortItem = pick(plainItems.filter((item) => item !== plainItem));
    const pendingDispatches: MockPendingDispatch[] = [];
    const counts: MockCount[] = counted.map((item) => {
      const balance = item.stock[warehouse];
      let numbers = balance.numbers?.map((number) => ({ ...number }));
      let quantity = balance.quantity;
      if (item === lotItem) {
        const sent = { ...numbers![0], quantity: int(1, numbers![0].quantity - 1) };
        numbers![0].quantity -= sent.quantity;
        quantity -= sent.quantity;
        pendingDispatches.push({ code: item.code, reference: reference(), recipient: pick(RECIPIENTS), quantity: sent.quantity, notes: null, numbers: [sent] });
      } else if (item === plainItem) {
        const sent = int(1, Math.max(1, quantity - 1));
        quantity -= sent;
        pendingDispatches.push({ code: item.code, reference: reference(), recipient: pick(RECIPIENTS), quantity: sent, notes: 'Dikirim sebelum cutoff, faktur belum dibuat' });
      } else if (item === shortItem) {
        quantity -= 1;
      }
      numbers = numbers?.filter((number) => number.quantity > 0);
      return numbers ? { code: item.code, quantity, numbers } : { code: item.code, quantity };
    });
    return { warehouse, state, counts, pendingDispatches };
  };

  return {
    company: COMPANY,
    cutoff: CUTOFF,
    warehouses: WAREHOUSES,
    items,
    app: {
      sessions: [session(WAREHOUSES[0], 'counting'), session(WAREHOUSES[1], 'submitted'), session(WAREHOUSES[2], 'verified')],
      printQueue: items.filter((_, index) => index % 4 === 0).map((item) => ({ code: item.code, quantity: int(1, 12) })),
    },
  };
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// --- main --------------------------------------------------------------------

const args = process.argv.slice(2);
const files = args.length ? args : readdirSync(join(REPO_ROOT, '.docs')).filter((name) => name.endsWith('.xlsx')).map((name) => join(REPO_ROOT, '.docs', name));
const profile = await readProfile(files);
console.log(`read ${files.length} workbooks: ${profile.codeShapes.length} item codes, ${profile.lotShapes.length} Lot and ${profile.serialShapes.length} Serial Numbers, units ${[...profile.units.keys()].join(', ')}`);
writeFileSync(FIXTURE_PATH, `${JSON.stringify(generate(profile), null, 2)}\n`);
console.log(`wrote ${fileURLToPath(FIXTURE_PATH)}`);
