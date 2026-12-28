import 'server-only';

import { formatStockQuantity, parseStockQuantity, stockCodeKey } from '../../lib/stock-quantity';
import type { TrackingType } from '../../types';

/** The parser is deliberately outside this module: only validated form rows enter here. */
export interface SessionReplacementFormRow {
  no?: number;
  itemName: string;
  itemCode: string;
  brand?: string;
  /** `quantity` is the workbook header; `expectedQty` is retained for API callers. */
  quantity?: string | number;
  expectedQty?: string | number;
  unit: string;
  physicalQty: string | number | null;
  status: string;
  expiredDate?: string;
  expirationDate?: string;
  lot?: string;
  keterangan?: string;
  catatan?: string;
  notes?: string;
  operatorNotes?: string;
  trackingType?: TrackingType;
}

export interface SessionReplacementIdentity {
  sessionId: string;
  revision: number;
  itemCodes: string[];
  signature: string;
  issuedAt?: string;
  snapshotNonce?: string;
}

export interface SessionReplacementForm {
  identity: SessionReplacementIdentity;
  rows: SessionReplacementFormRow[];
  sourceForm?: string;
}

export interface SessionReplacementIssue {
  identity: SessionReplacementIdentity;
  issuanceId: string;
  revision: number;
  mutationNonce: string;
  itemCodes: string[];
}

export interface SessionReplacementPreview {
  sessionId: number;
  revision: number;
  changedCount: number;
  rowsHash: string;
  before: SessionReplacementValue[];
  after: SessionReplacementValue[];
  previousAccurateDownloads: number;
  warning: string;
}

export interface SessionReplacementValue {
  itemCode: string;
  itemName: string;
  unit: string;
  expectedQty: string;
  physicalQty: string;
  trackingType: TrackingType;
  tracking: Array<{ identifier: string; quantity: string; expirationDate: string | null }>;
  expiration: Array<{ expirationDate: string; quantity: string }>;
  notes: string | null;
}

export interface SessionReplacementConfirmation {
  typedSessionId: string;
  revision: number;
  nonce?: string;
  rowsHash?: string;
}

interface SessionRow {
  id: number;
  workflow_status: string;
  revision: number;
  verified_revision: number | null;
  mutation_nonce: string;
}
interface IssuanceRow { id: string; revision: number; mutation_nonce: string; item_list_json: string; signature: string; used_at: string | null; invalidated_at: string | null; }
interface LineRow {
  id: number;
  item_code: string;
  item_name: string;
  unit: string;
  expected_micros: number | string;
  counted_micros: number | string | null;
  tracking_type: TrackingType;
  expiration_required: number | null;
  item_notes: string | null;
}
interface TrackingRow {
  line_id: number;
  identifier: string;
  quantity_micros: number | string;
  expiration_date: string | null;
}
interface ExpirationRow { line_id: number; expiration_date: string; quantity_micros: number | string }
interface NormalizedEntry { identifier: string; quantity: bigint; expirationDate: string | null }
interface NormalizedLine {
  line: LineRow;
  physical: bigint;
  tracking: NormalizedEntry[];
  expiration: Array<{ expirationDate: string; quantity: bigint }>;
  notes: string | null;
}

export class SessionReplacementError extends Error {
  readonly status: number;
  readonly details?: Array<{ row?: number; code?: string; message: string }>;
  constructor(message: string, status = 400, details?: Array<{ row?: number; code?: string; message: string }>) {
    super(message);
    this.name = 'SessionReplacementError';
    this.status = status;
    this.details = details;
  }
}

function fail(message: string, status = 400, details?: Array<{ row?: number; code?: string; message: string }>): never {
  throw new SessionReplacementError(message, status, details);
}

