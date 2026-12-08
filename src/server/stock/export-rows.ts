import 'server-only';
import {
  codePointLength,
  formatStockQuantity,
  MAX_STOCK_MICROS,
  parseStockQuantity,
  STOCK_MICRO_SCALE,
  stockCodeKey,
} from '../../lib/stock-quantity';
import type { StockCountLine, StockExportRow } from '../../types';
import { DomainError } from '../auth-repository';

const MAX_EXCEL_CELL_UTF16 = 32767;

function validateText(
  value: string,
  maxCodePoints: number,
  field: string,
  itemCode: string,
): void {
  if (!value.trim() || codePointLength(value) > maxCodePoints) {
    throw new DomainError(409, `${itemCode}: ${field} is invalid`);
  }
  if (value.length > MAX_EXCEL_CELL_UTF16) {
    throw new DomainError(409, `${itemCode}: ${field} exceeds Excel cell limit`);
  }
}

function addQuantity(a: bigint, b: bigint, itemCode: string, context: string): bigint {
  if (b > 0n && a > MAX_STOCK_MICROS - b) {
    throw new DomainError(409, `${itemCode}: ${context}: quantity exceeds 999000000000`);
  }
  return a + b;
}

function joinedUtf16Len(values: string[]): number {
  let length = 0;
  for (let i = 0; i < values.length; i++) {
    if (i > 0) length += 1;
    length += values[i].length;
  }
  return length;
}

