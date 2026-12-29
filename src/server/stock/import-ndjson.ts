import 'server-only';
import {
  codePointLength,
  parseStockQuantity,
  stockCodeKey,
} from '../../lib/stock-quantity';
import type { WarehouseImportMetadata } from '../../types';
import { DomainError } from '../auth-repository';
import { JsonTupleChunker } from './json-chunks';

const MAX_IMPORT_BYTES = 32 * 1024 * 1024;
const MAX_LINE_BYTES = 4096;
const MAX_IMPORT_ITEMS = 20_000;

const RFC3339_RE =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/;

function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 1:
    case 3:
    case 5:
    case 7:
    case 8:
    case 10:
    case 12:
      return 31;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    case 2:
      return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
        ? 29
        : 28;
    default:
      return 0;
  }
}

export function normalizeStrictRfc3339(raw: string): string {
  const match = RFC3339_RE.exec(raw);
  if (!match) {
    throw new DomainError(422, 'snapshot_at must be valid RFC3339');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const frac = match[7] ? match[7].slice(0, 3).padEnd(3, '0') : '000';
  const ms = Number(frac);

  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new DomainError(422, 'snapshot_at has invalid calendar date');
  }
  if (hour > 23 || minute > 59 || second > 59) {
    throw new DomainError(422, 'snapshot_at has invalid time');
  }

  let offsetMinutes = 0;
  if (match[8]) {
    const offHour = Number(match[9]);
    const offMin = Number(match[10]);
    if (offHour > 23 || offMin > 59) {
      throw new DomainError(422, 'snapshot_at has invalid offset');
    }
    offsetMinutes = (match[8] === '+' ? 1 : -1) * (offHour * 60 + offMin);
  }

  const utcMs =
    Date.UTC(year, month - 1, day, hour, minute, second, ms) -
    offsetMinutes * 60_000;
  const date = new Date(utcMs);
  if (Number.isNaN(date.getTime())) {
    throw new DomainError(422, 'snapshot_at must be valid RFC3339');
  }
  return date.toISOString().replace(/\.000Z$/, 'Z');
}

function assertExactStringFields(
  obj: unknown,
  expectedKeys: readonly string[],
  label: string,
): Record<string, string> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new DomainError(422, `${label} must be a JSON object`);
  }
  const record = obj as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== expectedKeys.length) {
    throw new DomainError(422, `${label} has unexpected fields`);
  }
  const out: Record<string, string> = {};
  for (const key of expectedKeys) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      throw new DomainError(422, `${label} missing ${key}`);
    }
    const val = record[key];
    if (typeof val !== 'string') {
      throw new DomainError(422, `${label}.${key} must be a string`);
    }
    out[key] = val;
  }
  return out;
}

function sanitizeBasename(rawFilename: string): string {
  const trimmed = rawFilename.trim();
  const segments = trimmed.split(/[/\\]/);
  const base = (segments[segments.length - 1] ?? '').trim();
  if (!base || base === '.' || base === '..') {
    throw new DomainError(422, 'source_filename is required');
  }
  return base;
}

export interface ImportedReference {
  source_filename: string; item_code: string | null; item_name: string; identity_source: string;
  source_group_row: number; source_warehouse: string | null; source_cutoff: string | null; source_unit: string | null;
  entries: string[];
}

