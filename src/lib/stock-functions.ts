import * as v from 'valibot';
import {
  CorrectCountPayloadSchema,
  ExpirationEntriesSchema,
  NotesSchema,
  PendingIssuesSchema,
  RecordTrackingPayloadSchema,
  ReturnPayloadSchema,
  ScanPayloadSchema,
  TrackingEntriesSchema,
  TrackingTypeSchema,
} from './input-validation';
import type { Permission } from '../domain';
import { DomainError } from '../server/auth-repository';
import { readPreviousResults, savePreviousResults } from '../server/stock/previous-results';
import { stockCodeKey } from './stock-quantity';
import type { PreviousResults } from './previous-results';
import { listSessionReplacements, previewSessionReplacement, replaceSessionReplacement } from '../server/stock/session-replacement';
import type { ParsedStokOpnameFormWorkbook } from './opname-form';
import { issueSessionReplacement } from '../server/stock/session-replacement';
import type { SessionReplacementFormRow, SessionReplacementIdentity } from '../server/stock/session-replacement';
import {
  executeAuthorizedCall,
  hasPermission,
  optionalString,
  requireBoolean,
  requirePositiveInt,
  requireString,
} from '../server/request';
import {
  assertStockSessionVisible,
  acquireStockCountSession,
  canReviewStockCountSession,
  submitStockCountSession,
  verifyStockCountSession,
  returnStockCountSession,
  deleteStockCountSession,
  getStockCountExportRows,
  getStockCountReconciliationReport,
  getStockCountSessionDetail,
  getStockCountReferenceReview,
  getStockCountExportReadiness,
  getStockCountOpnameFormContent,
  recordVerifiedStockOutput,
  listStockCountExportHistory,
  recordStockCountExport,
  recordStockCountReconciliationReport,
  setStockCountReferenceReuse,
  listStockCountScanEvents,
  listStockCountSessions,
  recordLineTracking,
  setLineExpirationRequired,
  replaceLineExpirationEntries,
  replaceLineTrackingEntries,
  scanStockCount,
  setLinePendingIssues,
  setLineTrackingType,
  setStockCountBlindMode,
  takeoverStockCountSession,
  correctStockCountLine,
} from '../server/stock/repository';
import type {
  AuthUser,
  SessionStatus,
  StockCountEventsResponse,
  StockCountExportRowsResponse,
  StockReconciliationReportResponse,
  StockCountLine,
  StockCountSessionDetail,
  StockCountSessionListResponse,
  StockCountSessionMutationResponse,
  TrackingType,
  WarehouseResult,
} from '../types';

async function requireVisibleSession(
  db: D1Database,
  id: number,
  user: AuthUser,
  permission?: Permission,
): Promise<void> {
  await assertStockSessionVisible(
    db,
    id,
    user.email,
    hasPermission(user, 'opname:read'),
    hasPermission(user, 'opname:read-all'),
  );
  if (permission && !hasPermission(user, permission)) {
    throw new DomainError(403, 'Insufficient permissions');
  }
}

function reviewGrants(user: AuthUser) {
  return { review: hasPermission(user, 'opname:review'), selfApprove: hasPermission(user, 'opname:self-approve') };
}

async function withReviewCapability(db: D1Database, user: AuthUser, detail: StockCountSessionDetail): Promise<StockCountSessionDetail> {
  return { ...detail, can_review: await canReviewStockCountSession(db, detail.id, user.email, reviewGrants(user)) };
}


export async function listStockSessions(
  page = 1,
  token?: string,
): Promise<WarehouseResult<StockCountSessionListResponse>> {
  'use server';
  return executeAuthorizedCall(
    'listStockSessions',
    { mutation: false, permission: ['opname:read', 'opname:read-all'] },
    async ({ bindings, user }) => {
      const safePage = requirePositiveInt(page, 'page');
      const safeToken = optionalString(token, 'token');
      return listStockCountSessions(bindings.DB, safePage, safeToken, {
        actor: user.email,
        readAll: hasPermission(user, 'opname:read-all'),
      });
    },
  );
}