function asText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}
// NUL, tab, vertical tab, form feed and carriage return: spreadsheet apps can
// treat a cell containing one of them as a formula or split it.
const FORMULA_CONTROL_CODES = new Set([0x00, 0x09, 0x0b, 0x0c, 0x0d]);
function isUnsafeFormula(value: unknown): boolean {
  const text = asText(value);
  if (/^[=+@]/.test(text)) return true;
  for (let i = 0; i < text.length; i++) {
    if (FORMULA_CONTROL_CODES.has(text.charCodeAt(i))) return true;
  }
  return false;
}
function code(value: unknown): string { return stockCodeKey(asText(value)); }
function micros(value: unknown, label: string): bigint {
  try { return parseStockQuantity(asText(value)); } catch { fail(`Invalid ${label}`); }
}
function positiveMicros(value: unknown, label: string): bigint {
  const result = micros(value, label);
  if (result <= 0n) fail(`${label} must be greater than zero`);
  return result;
}
function dbMicros(value: number | string | null): bigint { return value === null ? 0n : BigInt(String(value)); }
function randomId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
function base64url(bytes: ArrayBuffer): string {
  let binary = ''; for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function utf8(value: string): Uint8Array<ArrayBuffer> { return new TextEncoder().encode(value); }
async function hmac(secret: string, value: string): Promise<string> {
  if (!secret) fail('Replacement signing secret is required', 500);
  const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return base64url(await crypto.subtle.sign('HMAC', key, utf8(value)));
}
async function verifyHmac(secret: string, value: string, signature: string): Promise<boolean> {
  if (!secret || !signature) return false;
  try {
    const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const encoded = signature.replace(/-/g, '+').replace(/_/g, '/');
    const padded = encoded + '='.repeat((4 - encoded.length % 4) % 4);
    const bytes = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
    return await crypto.subtle.verify('HMAC', key, bytes, utf8(value));
  } catch {
    return false;
  }
}
function canonicalOriginal(lines: LineRow[]): string {
  return JSON.stringify(lines.map((line) => ({
    code: code(line.item_code), name: line.item_name, unit: line.unit,
    expected: String(line.expected_micros), tracking: line.tracking_type,
  })));
}
function identityPayload(sessionId: number, revision: number, nonce: string, original: string): string {
  return JSON.stringify({ sessionId: String(sessionId), revision, nonce, original });
}
async function sha256(value: string): Promise<string> {
  return base64url(await crypto.subtle.digest('SHA-256', utf8(value)));
}

async function getSession(db: D1Database, sessionId: number): Promise<SessionRow> {
  const result = await db.prepare(`SELECT id, workflow_status, revision, verified_revision, mutation_nonce FROM stock_count_sessions WHERE id = ?`).bind(sessionId).first() as unknown as SessionRow | null;
  if (!result) fail('Stock Opname session not found', 404);
  return result;
}
async function getLines(db: D1Database, sessionId: number): Promise<{ lines: LineRow[]; tracking: TrackingRow[]; expiration: ExpirationRow[] }> {
  const [lines, tracking, expiration] = await Promise.all([
    db.prepare(`SELECT id, item_code, item_name, unit, expected_micros, counted_micros, tracking_type, expiration_required, item_notes FROM stock_count_lines WHERE session_id = ? ORDER BY line_order, id`).bind(sessionId).all(),
    db.prepare(`SELECT t.line_id, t.identifier, t.quantity_micros, t.expiration_date FROM stock_count_tracking_entries t JOIN stock_count_lines l ON l.id = t.line_id WHERE l.session_id = ? ORDER BY t.line_id, t.id`).bind(sessionId).all(),
    db.prepare(`SELECT e.line_id, e.expiration_date, e.quantity_micros FROM stock_count_expiration_entries e JOIN stock_count_lines l ON l.id = e.line_id WHERE l.session_id = ? ORDER BY e.line_id, e.rowid`).bind(sessionId).all(),
  ]);
  return { lines: lines.results as unknown as LineRow[], tracking: tracking.results as unknown as TrackingRow[], expiration: expiration.results as unknown as ExpirationRow[] };
}
function assertVerified(session: SessionRow): void {
  if (session.workflow_status !== 'verified' || session.verified_revision !== session.revision) fail('Session must be verified at its current revision', 409);
}
function checkUnsafe(row: SessionReplacementFormRow, index: number): void {
  for (const value of [row.itemName, row.itemCode, row.expectedQty ?? row.quantity, row.unit, row.physicalQty, row.status, row.expiredDate ?? row.expirationDate, row.lot, row.keterangan, row.catatan, row.notes, row.operatorNotes]) {
    if (isUnsafeFormula(value)) fail('Unsafe formula or control character in form input', 400, [{ row: index + 1, code: asText(row.itemCode), message: 'Unsafe formula or control character' }]);
  }
}
function parseParts(value: string, allowQuantity: boolean, index: number, itemCode: string): Array<{ identifier: string; quantity: bigint | null }> {
  if (!value.trim()) return [];
  return value.split(';').map((part) => {
    const text = part.trim();
    const match = /^(.*?)(?:\s*\(([^()]*)\))?$/.exec(text);
    if (!match || !match[1].trim()) fail('Invalid tracking identifier', 400, [{ row: index + 1, code: itemCode, message: 'Invalid tracking identifier' }]);
    if (!allowQuantity && match[2] !== undefined) fail('Serial numbers cannot have quantities', 400, [{ row: index + 1, code: itemCode, message: 'Serial quantity is not encodable' }]);
    const identifier = match[1].trim();
    if (identifier === '-' || !identifier) fail('Dash and blank tracking identifiers are not valid', 400, [{ row: index + 1, code: itemCode, message: 'Invalid tracking identifier' }]);
    return { identifier, quantity: match[2] === undefined ? null : positiveMicros(match[2], 'tracking quantity') };
  });
}
function parseDates(value: string, index: number, itemCode: string): Array<{ date: string | null; quantity: bigint | null }> {
  if (!value.trim()) return [];
  return value.split(';').map((part) => {
    const text = part.trim();
    const match = /^(.*?)(?:\s*\(([^()]*)\))?$/.exec(text);
    if (!match || !match[1].trim()) fail('Invalid expiration date', 400, [{ row: index + 1, code: itemCode, message: 'Invalid expiration date' }]);
    const date = match[1].trim();
    if (date !== '-' && !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('Invalid expiration date', 400, [{ row: index + 1, code: itemCode, message: 'Use YYYY-MM-DD or -' }]);
    return { date: date === '-' ? null : date, quantity: match[2] === undefined ? null : positiveMicros(match[2], 'expiration quantity') };
  });
}
function lineMap(lines: LineRow[]): Map<string, LineRow> {
  const result = new Map<string, LineRow>();
  for (const line of lines) result.set(code(line.item_code), line);
  return result;
}

function normalizeRows(rows: SessionReplacementFormRow[], lines: LineRow[]): NormalizedLine[] {
  if (!Array.isArray(rows)) fail('Form rows are required');
  const expected = lineMap(lines), seen = new Set<string>(), normalized: NormalizedLine[] = [];
  const errors: Array<{ row?: number; code?: string; message: string }> = [];
  rows.forEach((row, index) => {
    try {
      checkUnsafe(row, index);
      const itemCode = code(row.itemCode);
      if (!itemCode) fail('Item code is required');
      if (seen.has(itemCode)) fail('Duplicate item code');
      seen.add(itemCode);
      const line = expected.get(itemCode);
      if (!line) fail('Unknown item code');
      if (row.trackingType && row.trackingType !== line.tracking_type) fail('Tracking type was changed');
      if (asText(row.itemName) !== line.item_name || asText(row.unit) !== line.unit) fail('Immutable item fields were changed');
      if (micros(row.expectedQty ?? row.quantity, 'expected quantity') !== dbMicros(line.expected_micros)) fail('Immutable quantity was changed');
      if (asText(row.status).toUpperCase() !== 'SESUAI') fail('Every row must be marked SESUAI');
      if (row.physicalQty === null || asText(row.physicalQty) === '') fail('Physical quantity is required');
      const physical = micros(row.physicalQty, 'physical quantity');
      if (physical < 0n) fail('Physical quantity cannot be negative');
      if (line.tracking_type === 'unknown') fail('Tracking type must be resolved before replacement');
      const parts = parseParts(asText(row.lot), line.tracking_type === 'lot', index, itemCode);
      const dates = parseDates(asText(row.expiredDate ?? row.expirationDate), index, itemCode);
      let tracking: NormalizedEntry[] = [];
      let expiration: Array<{ expirationDate: string; quantity: bigint }> = [];
      if (line.tracking_type === 'none') {
        if (parts.length) fail('An untracked item cannot have tracking identifiers');
        if (dates.length) {
          let dateTotal = 0n;
          const seenDates = new Set<string>();
          for (const date of dates) {
            if (date.date === null || date.quantity === null) fail('Expiration dates for an untracked item need a date and quantity');
            if (seenDates.has(date.date)) fail('Duplicate expiration date');
            seenDates.add(date.date); dateTotal += date.quantity;
            expiration.push({ expirationDate: date.date, quantity: date.quantity });
          }
          if (dateTotal > physical || (line.expiration_required === 1 && dateTotal !== physical)) fail('Expiration quantities must match physical quantity');
        }
      } else if (line.tracking_type === 'serial') {
        if (parts.some((part) => part.quantity !== null)) fail('Serial numbers cannot have quantities');
        if (BigInt(parts.length) * 1_000_000n !== physical) fail('Serial count must equal physical quantity');
        const identifiers = new Set<string>();
        tracking = parts.map((part, partIndex) => {
          const key = code(part.identifier); if (identifiers.has(key)) fail('Duplicate serial number'); identifiers.add(key);
          const date = dates[partIndex]?.date ?? null;
          if (dates.length && dates.length !== parts.length) fail('Serial expiration dates must align with serial numbers');
          return { identifier: part.identifier, quantity: 1_000_000n, expirationDate: date };
        });
      } else {
        if (physical === 0n && parts.length) fail('A tracked zero quantity cannot have identifiers');
        if (physical > 0n && !parts.length) fail('Lot identifiers are required for positive quantity');
        const identifiers = new Set<string>(); let total = 0n;
        tracking = parts.map((part, partIndex) => {
          if (part.quantity === null) fail('Each Lot identifier requires a quantity');
          const key = code(part.identifier); if (identifiers.has(key)) fail('Duplicate Lot identifier'); identifiers.add(key);
          total += part.quantity;
          return { identifier: part.identifier, quantity: part.quantity, expirationDate: dates[partIndex]?.date ?? null };
        });
        if (total !== physical) fail('Lot quantities must sum to physical quantity');
        if (dates.length && dates.length !== parts.length) fail('Lot expiration dates must align with Lots');
        dates.forEach((date, dateIndex) => {
          const quantity = date.quantity;
          if (quantity !== null && quantity !== tracking[dateIndex]?.quantity) fail('Expiration quantity conflicts with its Lot');
          if (date.date !== null) expiration.push({ expirationDate: date.date, quantity: quantity ?? tracking[dateIndex].quantity });
        });
      }
      normalized.push({ line, physical, tracking, expiration, notes: asText(row.catatan ?? row.operatorNotes) || asText(row.notes ?? row.keterangan) || null });
    } catch (error) {
      if (error instanceof SessionReplacementError) errors.push(...(error.details ?? [{ row: index + 1, code: asText(row.itemCode), message: error.message }]));
      else throw error;
    }
  });
  for (const line of lines) if (!seen.has(code(line.item_code))) errors.push({ code: line.item_code, message: 'Item is missing from form' });
  if (errors.length) fail('Session replacement form is invalid', 400, errors);
  return lines.map((line) => normalized.find((item) => item.line.id === line.id)!);
}
function valueOf(item: NormalizedLine): SessionReplacementValue {
  return {
    itemCode: item.line.item_code, itemName: item.line.item_name, unit: item.line.unit,
    expectedQty: formatStockQuantity(dbMicros(item.line.expected_micros)), physicalQty: formatStockQuantity(item.physical),
    trackingType: item.line.tracking_type,
    tracking: item.tracking.map((entry) => ({ identifier: entry.identifier, quantity: formatStockQuantity(entry.quantity), expirationDate: entry.expirationDate })),
    expiration: item.expiration.map((entry) => ({ expirationDate: entry.expirationDate, quantity: formatStockQuantity(entry.quantity) })),
    notes: item.notes,
  };
}
function previousValue(item: NormalizedLine, tracking: TrackingRow[], expiration: ExpirationRow[]): SessionReplacementValue {
  return {
    itemCode: item.line.item_code, itemName: item.line.item_name, unit: item.line.unit,
    expectedQty: formatStockQuantity(dbMicros(item.line.expected_micros)), physicalQty: formatStockQuantity(dbMicros(item.line.counted_micros)), trackingType: item.line.tracking_type,
    tracking: tracking.filter((entry) => entry.line_id === item.line.id).map((entry) => ({ identifier: entry.identifier, quantity: formatStockQuantity(dbMicros(entry.quantity_micros)), expirationDate: entry.expiration_date })),
    expiration: expiration.filter((entry) => entry.line_id === item.line.id).map((entry) => ({ expirationDate: entry.expiration_date, quantity: formatStockQuantity(dbMicros(entry.quantity_micros)) })), notes: item.line.item_notes,
  };
}
function formParts(formOrIdentity: SessionReplacementForm | SessionReplacementIdentity, rows?: SessionReplacementFormRow[]): { identity: SessionReplacementIdentity; rows: SessionReplacementFormRow[]; sourceForm: string } {
  if ('identity' in formOrIdentity) return { identity: formOrIdentity.identity, rows: formOrIdentity.rows, sourceForm: formOrIdentity.sourceForm ?? 'Stok Opname Form' };
  return { identity: formOrIdentity, rows: rows ?? [], sourceForm: 'Stok Opname Form' };
}
async function assertIssuance(db: D1Database, secret: string, session: SessionRow, identity: SessionReplacementIdentity): Promise<{ id: string; original: string }> {
  if (String(session.id) !== identity.sessionId) fail('Form belongs to another session', 409);
  if (session.revision !== identity.revision || (identity.snapshotNonce && identity.snapshotNonce !== session.mutation_nonce)) fail('Form revision or nonce is stale', 409);
  if (session.revision !== identity.revision) fail('Form revision is stale', 409);
  const issuance = await db.prepare(`SELECT id, revision, mutation_nonce, item_list_json, signature, used_at, invalidated_at FROM stock_count_session_replacement_issuances WHERE id = ? AND session_id = ?`).bind(identity.signature, session.id).first() as unknown as IssuanceRow | null;
  // The public identity has no database key. Issuances are therefore looked up by signature.
  const candidates = issuance ? [issuance] : (await db.prepare(`SELECT id, revision, mutation_nonce, item_list_json, signature, used_at, invalidated_at FROM stock_count_session_replacement_issuances WHERE session_id = ? AND revision = ? AND used_at IS NULL AND invalidated_at IS NULL`).bind(session.id, identity.revision).all()).results as unknown as IssuanceRow[];
  const expectedCodes = JSON.parse(candidates[0]?.item_list_json ?? '[]').map((item: { code: string }) => item.code);
  if (identity.itemCodes.length !== expectedCodes.length || identity.itemCodes.some((item, index) => code(item) !== code(expectedCodes[index]))) fail('Form item identity does not match issuance', 409);
  for (const candidate of candidates) {
    if (!candidate || candidate.used_at || candidate.invalidated_at || candidate.mutation_nonce !== session.mutation_nonce) continue;
    const payload = identityPayload(session.id, candidate.revision, candidate.mutation_nonce, candidate.item_list_json);
    if (candidate.signature !== identity.signature || !(await verifyHmac(secret, payload, identity.signature))) continue;
    return { id: candidate.id, original: candidate.item_list_json };
  }
  fail('Form identity is unsigned, stale, foreign or already used', 409);
}

/** Issue an identity for a form whose rows have already been validated by the workbook parser. */
export async function issueSessionReplacement(
  db: D1Database, secret: string, sessionId: number, actor: string, rows: SessionReplacementFormRow[], sourceForm = 'Stok Opname Form',
): Promise<SessionReplacementIssue> {
  const session = await getSession(db, sessionId); assertVerified(session);
  if (!actor.trim()) fail('Actor is required', 400);
  const data = await getLines(db, sessionId);
  const original = canonicalOriginal(data.lines);
  const itemCodes = data.lines.map((line) => line.item_code);
  void rows;
  const signature = await hmac(secret, identityPayload(sessionId, session.revision, session.mutation_nonce, original));
  const id = randomId();
  const issuedAt = new Date().toISOString();
  const result = await db.prepare(`INSERT INTO stock_count_session_replacement_issuances (id, session_id, revision, mutation_nonce, item_list_json, signature, issued_by, source_form, issued_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND workflow_status = 'verified' AND revision = ? AND verified_revision = ? AND mutation_nonce = ?)`).bind(id, sessionId, session.revision, session.mutation_nonce, original, signature, actor, sourceForm, issuedAt, sessionId, session.revision, session.revision, session.mutation_nonce).run();
  if (Number(result.meta?.changes ?? 0) !== 1) fail('Session changed while issuing the form', 409);
  return { identity: { sessionId: String(sessionId), revision: session.revision, itemCodes, signature, issuedAt, snapshotNonce: session.mutation_nonce }, issuanceId: id, revision: session.revision, mutationNonce: session.mutation_nonce, itemCodes };
}

/** Validate an edited form and return a complete before/after preview without writing lines. */
export async function previewSessionReplacement(
  db: D1Database, secret: string, sessionId: number, actor: string, formOrIdentity: SessionReplacementForm | SessionReplacementIdentity, rows?: SessionReplacementFormRow[],
): Promise<SessionReplacementPreview> {
  if (!actor.trim()) fail('Actor is required', 400);
  const form = formParts(formOrIdentity, rows), session = await getSession(db, sessionId); assertVerified(session);
  const issuance = await assertIssuance(db, secret, session, form.identity);
  const data = await getLines(db, sessionId);
  const original = canonicalOriginal(data.lines);
  if (issuance.original !== original) fail('Original stock fields changed since issuance', 409);
  const normalized = normalizeRows(form.rows, data.lines);
  const before = normalized.map((item) => previousValue(item, data.tracking, data.expiration));
  const after = normalized.map(valueOf);
  const rowsHash = await sha256(JSON.stringify(after));
  const changedCount = after.filter((item, index) => JSON.stringify(item) !== JSON.stringify(before[index])).length;
  const exports = await db.prepare(`SELECT COUNT(*) AS count FROM stock_count_export_history WHERE session_id = ? AND revision = ? AND output_type = 'accurate_import'`).bind(sessionId, session.revision).first() as unknown as { count: number } | null;
  return { sessionId, revision: session.revision, changedCount, rowsHash, before, after, previousAccurateDownloads: Number(exports?.count ?? 0), warning: 'This replaces the entire verified result and cannot undo an earlier Accurate import.' };
}

/** Atomically replace the complete verified result after the preview has been reviewed. */
export async function replaceSessionReplacement(
  db: D1Database, secret: string, sessionId: number, actor: string, formOrIdentity: SessionReplacementForm | SessionReplacementIdentity, rowsOrConfirmation?: SessionReplacementFormRow[] | SessionReplacementConfirmation, confirmation?: SessionReplacementConfirmation,
): Promise<SessionReplacementPreview & { toRevision: number }> {
  const rows = Array.isArray(rowsOrConfirmation) ? rowsOrConfirmation : undefined;
  const form = formParts(formOrIdentity, rows);
  const confirmed = confirmation ?? (!Array.isArray(rowsOrConfirmation) ? rowsOrConfirmation : undefined);
  if (!confirmed || confirmed.typedSessionId.trim() !== String(sessionId)) fail('Type the session ID to confirm replacement');
  const session = await getSession(db, sessionId); assertVerified(session);
  if (confirmed.revision !== session.revision) fail('Session revision changed; preview it again', 409);
  if (confirmed.nonce && confirmed.nonce !== session.mutation_nonce) fail('Session nonce changed; preview it again', 409);
  const issuance = await assertIssuance(db, secret, session, form.identity);
  const data = await getLines(db, sessionId);
  const original = canonicalOriginal(data.lines); if (issuance.original !== original) fail('Original stock fields changed since issuance', 409);
  const normalized = normalizeRows(form.rows, data.lines);
  const before = normalized.map((item) => previousValue(item, data.tracking, data.expiration));
  const after = normalized.map(valueOf);
  const rowsHash = await sha256(JSON.stringify(after));
  if (confirmed.rowsHash && confirmed.rowsHash !== rowsHash) fail('Reviewed form content changed; preview it again', 409);
  const changedCount = after.filter((item, index) => JSON.stringify(item) !== JSON.stringify(before[index])).length;
  const previousAccurateDownloads = Number(((await db.prepare(`SELECT COUNT(*) AS count FROM stock_count_export_history WHERE session_id = ? AND revision = ? AND output_type = 'accurate_import'`).bind(sessionId, session.revision).first()) as unknown as { count: number } | null)?.count ?? 0);
  const nextRevision = session.revision + 1, nextNonce = randomId();
  const statements = [
    db.prepare(`UPDATE stock_count_sessions SET revision = ?, verified_revision = ?, mutation_nonce = ?, verified_by = ?, verified_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND workflow_status = 'verified' AND revision = ? AND verified_revision = ? AND mutation_nonce = ?`).bind(nextRevision, nextRevision, nextNonce, actor, sessionId, session.revision, session.revision, session.mutation_nonce),
    db.prepare(`INSERT INTO stock_count_session_replacements (session_id, issuance_id, from_revision, to_revision, actor, source_form, before_json, after_json) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND revision = ? AND mutation_nonce = ?)`).bind(sessionId, issuance.id, session.revision, nextRevision, actor, form.sourceForm, JSON.stringify(before), JSON.stringify(after), sessionId, nextRevision, nextNonce),
    db.prepare(`UPDATE stock_count_session_replacement_issuances SET used_at = CURRENT_TIMESTAMP WHERE id = ? AND session_id = ? AND revision = ? AND mutation_nonce = ?`).bind(issuance.id, sessionId, session.revision, session.mutation_nonce),
    db.prepare(`UPDATE stock_count_session_replacement_issuances SET invalidated_at = CURRENT_TIMESTAMP WHERE session_id = ? AND id <> ? AND invalidated_at IS NULL AND used_at IS NULL AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND revision = ? AND mutation_nonce = ?)`).bind(sessionId, issuance.id, sessionId, nextRevision, nextNonce),
  ];
  for (const item of normalized) {
    statements.push(db.prepare(`DELETE FROM stock_count_tracking_entries WHERE line_id = ? AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND revision = ? AND mutation_nonce = ?)`).bind(item.line.id, sessionId, nextRevision, nextNonce));
    statements.push(db.prepare(`DELETE FROM stock_count_expiration_entries WHERE line_id = ? AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND revision = ? AND mutation_nonce = ?)`).bind(item.line.id, sessionId, nextRevision, nextNonce));
    statements.push(db.prepare(`UPDATE stock_count_lines SET counted_micros = ?, item_notes = ? WHERE id = ? AND session_id = ? AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND revision = ? AND mutation_nonce = ?)`).bind(item.physical.toString(), item.notes, item.line.id, sessionId, sessionId, nextRevision, nextNonce));
    for (const entry of item.tracking) statements.push(db.prepare(`INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros, expiration_date) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND revision = ? AND mutation_nonce = ?)`).bind(item.line.id, entry.identifier, code(entry.identifier), entry.quantity.toString(), entry.expirationDate, sessionId, nextRevision, nextNonce));
    if (item.line.tracking_type === 'none') for (const entry of item.expiration) statements.push(db.prepare(`INSERT INTO stock_count_expiration_entries (line_id, expiration_date, quantity_micros) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND revision = ? AND mutation_nonce = ?)`).bind(item.line.id, entry.expirationDate, entry.quantity.toString(), sessionId, nextRevision, nextNonce));
  }
  const result = await db.batch(statements);
  if (Number(result[0]?.meta?.changes ?? 0) !== 1) fail('Session changed while replacing; no data was written', 409);
  return { sessionId, revision: session.revision, toRevision: nextRevision, changedCount, rowsHash, before, after, previousAccurateDownloads, warning: 'This replaces the entire verified result and cannot undo an earlier Accurate import.' };
}

// Explicit aliases make the small service convenient to call from API adapters.
export const issueStockSessionReplacement = issueSessionReplacement;
export const previewStockSessionReplacement = previewSessionReplacement;
export const replaceStockSessionResult = replaceSessionReplacement;