export async function parseStockImport(
  body: ReadableStream<Uint8Array>,
): Promise<{ metadata: WarehouseImportMetadata; chunks: string[]; references: ImportedReference[] }> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const lineBuf = new Uint8Array(MAX_LINE_BYTES + 1); // +1 allows trailing CR before LF
  let lineLen = 0;
  let totalBytes = 0;

  let metadata: WarehouseImportMetadata | null = null;
  let itemCount = 0;
  const seenCodes = new Set<string>();
  const chunker = new JsonTupleChunker();
  let referenceChunker = new JsonTupleChunker();
  let reference: Omit<ImportedReference, 'entries'> | null = null;
  const references: ImportedReference[] = [];
  let referenceCount = 0;

  const processLine = (length: number) => {
    let effectiveLength = length;
    if (effectiveLength > 0 && lineBuf[effectiveLength - 1] === 0x0d) {
      effectiveLength--;
    }
    if (effectiveLength > MAX_LINE_BYTES) {
      throw new DomainError(413, 'Import line exceeds 4 KiB limit');
    }
    if (effectiveLength === 0) {
      throw new DomainError(422, 'Blank NDJSON records are not allowed');
    }

    let text: string;
    try {
      text = decoder.decode(lineBuf.subarray(0, effectiveLength));
    } catch {
      throw new DomainError(422, 'Invalid UTF-8 in import stream');
    }

    if (!text.trim()) {
      throw new DomainError(422, 'Blank NDJSON records are not allowed');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new DomainError(422, 'Invalid JSON in import stream');
    }

    if (metadata === null) {
      const hasCompany = !!parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.prototype.hasOwnProperty.call(parsed, 'company_name');
      const fields = assertExactStringFields(
        parsed,
        hasCompany ? ['warehouse_name', 'snapshot_at', 'source_filename', 'company_name'] : ['warehouse_name', 'snapshot_at', 'source_filename'],
        'metadata',
      );
      const companyName = hasCompany ? fields.company_name.trim().slice(0, 240) : '';
      const warehouseName = fields.warehouse_name.trim();
      if (!warehouseName) {
        throw new DomainError(422, 'warehouse_name is required');
      }
      const snapshotAt = normalizeStrictRfc3339(fields.snapshot_at.trim());
      const sourceFilename = sanitizeBasename(fields.source_filename);
      metadata = {
        warehouse_name: warehouseName,
        snapshot_at: snapshotAt,
        source_filename: sourceFilename,
        ...(companyName ? { company_name: companyName } : {}),
      };
      return;
    }

    const kind = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>).kind : undefined;
    if (kind === 'reference') {
      if (!itemCount || references.length >= MAX_IMPORT_ITEMS) throw new DomainError(422, 'Reference must follow Snapshot rows');
      if (reference) { references.push({ ...reference, entries: referenceChunker.finish() }); referenceChunker = new JsonTupleChunker(); }
      const keys = ['kind', 'source_filename', 'item_code', 'item_name'];
      if (parsed && typeof parsed === 'object' && 'identity_source' in parsed) keys.push('identity_source');
      if (parsed && typeof parsed === 'object' && 'source_group_row' in parsed) keys.push('source_group_row');
      for (const key of ['source_warehouse', 'source_cutoff', 'source_unit']) if (parsed && typeof parsed === 'object' && key in parsed) keys.push(key);
      const fields = assertExactStringFields(parsed, keys, 'reference');
      if (fields.identity_source && !['report', 'manual'].includes(fields.identity_source)) throw new DomainError(422, 'Invalid reference identity source');
      if (codePointLength(fields.item_code) > 30 || codePointLength(fields.item_name) > 240) throw new DomainError(422, 'Reference item identity is too long');
      const groupRow = fields.source_group_row ? Number(fields.source_group_row) : 5;
      if (!Number.isSafeInteger(groupRow) || groupRow < 1) throw new DomainError(422, 'Invalid reference group row');
      const cutoff = fields.source_cutoff?.trim() || null;
      if (cutoff && (!/^\d{4}-\d{2}-\d{2}$/.test(cutoff) || Number.isNaN(Date.parse(`${cutoff}T00:00:00Z`)) || new Date(`${cutoff}T00:00:00Z`).toISOString().slice(0, 10) !== cutoff)) throw new DomainError(422, 'Invalid reference cutoff');
      reference = { source_filename: sanitizeBasename(fields.source_filename), item_code: fields.item_code.trim() || null, item_name: fields.item_name.trim(), identity_source: fields.identity_source ?? 'report', source_group_row: groupRow, source_warehouse: fields.source_warehouse?.trim() || null, source_cutoff: cutoff, source_unit: fields.source_unit?.trim() || null };
      return;
    }
    if (kind === 'reference_entry') {
      if (!reference || ++referenceCount > MAX_IMPORT_ITEMS) throw new DomainError(422, 'Reference entries require a report and must not exceed 20,000 rows');
      const fields = assertExactStringFields(parsed, ['kind', 'identifier', 'quantity', 'expiration_date', 'source_row'], 'reference entry');
      const identifier = fields.identifier.trim();
      const sourceRow = Number(fields.source_row);
      if (!identifier || codePointLength(identifier) > 240 || !Number.isSafeInteger(sourceRow) || sourceRow < 1) throw new DomainError(422, 'Invalid reference identifier or source row');
      let quantity: bigint;
      try { quantity = parseStockQuantity(fields.quantity); } catch { throw new DomainError(422, 'Invalid reference quantity'); }
      const date = fields.expiration_date;
      if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date)) throw new DomainError(422, 'Invalid reference expiration date');
      referenceChunker.push([identifier, quantity.toString(), date || null, sourceRow]);
      return;
    }
    if (reference) throw new DomainError(422, 'Snapshot rows must precede the reference');

    if (itemCount >= MAX_IMPORT_ITEMS) {
      throw new DomainError(413, 'Import exceeds 20,000 item limit');
    }

    const native = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'snapshot_tracking_type' in parsed;
    const row = assertExactStringFields(parsed, native
      ? ['item_code', 'item_name', 'unit', 'expected_qty', 'snapshot_tracking_type', 'snapshot_expiration_required']
      : ['item_code', 'item_name', 'unit', 'expected_qty'], `row ${itemCount + 1}`);
    if (native && (!['unknown', 'none', 'lot', 'serial'].includes(row.snapshot_tracking_type) || !['', '0', '1'].includes(row.snapshot_expiration_required))) throw new DomainError(422, 'Invalid Snapshot tracking or expiration flag');
    const itemCode = row.item_code.trim();
    const itemName = row.item_name.trim();
    const unit = row.unit.trim();
    const expectedQty = row.expected_qty.trim();

    if (!itemCode || !itemName || !unit || !expectedQty) {
      throw new DomainError(
        422,
        `row ${itemCount + 1}: item_code, item_name, unit, and expected_qty are required`,
      );
    }
    if (codePointLength(itemName) > 240) {
      throw new DomainError(
        422,
        `row ${itemCount + 1}: item_name exceeds 240 characters`,
      );
    }
    if (codePointLength(itemCode) > 30) {
      throw new DomainError(
        422,
        `row ${itemCount + 1}: item_code exceeds 30 characters`,
      );
    }
    if (codePointLength(unit) > 7) {
      throw new DomainError(
        422,
        `row ${itemCount + 1}: unit exceeds 7 characters`,
      );
    }

    let expectedMicros: bigint;
    try {
      expectedMicros = parseStockQuantity(expectedQty);
    } catch {
      throw new DomainError(
        422,
        `row ${itemCount + 1}: invalid expected_qty`,
      );
    }

    const codeKey = stockCodeKey(itemCode);
    if (seenCodes.has(codeKey)) {
      throw new DomainError(422, `duplicate item code: ${itemCode}`);
    }
    seenCodes.add(codeKey);

    const tuple: (string | number | null)[] = [itemCount, codeKey, itemCode, itemName, unit, expectedMicros.toString()];
    if (native) tuple.push(row.snapshot_tracking_type, row.snapshot_expiration_required === '' ? null : Number(row.snapshot_expiration_required));
    chunker.push(tuple);
    itemCount++;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > MAX_IMPORT_BYTES) {
        throw new DomainError(413, 'Import payload exceeds 32 MiB limit');
      }

      for (let i = 0; i < value.byteLength; i++) {
        const b = value[i];
        if (b === 0x0a) {
          processLine(lineLen);
          lineLen = 0;
        } else {
          if (lineLen >= MAX_LINE_BYTES + 1) {
            throw new DomainError(413, 'Import line exceeds 4 KiB limit');
          }
          lineBuf[lineLen++] = b;
        }
      }
    }

    if (lineLen > 0) {
      processLine(lineLen);
      lineLen = 0;
    }

    if (metadata === null || itemCount === 0) {
      throw new DomainError(
        422,
        'Import must contain metadata and at least one item row',
      );
    }

    const finalReference = reference as Omit<ImportedReference, 'entries'> | null;
    if (finalReference) references.push({ ...finalReference, entries: referenceChunker.finish() });
    return {
      metadata,
      chunks: chunker.finish(),
      references,
    };
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  } finally {
    reader.releaseLock();
  }
}