export async function getStockSession(
  id: number,
  token?: string,
): Promise<WarehouseResult<StockCountSessionDetail>> {
  'use server';
  return executeAuthorizedCall(
    'getStockSession',
    { mutation: false },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user);
      const safeToken = optionalString(token, 'token');
      return withReviewCapability(bindings.DB, user, await getStockCountSessionDetail(bindings.DB, sessionId, safeToken, {
        actor: user.email,
      }));
    },
  );
}

export async function getStockReconciliationSession(id: number, token?: string): Promise<WarehouseResult<StockCountSessionDetail>> {
  'use server';
  return executeAuthorizedCall('getStockReconciliationSession', { mutation: false }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user);
    return withReviewCapability(bindings.DB, user, await getStockCountSessionDetail(bindings.DB, sessionId, optionalString(token, 'token'), { actor: user.email, unredact: true }));
  });
}

export async function getPreviousResults(id: number) {
  'use server';
  return executeAuthorizedCall('getPreviousResults', { mutation: false }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user);
    return readPreviousResults(bindings.DB, sessionId);
  });
}

export async function importPreviousResults(id: number, token: string, nonce: string, filename: string, data: PreviousResults) {
  'use server';
  return executeAuthorizedCall('importPreviousResults', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
    const safeToken = requireString(token, 'token', 409);
    const detail = await getStockCountSessionDetail(bindings.DB, sessionId, safeToken, { actor: user.email });
    const codes = new Set(detail.lines.map(line => stockCodeKey(line.item_code)));
    const parsed = v.safeParse(v.strictObject({
      suggestions: v.record(v.string(), v.array(v.strictObject({ identifier: v.string(), expiration_date: v.nullable(v.string()) }))),
      brands: v.record(v.string(), v.string()),
    }), data);
    if (!parsed.success || JSON.stringify(parsed.output).length > 500000 || Object.entries(parsed.output.suggestions).some(([code, entries]) =>
      !codes.has(code) || entries.some(entry => !entry.identifier.trim() || entry.identifier.trim() === '-' || entry.identifier.length > 240 || /[;\r\n]/.test(entry.identifier) ||
        (entry.expiration_date !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(entry.expiration_date) || !Number.isFinite(Date.parse(entry.expiration_date)) || new Date(entry.expiration_date).toISOString().slice(0, 10) !== entry.expiration_date))))) {
      throw new DomainError(422, 'Check the previous results, item codes and dates before importing');
    }
    await savePreviousResults(bindings.DB, sessionId, user.email, safeToken, requireString(nonce, 'nonce', 409), requireString(filename, 'filename', 240), parsed.output);
    return true;
  });
}
/** Issue a Stok Opname Form: the server builds its rows, signs its identity and records the download. */
export async function issueStockOpnameForm(id: number, revision: number, snapshotNonce: string) {
  'use server';
  return executeAuthorizedCall('issueStockOpnameForm', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    const pinnedRevision = requirePositiveInt(revision, 'revision', 409);
    const nonce = requireString(snapshotNonce, 'snapshotNonce', 409);
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:export');
    if (!bindings.JWT_SECRET) throw new DomainError(503, 'Replacement signing is not configured');
    const content = await getStockCountOpnameFormContent(bindings.DB, sessionId, pinnedRevision, nonce);
    const issued = await issueSessionReplacement(bindings.DB, bindings.JWT_SECRET, sessionId, user.email, { revision: pinnedRevision, nonce });
    await recordVerifiedStockOutput(bindings.DB, sessionId, pinnedRevision, nonce, user.email, 'stok_opname_form');
    return { ...content, identity: issued.identity };
  });
}
/** The form arrives from the browser: check its shape before the service validates content. */
function requireReplacementForm(form: unknown): { identity: SessionReplacementIdentity; rows: SessionReplacementFormRow[] } {
  const value = form as { identity?: Record<string, unknown>; rows?: unknown } | null;
  const identity = value?.identity;
  if (!identity || typeof identity !== 'object' || typeof identity.sessionId !== 'string' || typeof identity.signature !== 'string' ||
    typeof identity.revision !== 'number' || !Array.isArray(identity.itemCodes) || identity.itemCodes.some((item) => typeof item !== 'string') ||
    (identity.snapshotNonce !== undefined && typeof identity.snapshotNonce !== 'string')) {
    throw new DomainError(400, 'Form identity is missing or unreadable');
  }
  if (!Array.isArray(value.rows) || !value.rows.length || value.rows.length > 20000 || value.rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) {
    throw new DomainError(400, 'Form rows are missing or unreadable');
  }
  return { identity: identity as unknown as SessionReplacementIdentity, rows: value.rows as SessionReplacementFormRow[] };
}

