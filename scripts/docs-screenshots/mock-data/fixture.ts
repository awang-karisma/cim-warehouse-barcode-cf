// The docs mock dataset: one fictional company's stock, written once by
// `generate.ts` and committed as `fixture.json`. It describes stock only, in no
// particular source's format, so it can feed the app seed and the Accurate seed.
import { readFileSync } from 'node:fs';

export const FIXTURE_PATH = new URL('./fixture.json', import.meta.url);

export type TrackingType = 'none' | 'lot' | 'serial';

/** One Lot or Serial Number's balance in one warehouse. A Serial Number has quantity 1. */
export interface TrackingNumber {
  identifier: string;
  quantity: number;
  /** YYYY-MM-DD, or null when the item does not use Expiration Dates. */
  expirationDate: string | null;
}

export interface StockBalance {
  quantity: number;
  /** Present for Lot and Serial Number items; quantities add up to `quantity`. */
  numbers?: TrackingNumber[];
}

export interface MockItem {
  code: string;
  name: string;
  unit: string;
  /** Cost per unit in rupiah. */
  unitCost: number;
  tracking: TrackingType;
  expirationRequired: boolean;
  /** Balance per warehouse name, for every warehouse. */
  stock: Record<string, StockBalance>;
}

/** A recorded count: the counted quantity and, for tracked items, the numbers found. */
export interface MockCount {
  code: string;
  quantity: number;
  numbers?: TrackingNumber[];
}

/** Goods already sent out but not yet posted in the books when the Snapshot was taken. */
export interface MockPendingDispatch {
  code: string;
  reference: string;
  recipient: string;
  quantity: number;
  notes: string | null;
  numbers?: TrackingNumber[];
}

export interface MockSession {
  warehouse: string;
  /** counting: open with some items counted; submitted and verified: every item counted. */
  state: 'counting' | 'submitted' | 'verified';
  counts: MockCount[];
  pendingDispatches: MockPendingDispatch[];
}

export interface MockPrintQueueRow {
  code: string;
  quantity: number;
}

export interface MockFixture {
  company: string;
  /** Snapshot cutoff date, YYYY-MM-DD. */
  cutoff: string;
  warehouses: string[];
  items: MockItem[];
  /** What the app seed builds on top of the stock. */
  app: {
    sessions: MockSession[];
    printQueue: MockPrintQueueRow[];
  };
}

export function loadFixture(path: URL | string = FIXTURE_PATH): MockFixture {
  return JSON.parse(readFileSync(path, 'utf8')) as MockFixture;
}