export function buildExportRows(lines: StockCountLine[]): StockExportRow[] {
  const rows: StockExportRow[] = [];

  for (const line of lines) {
    if (line.counted_qty === null) {
      throw new DomainError(409, `${line.item_code}: physical count is missing`);
    }

    validateText(line.item_name, 240, 'item name', line.item_code);
    validateText(line.item_code, 30, 'item code', line.item_code);
    validateText(line.unit, 7, 'unit', line.item_code);

    let physicalMicros: bigint;
    try {
      physicalMicros = parseStockQuantity(line.counted_qty);
    } catch {
      throw new DomainError(409, `${line.item_code}: invalid counted quantity`);
    }
    if (physicalMicros < 0n) {
      throw new DomainError(409, `${line.item_code}: counted quantity cannot be negative`);
    }

    const isSerial = line.tracking_type === 'serial';
    const seenIds = new Set<string>();
    const identifiers: string[] = [];
    const quantities: string[] = [];
    let trackingTotal = 0n;
    let identifierUnits = 0;
    let quantityUnits = 0;

    for (const entry of line.tracking_entries) {
      const identifier = entry.identifier.trim();
      const key = stockCodeKey(identifier);
      let q: bigint;
      try {
        q = parseStockQuantity(entry.quantity);
      } catch {
        throw new DomainError(409, `${line.item_code}: invalid tracking entry`);
      }
      if (!identifier || identifier === '-' || identifier.includes(';') || q <= 0n) {
        throw new DomainError(409, `${line.item_code}: invalid tracking entry`);
      }
      if (seenIds.has(key)) {
        throw new DomainError(409, `${line.item_code}: duplicate tracking identifier`);
      }
      if (isSerial && q !== STOCK_MICRO_SCALE) {
        throw new DomainError(409, `${line.item_code}: serial entries must equal one`);
      }
      identifierUnits += (identifiers.length > 0 ? 1 : 0) + identifier.length;
      if (identifierUnits > MAX_EXCEL_CELL_UTF16) {
        throw new DomainError(409, `${line.item_code}: identifiers exceed Excel cell limit`);
      }
      const qStr = formatStockQuantity(q);
      if (!isSerial) {
        quantityUnits += (quantities.length > 0 ? 1 : 0) + qStr.length;
        if (quantityUnits > MAX_EXCEL_CELL_UTF16) {
          throw new DomainError(
            409,
            `${line.item_code}: identifier quantities exceed Excel cell limit`,
          );
        }
      }
      seenIds.add(key);
      trackingTotal = addQuantity(trackingTotal, q, line.item_code, 'tracking total');
      identifiers.push(identifier);
      if (!isSerial) {
        quantities.push(qStr);
      }
    }

    const seenRefs = new Set<string>();
    let pendingMicros = 0n;
    for (const issue of line.pending_issues) {
      const ref = issue.reference.trim();
      const key = ref.toUpperCase();
      let q: bigint;
      try {
        q = parseStockQuantity(issue.quantity);
      } catch {
        throw new DomainError(409, `${line.item_code}: invalid pending issue`);
      }
      if (!ref || q <= 0n) {
        throw new DomainError(409, `${line.item_code}: invalid pending issue`);
      }
      if (seenRefs.has(key)) {
        throw new DomainError(409, `${line.item_code}: duplicate pending issue`);
      }
      seenRefs.add(key);
      pendingMicros = addQuantity(pendingMicros, q, line.item_code, 'pending total');
    }

    const totalMicros = addQuantity(
      physicalMicros,
      pendingMicros,
      line.item_code,
      'output quantity',
    );

    let serialActive = '';
    let isProductionBatch = '';
    let serialBatchNumbers = '';
    let batchQuantities = '';

    switch (line.tracking_type) {
      case 'none':
        serialActive = 'TIDAK';
        if (identifiers.length !== 0 || pendingMicros !== 0n) {
          throw new DomainError(
            409,
            `${line.item_code}: none-tracked item has identifiers or pending issues`,
          );
        }
        break;

      case 'lot':
        if (trackingTotal !== physicalMicros) {
          throw new DomainError(
            409,
            `${line.item_code}: LOT quantities do not equal physical count`,
          );
        }
        serialActive = 'YA';
        isProductionBatch = 'YA';
        if (pendingMicros > 0n) {
          const pendingStr = formatStockQuantity(pendingMicros);
          const sep = identifiers.length > 0 ? 1 : 0;
          if (
            joinedUtf16Len(identifiers) + sep + 1 > MAX_EXCEL_CELL_UTF16 ||
            joinedUtf16Len(quantities) + sep + pendingStr.length > MAX_EXCEL_CELL_UTF16
          ) {
            throw new DomainError(
              409,
              `${line.item_code}: identifiers exceed Excel cell limit`,
            );
          }
          identifiers.push('-');
          quantities.push(pendingStr);
        }
        serialBatchNumbers = identifiers.join(';');
        batchQuantities = quantities.join(';');
        break;

      case 'serial': {
        if (trackingTotal !== physicalMicros) {
          throw new DomainError(
            409,
            `${line.item_code}: serial entries do not equal physical count`,
          );
        }
        if (pendingMicros % STOCK_MICRO_SCALE !== 0n) {
          throw new DomainError(
            409,
            `${line.item_code}: serial pending issue is not whole`,
          );
        }
        serialActive = 'YA';
        const pendingUnits = pendingMicros / STOCK_MICRO_SCALE;
        let totalUnits = BigInt(joinedUtf16Len(identifiers));
        if (pendingUnits > 0n) {
          if (identifiers.length > 0) {
            totalUnits += 1n;
          }
          totalUnits += 2n * pendingUnits - 1n;
        }
        if (totalUnits > BigInt(MAX_EXCEL_CELL_UTF16)) {
          throw new DomainError(
            409,
            `${line.item_code}: identifiers exceed Excel cell limit`,
          );
        }
        for (let i = 0n; i < pendingUnits; i++) {
          identifiers.push('-');
        }
        serialBatchNumbers = identifiers.join(';');
        break;
      }

      case 'unknown':
        if (physicalMicros !== 0n || pendingMicros !== 0n || identifiers.length !== 0) {
          throw new DomainError(
            409,
            `${line.item_code}: positive count requires tracking classification`,
          );
        }
        break;

      default:
        throw new DomainError(409, `${line.item_code}: invalid tracking type`);
    }

    if (
      serialBatchNumbers.length > MAX_EXCEL_CELL_UTF16 ||
      batchQuantities.length > MAX_EXCEL_CELL_UTF16
    ) {
      throw new DomainError(
        409,
        `${line.item_code}: identifiers exceed Excel cell limit`,
      );
    }

    rows.push([
      line.item_name,
      line.item_code,
      line.unit,
      formatStockQuantity(totalMicros),
      serialActive,
      isProductionBatch,
      serialBatchNumbers,
      batchQuantities,
    ]);
  }

  return rows;
}