export async function previewStockSessionReplacement(id: number, form: ParsedStokOpnameFormWorkbook) {
  'use server';
  return executeAuthorizedCall('previewStockSessionReplacement', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:replace');
    if (!bindings.JWT_SECRET) throw new DomainError(503, 'Replacement signing is not configured');
    return previewSessionReplacement(bindings.DB, bindings.JWT_SECRET, sessionId, user.email, requireReplacementForm(form));
  });
}

export async function replaceStockSessionFromForm(id: number, form: ParsedStokOpnameFormWorkbook, confirmation: { typedSessionId: string; revision: number; nonce?: string; rowsHash?: string }) {
  'use server';
  return executeAuthorizedCall('replaceStockSessionFromForm', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:replace');
    if (!bindings.JWT_SECRET) throw new DomainError(503, 'Replacement signing is not configured');
    const value = confirmation as { typedSessionId?: unknown; revision?: unknown; nonce?: unknown; rowsHash?: unknown } | null;
    return replaceSessionReplacement(bindings.DB, bindings.JWT_SECRET, sessionId, user.email, requireReplacementForm(form), {
      typedSessionId: requireString(value?.typedSessionId, 'typedSessionId'),
      revision: requirePositiveInt(value?.revision, 'revision', 409),
      nonce: optionalString(value?.nonce, 'nonce', 409),
      rowsHash: requireString(value?.rowsHash, 'rowsHash', 409),
    });
  });
}

export async function getStockSessionReplacementHistory(id: number) {
  'use server';
  return executeAuthorizedCall('getStockSessionReplacementHistory', { mutation: false }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user);
    if (!(['opname:review', 'opname:self-approve', 'opname:export', 'opname:replace'] as const).some((permission) => hasPermission(user, permission))) throw new DomainError(403, 'Insufficient permissions');
    return listSessionReplacements(bindings.DB, sessionId);
  });
}

export async function getStockReferenceReview(id: number) {
  'use server';
  return executeAuthorizedCall('getStockReferenceReview', { mutation: false }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user);
    if (!hasPermission(user, 'opname:review') && !hasPermission(user, 'opname:self-approve')) throw new DomainError(403, 'Insufficient permissions');
    return getStockCountReferenceReview(bindings.DB, sessionId);
  });
}

export async function getStockExportReadiness(id: number) {
  'use server';
  return executeAuthorizedCall('getStockExportReadiness', { mutation: false }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user);
    if (!hasPermission(user, 'opname:review') && !hasPermission(user, 'opname:self-approve') && !hasPermission(user, 'opname:export')) throw new DomainError(403, 'Insufficient permissions');
    return getStockCountExportReadiness(bindings.DB, sessionId);
  });
}

