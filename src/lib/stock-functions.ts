import * as v from 'valibot';
import type { Permission } from '../domain';
import { DomainError } from '../server/auth-repository';
import {
  executeAuthorizedCall,
  hasPermission,
  optionalString,
  requireBoolean,
  requirePositiveInt,
  requireString,
} from '../server/request';
import {
  completeStockCountSession,
  assertStockSessionVisible,
  deleteStockCountSession,
  getStockCountExportRows,
  getStockCountSessionDetail,
  getStockCountReferenceReview,
  listStockCountScanEvents,
  listStockCountSessions,
  reopenStockCountSession,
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

const TrackingEntriesSchema = v.array(
  v.strictObject({
    identifier: v.string(),
    quantity: v.string(),
    expiration_date: v.optional(v.nullable(v.string())),
  }),
);
const ExpirationEntriesSchema = v.array(v.strictObject({ expiration_date: v.string(), quantity: v.string() }));

const PendingIssuesSchema = v.array(
  v.strictObject({
    reference: v.string(),
    quantity: v.string(),
    recipient: v.string(),
    notes: v.optional(v.nullable(v.string())),
    expiration_date: v.optional(v.nullable(v.string())),
    tracking_entries: v.optional(TrackingEntriesSchema),
  }),
);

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
      return getStockCountSessionDetail(bindings.DB, sessionId, safeToken, {
        actor: user.email,
      });
    },
  );
}

export async function getStockReconciliationSession(id: number, token?: string): Promise<WarehouseResult<StockCountSessionDetail>> {
  'use server';
  return executeAuthorizedCall('getStockReconciliationSession', { mutation: false }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user);
    return getStockCountSessionDetail(bindings.DB, sessionId, optionalString(token, 'token'), { actor: user.email, unredact: true });
  });
}

export async function getStockReferenceReview(id: number) {
  'use server';
  return executeAuthorizedCall('getStockReferenceReview', { mutation: false }, async ({ bindings, user }) => {
    const sessionId = requirePositiveInt(id, 'id');
    await requireVisibleSession(bindings.DB, sessionId, user, 'opname:review');
    return getStockCountReferenceReview(bindings.DB, sessionId);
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
      const lockToken = requireString(token, 'token', 409);
      const scannedCode = requireString(code, 'code', 422);
      const safeQty = optionalString(quantity, 'quantity');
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
      const lockToken = requireString(token, 'token', 409);
      const qty = requireString(countedQty, 'countedQty', 422);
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
      const nextTracking = requireString(trackingType, 'trackingType', 422);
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
    const parsed = v.safeParse(v.strictObject({ identifier: v.string(), quantity: v.string(), mode: v.picklist(['count', 'attach']), expiration_date: v.optional(v.nullable(v.string())) }), entry);
    if (!parsed.success) throw new DomainError(422, 'invalid tracking entry');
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

export async function completeStockSession(
  id: number,
  token: string,
): Promise<WarehouseResult<StockCountSessionDetail>> {
  'use server';
  return executeAuthorizedCall(
    'completeStockSession',
    { mutation: true },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:write');
      const lockToken = requireString(token, 'token', 409);
      return completeStockCountSession(
        bindings.DB,
        sessionId,
        user.email,
        lockToken,
      );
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
      if (expectedStatus !== 'active' && expectedStatus !== 'completed') {
        throw new DomainError(400, 'invalid stock count session status');
      }
      await deleteStockCountSession(bindings.DB, sessionId, expectedStatus, {
        actor: user.email,
        deleteAll: hasPermission(user, 'opname:delete-all'),
      });
    },
  );
}

export async function replaceStockPendingIssues(
  id: number,
  lineId: number,
  token: string,
  issues: Array<{ reference: string; quantity: string; recipient: string; notes?: string | null; expiration_date?: string | null; tracking_entries?: Array<{ identifier: string; quantity: string; expiration_date?: string | null }> }>,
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

export async function reopenStockSession(
  id: number,
): Promise<WarehouseResult<StockCountSessionMutationResponse>> {
  'use server';
  return executeAuthorizedCall(
    'reopenStockSession',
    { mutation: true },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:review');
      return reopenStockCountSession(bindings.DB, sessionId, user.email);
    },
  );
}

export async function getStockExportRows(
  id: number,
): Promise<WarehouseResult<StockCountExportRowsResponse>> {
  'use server';
  return executeAuthorizedCall(
    'getStockExportRows',
    { mutation: false },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      await requireVisibleSession(bindings.DB, sessionId, user, 'opname:export');
      return getStockCountExportRows(bindings.DB, sessionId);
    },
  );
}
