import * as v from 'valibot';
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
  getStockCountExportRows,
  getStockCountSessionDetail,
  listStockCountScanEvents,
  listStockCountSessions,
  reopenStockCountSession,
  replaceLineTrackingEntries,
  scanStockCount,
  setLinePendingIssues,
  setLineTrackingType,
  setStockCountBlindMode,
  takeoverStockCountSession,
  correctStockCountLine,
} from '../server/stock/repository';
import type {
  StockCountEventsResponse,
  StockCountExportRowsResponse,
  StockCountLine,
  StockCountSessionDetail,
  StockCountSessionListResponse,
  StockCountSessionMutationResponse,
  TrackingType,
  WarehouseResult,
} from '../types';

const TrackingEntriesSchema = v.array(
  v.strictObject({
    identifier: v.string(),
    quantity: v.string(),
  }),
);

const PendingIssuesSchema = v.array(
  v.strictObject({
    reference: v.string(),
    quantity: v.string(),
  }),
);

export async function listStockSessions(
  page = 1,
  token?: string,
): Promise<WarehouseResult<StockCountSessionListResponse>> {
  'use server';
  return executeAuthorizedCall(
    'listStockSessions',
    { mutation: false, permission: 'opname:read' },
    async ({ bindings }) => {
      const safePage = requirePositiveInt(page, 'page');
      const safeToken = optionalString(token, 'token');
      return listStockCountSessions(bindings.DB, safePage, safeToken);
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
    { mutation: false, permission: 'opname:read' },
    async ({ bindings }) => {
      const sessionId = requirePositiveInt(id, 'id');
      const safeToken = optionalString(token, 'token');
      return getStockCountSessionDetail(bindings.DB, sessionId, safeToken);
    },
  );
}

export async function listStockEvents(
  id: number,
  limit = 100,
): Promise<WarehouseResult<StockCountEventsResponse>> {
  'use server';
  return executeAuthorizedCall(
    'listStockEvents',
    { mutation: false, permission: 'opname:read' },
    async ({ bindings }) => {
      const sessionId = requirePositiveInt(id, 'id');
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
    { mutation: true, permission: 'opname:write' },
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
    { mutation: true, permission: 'opname:write' },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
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
    { mutation: true, permission: 'opname:write' },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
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
  entries: Array<{ identifier: string; quantity: string }>,
): Promise<WarehouseResult<StockCountLine>> {
  'use server';
  return executeAuthorizedCall(
    'replaceStockTrackingEntries',
    { mutation: true, permission: 'opname:write' },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      const targetLineId = requirePositiveInt(lineId, 'lineId');
      const lockToken = requireString(token, 'token', 409);
      const parsed = v.safeParse(TrackingEntriesSchema, entries);
      if (!parsed.success) {
        throw new DomainError(422, 'invalid tracking entry');
      }
      return replaceLineTrackingEntries(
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

export async function takeOverStockSession(
  id: number,
): Promise<WarehouseResult<StockCountSessionMutationResponse>> {
  'use server';
  return executeAuthorizedCall(
    'takeOverStockSession',
    { mutation: true, permission: 'opname:write' },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
      return takeoverStockCountSession(
        bindings.DB,
        sessionId,
        user.email,
        hasPermission(user, 'opname:review'),
      );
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
    { mutation: true, permission: 'opname:write' },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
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

export async function replaceStockPendingIssues(
  id: number,
  lineId: number,
  token: string,
  issues: Array<{ reference: string; quantity: string }>,
): Promise<WarehouseResult<StockCountLine>> {
  'use server';
  return executeAuthorizedCall(
    'replaceStockPendingIssues',
    { mutation: true, permission: 'opname:review' },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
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
    { mutation: true, permission: 'opname:review' },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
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
    { mutation: true, permission: 'opname:review' },
    async ({ bindings, user }) => {
      const sessionId = requirePositiveInt(id, 'id');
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
    { mutation: false, permission: 'opname:export' },
    async ({ bindings }) => {
      const sessionId = requirePositiveInt(id, 'id');
      return getStockCountExportRows(bindings.DB, sessionId);
    },
  );
}