export async function setStockReferenceReuse(id: number, lineId: number, token: string, confirmed: boolean, confirmedUnit: string, snapshotNonce: string) {
  'use server';
  return executeAuthorizedCall('setStockReferenceReuse', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user);
    if (!hasPermission(user, 'opname:review') && !hasPermission(user, 'opname:self-approve')) throw new DomainError(403, 'Insufficient permissions');
    return setStockCountReferenceReuse(bindings.DB, sessionId, requirePositiveInt(lineId, 'lineId'), requireBoolean(confirmed, 'confirmed'), confirmed ? requireString(confirmedUnit, 'confirmedUnit') : '', requireString(snapshotNonce, 'snapshotNonce', 409), user.email, requireString(token, 'token', 409));
  });
}

export async function listStockEvents(
  id: number,
  limit = 100,
): Promise<WarehouseResult<StockCountEventsResponse>> {
  'use server';
  return executeAuthorizedCall(
    'listStockEvents',
    { mutation: false },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user);
      if (typeof limit !== 'number' || !Number.isSafeInteger(limit)) {
        throw new DomainError(400, 'limit must be an integer');
      }
      const items = await listStockCountScanEvents(
        bindings.DB,
        sessionId,
        limit,
      );
      return { items };
    },
  );
}

export async function scanStockSession(
  id: number,
  token: string,
  code: string,
  quantity?: string,
): Promise<WarehouseResult<StockCountLine>> {
  'use server';
  return executeAuthorizedCall(
    'scanStockSession',
    { mutation: true },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
      const parsed = v.safeParse(ScanPayloadSchema, { code, qty: quantity ?? '1' });
      if (!parsed.success) throw new DomainError(422, parsed.issues[0]?.message ?? 'invalid scan payload');
      const lockToken = requireString(token, 'token', 409);
      const scannedCode = parsed.output.code;
      const safeQty = parsed.output.qty;
      return scanStockCount(
        bindings.DB,
        sessionId,
        scannedCode,
        user.email,
        lockToken,
        safeQty,
        {
          readOwn: hasPermission(user, 'opname:read'),
          readAll: hasPermission(user, 'opname:read-all'),
          canWrite: hasPermission(user, 'opname:write'),
        },
      );
    },
  );
}

export async function correctStockLine(
  id: number,
  lineId: number,
  token: string,
  countedQty: string,
): Promise<WarehouseResult<StockCountLine>> {
  'use server';
  return executeAuthorizedCall(
    'correctStockLine',
    { mutation: true },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
      const targetLineId = requirePositiveInt(lineId, 'lineId');
      const parsed = v.safeParse(CorrectCountPayloadSchema, { countedQty });
      if (!parsed.success) throw new DomainError(422, parsed.issues[0]?.message ?? 'invalid counted quantity');
      const lockToken = requireString(token, 'token', 409);
      const qty = parsed.output.countedQty;
      return correctStockCountLine(
        bindings.DB,
        sessionId,
        targetLineId,
        qty,
        user.email,
        lockToken,
      );
    },
  );
}

export async function setStockTracking(
  id: number,
  lineId: number,
  token: string,
  trackingType: Exclude<TrackingType, 'unknown'>,
): Promise<WarehouseResult<StockCountLine>> {
  'use server';
  return executeAuthorizedCall(
    'setStockTracking',
    { mutation: true },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
      const targetLineId = requirePositiveInt(lineId, 'lineId');
      const lockToken = requireString(token, 'token', 409);
      const parsed = v.safeParse(TrackingTypeSchema, trackingType);
      if (!parsed.success) throw new DomainError(422, 'invalid tracking type');
      const nextTracking = parsed.output;
      return setLineTrackingType(
        bindings.DB,
        sessionId,
        targetLineId,
        nextTracking,
        user.email,
        lockToken,
        hasPermission(user, 'opname:review'),
      );
    },
  );
}

export async function replaceStockTrackingEntries(
  id: number,
  lineId: number,
  token: string,
  entries: Array<{ identifier: string; quantity: string; expiration_date?: string | null }>,
  expectedEntries: Array<{ identifier: string; quantity: string; expiration_date?: string | null }>,
  derive?: { mode: 'derive'; expected_count: string | null },
): Promise<WarehouseResult<StockCountLine>> {
  'use server';
  return executeAuthorizedCall(
    'replaceStockTrackingEntries',
    { mutation: true },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
      const targetLineId = requirePositiveInt(lineId, 'lineId');
      const lockToken = requireString(token, 'token', 409);
      const parsed = v.safeParse(TrackingEntriesSchema, entries);
      const expected = v.safeParse(TrackingEntriesSchema, expectedEntries);
      const deriveResult = v.safeParse(v.optional(v.strictObject({ mode: v.literal('derive'), expected_count: v.nullable(v.string()) })), derive);
      if (!parsed.success || !expected.success || !deriveResult.success) {
        throw new DomainError(422, 'invalid tracking entry');
      }
      return replaceLineTrackingEntries(
        bindings.DB,
        sessionId,
        targetLineId,
        parsed.output,
        expected.output,
        deriveResult.output,
        user.email,
        lockToken,
      );
    },
  );
}

export async function recordStockTracking(
  id: number,
  lineId: number,
  token: string,
  entry: { identifier: string; quantity: string; mode: 'count' | 'attach'; expiration_date?: string | null },
): Promise<WarehouseResult<StockCountLine>> {
  'use server';
  return executeAuthorizedCall('recordStockTracking', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
    const targetLineId = requirePositiveInt(lineId, 'lineId');
    const lockToken = requireString(token, 'token', 409);
    const parsed = v.safeParse(RecordTrackingPayloadSchema, entry);
    if (!parsed.success) throw new DomainError(422, parsed.issues[0]?.message ?? 'invalid tracking entry');
    return recordLineTracking(bindings.DB, sessionId, targetLineId, parsed.output, user.email, lockToken);
  });
}

export async function replaceStockExpirationEntries(id: number, lineId: number, token: string, entries: Array<{ expiration_date: string; quantity: string }>, expectedEntries: Array<{ expiration_date: string; quantity: string }>): Promise<WarehouseResult<StockCountLine>> {
  'use server';
  return executeAuthorizedCall('replaceStockExpirationEntries', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
    const parsed = v.safeParse(ExpirationEntriesSchema, entries);
    const expected = v.safeParse(ExpirationEntriesSchema, expectedEntries);
    if (!parsed.success || !expected.success) throw new DomainError(422, 'invalid expiration entry');
    return replaceLineExpirationEntries(bindings.DB, sessionId, requirePositiveInt(lineId, 'lineId'), parsed.output, expected.output, user.email, requireString(token, 'token', 409));
  });
}

export async function setStockExpirationRequired(id: number, lineId: number, token: string, required: boolean): Promise<WarehouseResult<StockCountLine>> {
  'use server';
  return executeAuthorizedCall('setStockExpirationRequired', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
    return setLineExpirationRequired(bindings.DB, sessionId, requirePositiveInt(lineId, 'lineId'), requireBoolean(required, 'required'), user.email, requireString(token, 'token', 409));
  });
}

export async function takeOverStockSession(
  id: number,
): Promise<WarehouseResult<StockCountSessionMutationResponse>> {
  'use server';
  return executeAuthorizedCall(
    'takeOverStockSession',
    { mutation: true },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
      if (!hasPermission(user, 'opname:override-lock')) {
        throw new DomainError(403, 'Insufficient permissions');
      }
      return takeoverStockCountSession(bindings.DB, sessionId, user.email);
    },
  );
}

export async function deleteStockSession(
  id: number,
  expectedStatus: SessionStatus,
): Promise<WarehouseResult<void>> {
  'use server';
  return executeAuthorizedCall(
    'deleteStockSession',
    { mutation: true },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user);
      const statusResult = v.safeParse(v.picklist(['active', 'submitted', 'verified', 'completed']), expectedStatus);
      if (!statusResult.success) throw new DomainError(400, 'invalid stock count session status');
      await deleteStockCountSession(bindings.DB, sessionId, statusResult.output, {
        actor: user.email,
        deleteAll: hasPermission(user, 'opname:delete-all'),
      });
    },
  );
}

export async function saveStockItemNotes(id: number, lineId: number, token: string, nonce: string, notes: string) {
  'use server';
  return executeAuthorizedCall('saveStockItemNotes', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
    const parsedNotes = v.safeParse(NotesSchema, notes);
    if (!parsedNotes.success) throw new DomainError(422, parsedNotes.issues[0]?.message ?? 'invalid notes');
    const next = crypto.randomUUID();
    const db = bindings.DB;
    const statements = await db.batch([
      db.prepare(`UPDATE stock_count_sessions SET mutation_nonce = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND workflow_status = 'active' AND lock_token = ? AND locked_by COLLATE NOCASE = ? AND mutation_nonce = ?
        AND EXISTS (SELECT 1 FROM stock_count_lines WHERE session_id = ? AND id = ?)`)
        .bind(next, sessionId, requireString(token, 'token', 409), user.email, requireString(nonce, 'nonce', 409), sessionId, requirePositiveInt(lineId, 'lineId')),
      db.prepare(`UPDATE stock_count_lines SET item_notes = ? WHERE session_id = ? AND id = ?
        AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`)
        .bind(parsedNotes.output || null, sessionId, lineId, sessionId, next),
      db.prepare(`INSERT OR IGNORE INTO stock_count_contributors (session_id, actor)
        SELECT id, ? FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?`).bind(user.email, sessionId, next),
    ]);
    if (!statements[0].meta.changes) throw new DomainError(409, 'The session changed. Refresh before saving the note.');
    return true;
  });
}

export async function replaceStockPendingIssues(
  id: number,
  lineId: number,
  token: string,
  issues: Array<{ reference: string; quantity: string; recipient: string; direction?: 'receipt' | 'dispatch'; arrival_date?: string | null; notes?: string | null; expiration_date?: string | null; tracking_entries?: Array<{ identifier: string; quantity: string; expiration_date?: string | null }> }>,
): Promise<WarehouseResult<StockCountLine>> {
  'use server';
  return executeAuthorizedCall(
    'replaceStockPendingIssues',
    { mutation: true },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
      const targetLineId = requirePositiveInt(lineId, 'lineId');
      const lockToken = requireString(token, 'token', 409);
      const parsed = v.safeParse(PendingIssuesSchema, issues);
      if (!parsed.success) {
        throw new DomainError(422, 'invalid pending issue');
      }
      return setLinePendingIssues(
        bindings.DB,
        sessionId,
        targetLineId,
        parsed.output,
        user.email,
        lockToken,
      );
    },
  );
}

export async function setStockBlindMode(
  id: number,
  token: string,
  blindMode: boolean,
): Promise<WarehouseResult<StockCountSessionDetail>> {
  'use server';
  return executeAuthorizedCall(
    'setStockBlindMode',
    { mutation: true },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:review');
      const lockToken = requireString(token, 'token', 409);
      const nextBlind = requireBoolean(blindMode, 'blindMode');
      return setStockCountBlindMode(
        bindings.DB,
        sessionId,
        nextBlind,
        user.email,
        lockToken,
      );
    },
  );
}

export async function submitStockSession(id: number, token: string, revision: number): Promise<WarehouseResult<StockCountSessionDetail>> {
  'use server';
  return executeAuthorizedCall('submitStockSession', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
    const detail = await submitStockCountSession(bindings.DB, sessionId, requirePositiveInt(revision, 'revision'), user.email, requireString(token, 'token', 409));
    return withReviewCapability(bindings.DB, user, detail);
  });
}

export async function verifyStockSession(id: number, revision: number): Promise<WarehouseResult<StockCountSessionDetail>> {
  'use server';
  return executeAuthorizedCall('verifyStockSession', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user);
    const detail = await verifyStockCountSession(bindings.DB, sessionId, requirePositiveInt(revision, 'revision'), user.email, reviewGrants(user));
    return withReviewCapability(bindings.DB, user, detail);
  });
}

export async function returnStockSession(id: number, revision: number, edit: boolean, reason?: string, exportAcknowledgement?: number): Promise<WarehouseResult<StockCountSessionMutationResponse>> {
  'use server';
  return executeAuthorizedCall('returnStockSession', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user);
    const parsed = v.safeParse(ReturnPayloadSchema, { edit, reason, exportAcknowledgement });
    if (!parsed.success) throw new DomainError(422, parsed.issues[0]?.message ?? 'invalid return payload');
    const wantsEdit = parsed.output.edit;
    if (wantsEdit && !hasPermission(user, 'opname:write')) throw new DomainError(403, 'Import & Count permission is required to edit');
    const result = await returnStockCountSession(bindings.DB, sessionId, requirePositiveInt(revision, 'revision'), user.email, reviewGrants(user), wantsEdit, parsed.output.reason, parsed.output.exportAcknowledgement);
    return { ...result, session: await withReviewCapability(bindings.DB, user, result.session) };
  });
}

export async function acquireStockSession(id: number): Promise<WarehouseResult<StockCountSessionMutationResponse>> {
  'use server';
  return executeAuthorizedCall('acquireStockSession', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
    const result = await acquireStockCountSession(bindings.DB, sessionId, user.email);
    return { ...result, session: await withReviewCapability(bindings.DB, user, result.session) };
  });
}

export async function getStockExportRows(
  id: number,
  revision?: number,
  snapshotNonce?: string,
): Promise<WarehouseResult<StockCountExportRowsResponse>> {
  'use server';
  return executeAuthorizedCall(
    'getStockExportRows',
    { mutation: false },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:export');
      if (revision === undefined || !snapshotNonce) throw new DomainError(409, 'Export is unavailable without the verified snapshot');
      return getStockCountExportRows(bindings.DB, sessionId, requirePositiveInt(revision, 'revision'), requireString(snapshotNonce, 'snapshotNonce', 409));
    },
  );
}

export async function getStockExportHistory(id: number) {
  'use server';
  return executeAuthorizedCall('getStockExportHistory', { mutation: false }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user);
    return listStockCountExportHistory(bindings.DB, sessionId);
  });
}

export async function recordStockExport(id: number, revision: number, snapshotNonce: string) {
  'use server';
  return executeAuthorizedCall('recordStockExport', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:export');
    await recordStockCountExport(bindings.DB, sessionId, requirePositiveInt(revision, 'revision'), requireString(snapshotNonce, 'snapshotNonce', 409), user.email);
    return true;
  });
}

export async function getStockReconciliationReport(
  id: number,
  revision?: number,
  snapshotNonce?: string,
): Promise<WarehouseResult<StockReconciliationReportResponse>> {
  'use server';
  return executeAuthorizedCall('getStockReconciliationReport', { mutation: false }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:export');
    if (revision === undefined || !snapshotNonce) throw new DomainError(409, 'Reconciliation Report is unavailable without the verified snapshot');
    return getStockCountReconciliationReport(bindings.DB, sessionId, requirePositiveInt(revision, 'revision'), requireString(snapshotNonce, 'snapshotNonce', 409));
  });
}

export async function recordStockReconciliationReport(id: number, revision: number, snapshotNonce: string) {
  'use server';
  return executeAuthorizedCall('recordStockReconciliationReport', { mutation: true }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:export');
    await recordStockCountReconciliationReport(bindings.DB, sessionId, requirePositiveInt(revision, 'revision'), requireString(snapshotNonce, 'snapshotNonce', 409), user.email);
    return true;
  });
}
