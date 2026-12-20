import 'server-only';
import {
  formatStockQuantity,
  MAX_STOCK_MICROS,
  parseStockQuantity,
  STOCK_MICRO_SCALE,
  stockCodeKey,
} from '../../lib/stock-quantity';
import type {
  SessionStatus,
  StockCountExportRowsResponse,
  StockCountImportResponse,
  StockCountItem,
  StockCountLine,
  StockCountPendingIssue,
  StockCountScanEvent,
  StockCountSessionDetail,
  StockCountSessionHeader,
  StockCountSessionListResponse,
  StockCountSessionMutationResponse,
  StockCountTrackingEntry,
  TrackingType,
} from '../../types';
import { DomainError } from '../auth-repository';
import { toUtcRfc3339 } from '../time';
import { buildExportRows } from './export-rows';
import { JsonTupleChunker } from './json-chunks';

const PAGE_SIZE = 25;
const MAX_ATTEMPTS = 5;
const DEFAULT_EVENTS_LIMIT = 100;

interface SessionRow {
  id: number;
  warehouse_name: string;
  snapshot_at: string;
  source_filename: string;
  status: 'active' | 'completed';
  blind_mode: number;
  revision: number;
  locked_by: string;
  lock_token: string;
  mutation_nonce: string;
  locked_at: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface LineRow {
  id: number;
  session_id: number;
  line_order: number;
  code_key: string;
  item_code: string;
  item_name: string;
  unit: string;
  expected_micros_text: string;
  counted_micros_text: string | null;
  tracking_type: TrackingType;
}

interface TrackingEntryRow {
  line_id: number;
  identifier: string;
  quantity_micros_text: string;
}

interface PendingIssueRow {
  line_id: number;
  reference: string;
  quantity_micros_text: string;
  approved_by: string;
  approved_at: string;
}

function generateLockToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (const b of bytes) {
    hex += b.toString(16).padStart(2, '0');
  }
  return hex;
}

function toSessionHeader(
  row: SessionRow,
  suppliedToken?: string,
  actor?: string,
): StockCountSessionHeader {
  return {
    id: row.id,
    warehouse_name: row.warehouse_name,
    snapshot_at: toUtcRfc3339(row.snapshot_at),
    source_filename: row.source_filename,
    status: row.status,
    revision: row.revision,
    blind_mode: row.blind_mode !== 0,
    locked_by: row.locked_by,
    is_lock_owner: Boolean(
      suppliedToken &&
      suppliedToken === row.lock_token &&
      actor &&
      row.locked_by.toLowerCase() === actor.toLowerCase(),
    ),
    created_by: row.created_by,
    created_at: toUtcRfc3339(row.created_at),
    updated_at: toUtcRfc3339(row.updated_at),
  };
}

function assembleLines(
  lineRows: LineRow[],
  trackingRows: TrackingEntryRow[],
  pendingRows: PendingIssueRow[],
  blindMode: boolean,
): StockCountLine[] {
  const trackingByLine = new Map<number, StockCountTrackingEntry[]>();
  for (const tr of trackingRows) {
    const list = trackingByLine.get(tr.line_id) ?? [];
    list.push({
      identifier: tr.identifier,
      quantity: formatStockQuantity(BigInt(tr.quantity_micros_text)),
    });
    trackingByLine.set(tr.line_id, list);
  }

  const pendingByLine = new Map<number, StockCountPendingIssue[]>();
  for (const pi of pendingRows) {
    const list = pendingByLine.get(pi.line_id) ?? [];
    list.push({
      reference: pi.reference,
      quantity: formatStockQuantity(BigInt(pi.quantity_micros_text)),
      approved_by: pi.approved_by,
      approved_at: toUtcRfc3339(pi.approved_at),
    });
    pendingByLine.set(pi.line_id, list);
  }

  return lineRows.map((row) => {
    const expectedMicros = BigInt(row.expected_micros_text);
    const countedMicros =
      row.counted_micros_text !== null ? BigInt(row.counted_micros_text) : null;
    const pendingIssues = pendingByLine.get(row.id) ?? [];
    let pendingMicros = 0n;
    for (const pi of pendingIssues) {
      try {
        pendingMicros += parseStockQuantity(pi.quantity);
      } catch {
        // ignore malformed pending quantity
      }
    }
    const varianceMicros =
      countedMicros !== null
        ? countedMicros + pendingMicros - expectedMicros
        : null;
    return {
      id: row.id,
      item_code: row.item_code,
      item_name: row.item_name,
      unit: row.unit,
      tracking_type: row.tracking_type,
      expected_qty: blindMode ? null : formatStockQuantity(expectedMicros),
      counted_qty:
        countedMicros !== null ? formatStockQuantity(countedMicros) : null,
      variance:
        blindMode || varianceMicros === null
          ? null
          : formatStockQuantity(varianceMicros),
      tracking_entries: trackingByLine.get(row.id) ?? [],
      pending_issues: pendingIssues,
    };
  });
}

function assertActiveLease(
  session: SessionRow,
  actor: string,
  lockToken: string | undefined,
): void {
  if (session.status === 'completed') {
    throw new DomainError(409, 'stock count session is completed');
  }
  if (!lockToken || lockToken !== session.lock_token || session.locked_by.toLowerCase() !== actor.toLowerCase()) {
    throw new DomainError(
      409,
      `stock count session is locked by another operator: locked by ${session.locked_by}`,
    );
  }
}

const SESSION_SELECT_SQL = `SELECT id, warehouse_name, snapshot_at, source_filename, status, blind_mode,
  revision, locked_by, lock_token, mutation_nonce, locked_at, created_by,
  created_at, updated_at
FROM stock_count_sessions
WHERE id = ?
LIMIT 1`;
const SCOPED_SESSION_SELECT_SQL = SESSION_SELECT_SQL.replace(
  'WHERE id = ?',
  'WHERE id = ? AND (? = 1 OR (? = 1 AND created_by COLLATE NOCASE = ?))',
);

function sessionDetailReadStmts(
  db: D1Database,
  sessionId: number,
): D1PreparedStatement[] {
  return [
    db.prepare(SESSION_SELECT_SQL).bind(sessionId),
    db
      .prepare(
        `SELECT id, session_id, line_order, code_key, item_code, item_name, unit,
                CAST(expected_micros AS TEXT) AS expected_micros_text,
                CAST(counted_micros AS TEXT) AS counted_micros_text,
                tracking_type
         FROM stock_count_lines
         WHERE session_id = ?
         ORDER BY line_order ASC, id ASC`,
      )
      .bind(sessionId),
    db
      .prepare(
        `SELECT te.line_id, te.identifier,
                CAST(te.quantity_micros AS TEXT) AS quantity_micros_text
         FROM stock_count_tracking_entries te
         JOIN stock_count_lines l ON l.id = te.line_id
         WHERE l.session_id = ?
         ORDER BY te.id ASC`,
      )
      .bind(sessionId),
    db
      .prepare(
        `SELECT pi.line_id, pi.reference,
                CAST(pi.quantity_micros AS TEXT) AS quantity_micros_text,
                pi.approved_by, pi.approved_at
         FROM stock_count_pending_issues pi
         JOIN stock_count_lines l ON l.id = pi.line_id
         WHERE l.session_id = ?
         ORDER BY pi.id ASC`,
      )
      .bind(sessionId),
  ];
}

function lineReadStmts(
  db: D1Database,
  sessionId: number,
  lineId: number,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `SELECT id, session_id, line_order, code_key, item_code, item_name, unit,
                CAST(expected_micros AS TEXT) AS expected_micros_text,
                CAST(counted_micros AS TEXT) AS counted_micros_text,
                tracking_type
         FROM stock_count_lines
         WHERE id = ? AND session_id = ?
         LIMIT 1`,
      )
      .bind(lineId, sessionId),
    db
      .prepare(
        `SELECT te.line_id, te.identifier,
                CAST(te.quantity_micros AS TEXT) AS quantity_micros_text
         FROM stock_count_tracking_entries te
         JOIN stock_count_lines l ON l.id = te.line_id
         WHERE te.line_id = ? AND l.session_id = ?
         ORDER BY te.id ASC`,
      )
      .bind(lineId, sessionId),
    db
      .prepare(
        `SELECT pi.line_id, pi.reference,
                CAST(pi.quantity_micros AS TEXT) AS quantity_micros_text,
                pi.approved_by, pi.approved_at
         FROM stock_count_pending_issues pi
         JOIN stock_count_lines l ON l.id = pi.line_id
         WHERE pi.line_id = ? AND l.session_id = ?
         ORDER BY pi.id ASC`,
      )
      .bind(lineId, sessionId),
  ];
}

function assembleDetailFromBatch(
  results: D1Result[],
  startIndex: number,
  suppliedToken?: string,
  unredact?: boolean,
  actor?: string,
): StockCountSessionDetail {
  const sessionRow = (results[startIndex].results?.[0] ?? null) as SessionRow | null;
  if (!sessionRow) {
    throw new DomainError(404, 'stock count session or line not found');
  }
  const blindMode = unredact ? false : sessionRow.blind_mode !== 0;
  const lines = assembleLines(
    (results[startIndex + 1].results ?? []) as LineRow[],
    (results[startIndex + 2].results ?? []) as TrackingEntryRow[],
    (results[startIndex + 3].results ?? []) as PendingIssueRow[],
    blindMode,
  );
  return {
    ...toSessionHeader(sessionRow, suppliedToken, actor),
    lines,
  };
}

export async function importStockCountSession(
  db: D1Database,
  metadata: {
    warehouse_name: string;
    snapshot_at: string;
    source_filename: string;
    actor: string;
  },
  chunks: string[],
): Promise<StockCountImportResponse> {
  const lockToken = generateLockToken();
  const nonce = crypto.randomUUID();

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO stock_count_sessions (
           warehouse_name, snapshot_at, source_filename, status, blind_mode,
           revision, locked_by, lock_token, mutation_nonce, created_by
         ) VALUES (?, ?, ?, 'active', 1, 1, ?, ?, ?, ?)`,
      )
      .bind(
        metadata.warehouse_name,
        metadata.snapshot_at,
        metadata.source_filename,
        metadata.actor,
        lockToken,
        nonce,
        metadata.actor,
      ),
  ];

  for (const chunkJson of chunks) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO stock_count_lines (
             session_id, line_order, code_key, item_code, item_name, unit,
             expected_micros, counted_micros, tracking_type
           )
           SELECT
             s.id,
             CAST(json_extract(j.value, '$[0]') AS INTEGER),
             json_extract(j.value, '$[1]'),
             json_extract(j.value, '$[2]'),
             json_extract(j.value, '$[3]'),
             json_extract(j.value, '$[4]'),
             CAST(json_extract(j.value, '$[5]') AS INTEGER),
             NULL,
             COALESCE(i.tracking_type, 'unknown')
           FROM stock_count_sessions s
           JOIN json_each(?) j
           LEFT JOIN stock_count_items i ON i.code_key = json_extract(j.value, '$[1]')
           WHERE s.lock_token = ?`,
        )
        .bind(chunkJson, lockToken),
    );
  }

  stmts.push(
    db
      .prepare(
        `INSERT INTO stock_count_items (code_key, item_code, item_name, unit, tracking_type)
         SELECT l.code_key, l.item_code, l.item_name, l.unit, 'unknown'
         FROM stock_count_lines l
         WHERE l.session_id = (SELECT id FROM stock_count_sessions WHERE lock_token = ?)
         ON CONFLICT(code_key) DO UPDATE SET
           item_code = excluded.item_code,
           item_name = excluded.item_name,
           unit = excluded.unit,
           updated_at = CURRENT_TIMESTAMP`,
      )
      .bind(lockToken),
    db
      .prepare(
        `SELECT id, warehouse_name, snapshot_at, source_filename, status, blind_mode,
                revision, locked_by, lock_token, mutation_nonce, locked_at, created_by,
                created_at, updated_at
         FROM stock_count_sessions
         WHERE lock_token = ?
         LIMIT 1`,
      )
      .bind(lockToken),
  );

  const results = await db.batch(stmts);
  const last = results[results.length - 1];
  const row = (last.results?.[0] ?? null) as SessionRow | null;
  if (!row) {
    throw new Error('Failed to load imported session');
  }

  return {
    session: toSessionHeader(row, lockToken, metadata.actor),
    lock_token: lockToken,
  };
}

export async function assertStockSessionVisible(
  db: D1Database,
  sessionId: number,
  actor: string,
  canReadOwn: boolean,
  canReadAll: boolean,
): Promise<void> {
  const row = await db
    .prepare(
      `SELECT id FROM stock_count_sessions
       WHERE id = ? AND (? = 1 OR (? = 1 AND created_by COLLATE NOCASE = ?))`,
    )
    .bind(sessionId, canReadAll ? 1 : 0, canReadOwn ? 1 : 0, actor)
    .first();
  if (!row) {
    throw new DomainError(404, 'stock count session or line not found');
  }
}

export async function listStockCountSessions(
  db: D1Database,
  page: number,
  lockToken: string | undefined,
  scope: { actor: string; readAll: boolean },
): Promise<StockCountSessionListResponse> {
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  const offset = (safePage - 1) * PAGE_SIZE;

  const sql = `SELECT id, warehouse_name, snapshot_at, source_filename, status, blind_mode,
              revision, locked_by, lock_token, mutation_nonce, locked_at, created_by,
              created_at, updated_at
       FROM stock_count_sessions
       ${!scope.readAll ? 'WHERE created_by COLLATE NOCASE = ?' : ''}
       ORDER BY id DESC LIMIT ? OFFSET ?`;
  const stmt = db.prepare(sql);
  const res = await (scope.readAll
    ? stmt.bind(PAGE_SIZE + 1, offset)
    : stmt.bind(scope.actor, PAGE_SIZE + 1, offset)).all<SessionRow>();

  const rows = res.results ?? [];
  const hasMore = rows.length > PAGE_SIZE;
  const slice = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
  return {
    items: slice.map((r) => toSessionHeader(r, lockToken, scope.actor)),
    has_more: hasMore,
  };
}

export async function getStockCountSessionDetail(
  db: D1Database,
  sessionId: number,
  lockToken?: string,
  options?: { unredact?: boolean; actor?: string },
): Promise<StockCountSessionDetail> {
  const results = await db.batch(sessionDetailReadStmts(db, sessionId));
  return assembleDetailFromBatch(
    results, 0, lockToken, options?.unredact, options?.actor,
  );
}

export async function getStockCountExportRows(
  db: D1Database,
  sessionId: number,
): Promise<StockCountExportRowsResponse> {
  const detail = await getStockCountSessionDetail(db, sessionId, undefined, {
    unredact: true,
  });
  if (detail.status !== 'completed') {
    throw new DomainError(409, 'complete the stock count before export');
  }
  const rows = buildExportRows(detail.lines);
  return {
    filename: `stock-opname-${detail.id}-r${detail.revision}.xlsx`,
    rows,
  };
}

export async function listStockCountScanEvents(
  db: D1Database,
  sessionId: number,
  limit = DEFAULT_EVENTS_LIMIT,
): Promise<StockCountScanEvent[]> {
  const safeLimit =
    Number.isInteger(limit) && limit >= 1 && limit <= 500
      ? limit
      : DEFAULT_EVENTS_LIMIT;

  const [sessionRes, eventsRes] = await db.batch([
    db
      .prepare(`SELECT id FROM stock_count_sessions WHERE id = ? LIMIT 1`)
      .bind(sessionId),
    db
      .prepare(
        `SELECT e.line_id, e.scanned_code,
                CAST(e.delta_micros AS TEXT) AS delta_micros_text,
                e.actor, e.created_at
         FROM stock_count_scan_events e
         WHERE e.session_id = ?
         ORDER BY e.id DESC
         LIMIT ?`,
      )
      .bind(sessionId, safeLimit),
  ]);

  if (!sessionRes.results?.[0]) {
    throw new DomainError(404, 'stock count session or line not found');
  }

  return (
    (eventsRes.results ?? []) as Array<{
      line_id: number;
      scanned_code: string;
      delta_micros_text: string;
      actor: string;
      created_at: string;
    }>
  ).map((r) => ({
    line_id: r.line_id,
    scanned_code: r.scanned_code,
    delta_qty: formatStockQuantity(BigInt(r.delta_micros_text)),
    actor: r.actor,
    created_at: toUtcRfc3339(r.created_at),
  }));
}

export async function searchStockCountItems(
  db: D1Database,
  query: string,
  page = 1,
): Promise<{ items: StockCountItem[]; has_more: boolean }> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { items: [], has_more: false };
  }
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  const offset = (safePage - 1) * PAGE_SIZE;
  const key = stockCodeKey(trimmed);
  const qLower = trimmed.toLowerCase();

  const res = await db
    .prepare(
      `SELECT item_code, item_name, unit
       FROM stock_count_items
       WHERE code_key = ?
          OR instr(lower(item_code), ?) > 0
          OR instr(lower(item_name), ?) > 0
       ORDER BY
         CASE WHEN code_key = ? THEN 0 ELSE 1 END ASC,
         code_key ASC
       LIMIT ? OFFSET ?`,
    )
    .bind(key, qLower, qLower, key, PAGE_SIZE + 1, offset)
    .all<StockCountItem>();

  const rows = res.results ?? [];
  const hasMore = rows.length > PAGE_SIZE;
  return {
    items: hasMore ? rows.slice(0, PAGE_SIZE) : rows,
    has_more: hasMore,
  };
}

async function loadSingleLine(
  db: D1Database,
  sessionId: number,
  lineId: number,
): Promise<{
  session: SessionRow;
  line: LineRow;
  tracking: TrackingEntryRow[];
  pending: PendingIssueRow[];
}> {
  const results = await db.batch([
    db.prepare(SESSION_SELECT_SQL).bind(sessionId),
    ...lineReadStmts(db, sessionId, lineId),
  ]);

  const session = (results[0].results?.[0] ?? null) as SessionRow | null;
  if (!session) {
    throw new DomainError(404, 'stock count session or line not found');
  }
  const line = (results[1].results?.[0] ?? null) as LineRow | null;
  if (!line) {
    throw new DomainError(404, 'stock count session or line not found');
  }

  return {
    session,
    line,
    tracking: (results[2].results ?? []) as TrackingEntryRow[],
    pending: (results[3].results ?? []) as PendingIssueRow[],
  };
}

export async function scanStockCount(
  db: D1Database,
  sessionId: number,
  scannedCode: string,
  actor: string,
  lockToken: string | undefined,
  quantityText: string | undefined,
  scope: { readOwn: boolean; readAll: boolean; canWrite: boolean },
): Promise<StockCountLine> {
  const code = scannedCode.trim();
  if (!code) {
    throw new DomainError(422, 'code is required');
  }
  let deltaMicros = STOCK_MICRO_SCALE;
  if (quantityText !== undefined) {
    try {
      deltaMicros = parseStockQuantity(quantityText);
    } catch {
      throw new DomainError(422, 'invalid scan quantity');
    }
    if (deltaMicros <= 0n) {
      throw new DomainError(422, 'scan quantity must be positive');
    }
  }
  const key = stockCodeKey(code);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const [sessionRes, lineRes] = await db.batch([
      db
        .prepare(SCOPED_SESSION_SELECT_SQL)
        .bind(sessionId, scope.readAll ? 1 : 0, scope.readOwn ? 1 : 0, actor),
      db
        .prepare(
          `SELECT id, session_id, line_order, code_key, item_code, item_name, unit,
                  CAST(expected_micros AS TEXT) AS expected_micros_text,
                  CAST(counted_micros AS TEXT) AS counted_micros_text,
                  tracking_type
           FROM stock_count_lines
           WHERE session_id = ? AND code_key = ?
           LIMIT 1`,
        )
        .bind(sessionId, key),
    ]);

    const session = (sessionRes.results?.[0] ?? null) as SessionRow | null;
    if (!session) {
      throw new DomainError(404, 'stock count session or line not found');
    }
    if (!scope.canWrite) {
      throw new DomainError(403, 'Insufficient permissions');
    }
    assertActiveLease(session, actor, lockToken);

    const line = (lineRes.results?.[0] ?? null) as LineRow | null;
    if (!line) {
      throw new DomainError(404, 'Item code is outside this warehouse snapshot');
    }

    const currentMicros =
      line.counted_micros_text !== null ? BigInt(line.counted_micros_text) : 0n;
    const nextMicros = currentMicros + deltaMicros;
    if (nextMicros > MAX_STOCK_MICROS) {
      throw new DomainError(409, 'stock count session conflict');
    }

    const newNonce = crypto.randomUUID();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET mutation_nonce = ?
           WHERE id = ? AND mutation_nonce = ?`,
        )
        .bind(newNonce, sessionId, session.mutation_nonce),
      db
        .prepare(
          `UPDATE stock_count_lines
           SET counted_micros = CAST(? AS INTEGER)
           WHERE id = ? AND session_id = ?
             AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`,
        )
        .bind(nextMicros.toString(), line.id, sessionId, sessionId, newNonce),
      db
        .prepare(
          `INSERT INTO stock_count_scan_events (session_id, line_id, scanned_code, delta_micros, actor)
           SELECT ?, ?, ?, CAST(? AS INTEGER), ?
           WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`,
        )
        .bind(
          sessionId,
          line.id,
          code,
          deltaMicros.toString(),
          actor,
          sessionId,
          newNonce,
        ),
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND mutation_nonce = ?`,
        )
        .bind(sessionId, newNonce),
      ...lineReadStmts(db, sessionId, line.id),
    ]);

    if ((results[0].meta?.changes ?? 0) === 0) {
      continue;
    }

    const updatedLine = (results[4].results?.[0] ?? null) as LineRow | null;
    if (!updatedLine) throw new Error('Failed to load updated line');
    return assembleLines(
      [updatedLine],
      (results[5].results ?? []) as TrackingEntryRow[],
      (results[6].results ?? []) as PendingIssueRow[],
      session.blind_mode !== 0,
    )[0];
  }

  throw new DomainError(409, 'stock count session conflict');
}

export async function correctStockCountLine(
  db: D1Database,
  sessionId: number,
  lineId: number,
  countedQty: string,
  actor: string,
  lockToken: string | undefined,
): Promise<StockCountLine> {
  let micros: bigint;
  try {
    micros = parseStockQuantity(countedQty);
  } catch {
    throw new DomainError(422, 'counted_qty must be a nonnegative decimal');
  }
  if (micros < 0n) {
    throw new DomainError(422, 'counted_qty must be a nonnegative decimal');
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { session, line } = await loadSingleLine(db, sessionId, lineId);
    assertActiveLease(session, actor, lockToken);

    const newNonce = crypto.randomUUID();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET mutation_nonce = ?
           WHERE id = ? AND mutation_nonce = ?`,
        )
        .bind(newNonce, sessionId, session.mutation_nonce),
      db
        .prepare(
          `UPDATE stock_count_lines
           SET counted_micros = CAST(? AS INTEGER)
           WHERE id = ? AND session_id = ?
             AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`,
        )
        .bind(micros.toString(), line.id, sessionId, sessionId, newNonce),
      ...lineReadStmts(db, sessionId, line.id),
    ]);

    if ((results[0].meta?.changes ?? 0) === 0) {
      continue;
    }

    const updatedLine = (results[2].results?.[0] ?? null) as LineRow | null;
    if (!updatedLine) throw new Error('Failed to load updated line');
    return assembleLines(
      [updatedLine],
      (results[3].results ?? []) as TrackingEntryRow[],
      (results[4].results ?? []) as PendingIssueRow[],
      session.blind_mode !== 0,
    )[0];
  }

  throw new DomainError(409, 'stock count session conflict');
}

export async function setLineTrackingType(
  db: D1Database,
  sessionId: number,
  lineId: number,
  trackingType: string,
  actor: string,
  lockToken: string | undefined,
  isReviewer: boolean,
): Promise<StockCountLine> {
  if (
    trackingType !== 'none' &&
    trackingType !== 'lot' &&
    trackingType !== 'serial'
  ) {
    throw new DomainError(422, 'invalid tracking type');
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const preResults = await db.batch([
      db.prepare(SESSION_SELECT_SQL).bind(sessionId),
      ...lineReadStmts(db, sessionId, lineId),
      db
        .prepare(
          `SELECT i.tracking_type
           FROM stock_count_items i
           JOIN stock_count_lines l ON l.code_key = i.code_key
           WHERE l.id = ? AND l.session_id = ?
           LIMIT 1`,
        )
        .bind(lineId, sessionId),
    ]);

    const session = (preResults[0].results?.[0] ?? null) as SessionRow | null;
    if (!session) {
      throw new DomainError(404, 'stock count session or line not found');
    }
    const line = (preResults[1].results?.[0] ?? null) as LineRow | null;
    if (!line) {
      throw new DomainError(404, 'stock count session or line not found');
    }
    const tracking = (preResults[2].results ?? []) as TrackingEntryRow[];
    const pending = (preResults[3].results ?? []) as PendingIssueRow[];
    const catalogItem = (preResults[4].results?.[0] ?? null) as {
      tracking_type: TrackingType;
    } | null;

    assertActiveLease(session, actor, lockToken);

    if (line.tracking_type !== 'unknown' && line.tracking_type !== trackingType) {
      if (!isReviewer) {
        throw new DomainError(409, 'stock count session conflict');
      }
      if (tracking.length > 0 || pending.length > 0) {
        throw new DomainError(409, 'clear entries and pending issues first');
      }
    }

    if (!catalogItem) {
      throw new DomainError(409, 'catalog tracking classification changed');
    }
    if (
      !isReviewer &&
      catalogItem.tracking_type !== 'unknown' &&
      catalogItem.tracking_type !== trackingType
    ) {
      throw new DomainError(409, 'catalog tracking classification changed');
    }

    const newNonce = crypto.randomUUID();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET mutation_nonce = ?
           WHERE id = ? AND mutation_nonce = ?
             AND EXISTS (
               SELECT 1 FROM stock_count_items i
               WHERE i.code_key = ?
                 AND (? = 1 OR i.tracking_type IN ('unknown', ?))
             )`,
        )
        .bind(
          newNonce,
          sessionId,
          session.mutation_nonce,
          line.code_key,
          isReviewer ? 1 : 0,
          trackingType,
        ),
      db
        .prepare(
          `UPDATE stock_count_lines
           SET tracking_type = ?
           WHERE id = ? AND session_id = ?
             AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`,
        )
        .bind(trackingType, line.id, sessionId, sessionId, newNonce),
      db
        .prepare(
          `UPDATE stock_count_items
           SET tracking_type = ?, updated_at = CURRENT_TIMESTAMP
           WHERE code_key = ?
             AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`,
        )
        .bind(trackingType, line.code_key, sessionId, newNonce),
      ...lineReadStmts(db, sessionId, line.id),
    ]);

    if ((results[0].meta?.changes ?? 0) === 0) {
      continue;
    }

    const updatedLine = (results[3].results?.[0] ?? null) as LineRow | null;
    if (!updatedLine) throw new Error('Failed to load updated line');
    return assembleLines(
      [updatedLine],
      (results[4].results ?? []) as TrackingEntryRow[],
      (results[5].results ?? []) as PendingIssueRow[],
      session.blind_mode !== 0,
    )[0];
  }

  throw new DomainError(409, 'stock count session conflict');
}

export async function replaceLineTrackingEntries(
  db: D1Database,
  sessionId: number,
  lineId: number,
  entries: Array<{ identifier: string; quantity: string }>,
  actor: string,
  lockToken: string | undefined,
): Promise<StockCountLine> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { session, line } = await loadSingleLine(db, sessionId, lineId);
    assertActiveLease(session, actor, lockToken);

    if (line.tracking_type !== 'lot' && line.tracking_type !== 'serial') {
      throw new DomainError(409, 'stock count session conflict');
    }

    const chunker = new JsonTupleChunker();
    const seenKeys = new Set<string>();
    for (const entry of entries) {
      const identifier = entry.identifier.trim();
      const idKey = stockCodeKey(identifier);
      let micros: bigint;
      try {
        micros = parseStockQuantity(entry.quantity);
      } catch {
        throw new DomainError(422, 'invalid tracking entry');
      }
      if (
        !identifier ||
        identifier === '-' ||
        identifier.includes(';') ||
        micros <= 0n ||
        (line.tracking_type === 'serial' && micros !== STOCK_MICRO_SCALE)
      ) {
        throw new DomainError(422, 'invalid tracking entry');
      }
      if (seenKeys.has(idKey)) {
        throw new DomainError(422, 'duplicate tracking identifier');
      }
      seenKeys.add(idKey);
      chunker.push([identifier, idKey, micros.toString()]);
    }
    const chunks = chunker.finish();

    const newNonce = crypto.randomUUID();
    const stmts: D1PreparedStatement[] = [
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET mutation_nonce = ?
           WHERE id = ? AND mutation_nonce = ?`,
        )
        .bind(newNonce, sessionId, session.mutation_nonce),
      db
        .prepare(
          `DELETE FROM stock_count_tracking_entries
           WHERE line_id = ?
             AND EXISTS (
               SELECT 1 FROM stock_count_lines l
               JOIN stock_count_sessions s ON s.id = l.session_id
               WHERE l.id = ? AND s.id = ? AND s.mutation_nonce = ?
             )`,
        )
        .bind(line.id, line.id, sessionId, newNonce),
    ];

    for (const chunkJson of chunks) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros)
             SELECT
               ?,
               json_extract(j.value, '$[0]'),
               json_extract(j.value, '$[1]'),
               CAST(json_extract(j.value, '$[2]') AS INTEGER)
             FROM json_each(?) j
             WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`,
          )
          .bind(line.id, chunkJson, sessionId, newNonce),
      );
    }

    const readStartIdx = stmts.length;
    stmts.push(...lineReadStmts(db, sessionId, line.id));

    const results = await db.batch(stmts);
    if ((results[0].meta?.changes ?? 0) === 0) {
      continue;
    }

    const updatedLine = (results[readStartIdx].results?.[0] ?? null) as LineRow | null;
    if (!updatedLine) throw new Error('Failed to load updated line');
    return assembleLines(
      [updatedLine],
      (results[readStartIdx + 1].results ?? []) as TrackingEntryRow[],
      (results[readStartIdx + 2].results ?? []) as PendingIssueRow[],
      session.blind_mode !== 0,
    )[0];
  }

  throw new DomainError(409, 'stock count session conflict');
}

export async function setLinePendingIssues(
  db: D1Database,
  sessionId: number,
  lineId: number,
  issues: Array<{ reference: string; quantity: string }>,
  actor: string,
  lockToken: string | undefined,
): Promise<StockCountLine> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { session, line } = await loadSingleLine(db, sessionId, lineId);
    assertActiveLease(session, actor, lockToken);

    if (
      line.counted_micros_text === null ||
      (line.tracking_type !== 'lot' && line.tracking_type !== 'serial')
    ) {
      throw new DomainError(409, 'stock count session conflict');
    }

    const chunker = new JsonTupleChunker();
    const seenRefs = new Set<string>();
    for (const issue of issues) {
      const reference = issue.reference.trim();
      const refKey = reference.toUpperCase();
      let micros: bigint;
      try {
        micros = parseStockQuantity(issue.quantity);
      } catch {
        throw new DomainError(422, 'invalid pending issue');
      }
      if (
        !reference ||
        micros <= 0n ||
        (line.tracking_type === 'serial' && micros % STOCK_MICRO_SCALE !== 0n)
      ) {
        throw new DomainError(422, 'invalid pending issue');
      }
      if (seenRefs.has(refKey)) {
        throw new DomainError(422, 'duplicate pending reference');
      }
      seenRefs.add(refKey);
      chunker.push([reference, micros.toString()]);
    }
    const chunks = chunker.finish();

    const newNonce = crypto.randomUUID();
    const stmts: D1PreparedStatement[] = [
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET mutation_nonce = ?
           WHERE id = ? AND mutation_nonce = ?`,
        )
        .bind(newNonce, sessionId, session.mutation_nonce),
      db
        .prepare(
          `DELETE FROM stock_count_pending_issues
           WHERE line_id = ?
             AND EXISTS (
               SELECT 1 FROM stock_count_lines l
               JOIN stock_count_sessions s ON s.id = l.session_id
               WHERE l.id = ? AND s.id = ? AND s.mutation_nonce = ?
             )`,
        )
        .bind(line.id, line.id, sessionId, newNonce),
    ];

    for (const chunkJson of chunks) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO stock_count_pending_issues (line_id, reference, quantity_micros, approved_by, approved_at)
             SELECT
               ?,
               json_extract(j.value, '$[0]'),
               CAST(json_extract(j.value, '$[1]') AS INTEGER),
               ?,
               CURRENT_TIMESTAMP
             FROM json_each(?) j
             WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`,
          )
          .bind(line.id, actor, chunkJson, sessionId, newNonce),
      );
    }

    const readStartIdx = stmts.length;
    stmts.push(...lineReadStmts(db, sessionId, line.id));

    const results = await db.batch(stmts);
    if ((results[0].meta?.changes ?? 0) === 0) {
      continue;
    }

    const updatedLine = (results[readStartIdx].results?.[0] ?? null) as LineRow | null;
    if (!updatedLine) throw new Error('Failed to load updated line');
    return assembleLines(
      [updatedLine],
      (results[readStartIdx + 1].results ?? []) as TrackingEntryRow[],
      (results[readStartIdx + 2].results ?? []) as PendingIssueRow[],
      session.blind_mode !== 0,
    )[0];
  }

  throw new DomainError(409, 'stock count session conflict');
}

export async function takeoverStockCountSession(
  db: D1Database,
  sessionId: number,
  actor: string,
): Promise<StockCountSessionMutationResponse> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const session = await db
      .prepare(SESSION_SELECT_SQL)
      .bind(sessionId)
      .first<SessionRow>();

    if (!session) {
      throw new DomainError(404, 'stock count session or line not found');
    }
    if (session.status === 'completed') {
      throw new DomainError(409, 'stock count session is completed');
    }

    const newToken = generateLockToken();
    const newNonce = crypto.randomUUID();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET locked_by = ?, lock_token = ?, mutation_nonce = ?,
               locked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND status = 'active' AND mutation_nonce = ?`,
        )
        .bind(actor, newToken, newNonce, sessionId, session.mutation_nonce),
      ...sessionDetailReadStmts(db, sessionId),
    ]);

    if ((results[0].meta?.changes ?? 0) === 0) {
      continue;
    }

    return {
      session: assembleDetailFromBatch(results, 1, newToken, false, actor),
      lock_token: newToken,
    };
  }

  throw new DomainError(409, 'stock count session conflict');
}

export async function setStockCountBlindMode(
  db: D1Database,
  sessionId: number,
  blindMode: boolean,
  actor: string,
  lockToken: string | undefined,
): Promise<StockCountSessionDetail> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const session = await db
      .prepare(SESSION_SELECT_SQL)
      .bind(sessionId)
      .first<SessionRow>();
    if (!session) {
      throw new DomainError(404, 'stock count session or line not found');
    }
    assertActiveLease(session, actor, lockToken);

    const newNonce = crypto.randomUUID();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET blind_mode = ?, mutation_nonce = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND mutation_nonce = ?`,
        )
        .bind(blindMode ? 1 : 0, newNonce, sessionId, session.mutation_nonce),
      ...sessionDetailReadStmts(db, sessionId),
    ]);

    if ((results[0].meta?.changes ?? 0) === 0) {
      continue;
    }

    return assembleDetailFromBatch(results, 1, lockToken, false, actor);
  }

  throw new DomainError(409, 'stock count session conflict');
}

export async function completeStockCountSession(
  db: D1Database,
  sessionId: number,
  actor: string,
  lockToken: string | undefined,
): Promise<StockCountSessionDetail> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const preResults = await db.batch(sessionDetailReadStmts(db, sessionId));
    const session = (preResults[0].results?.[0] ?? null) as SessionRow | null;
    if (!session) {
      throw new DomainError(404, 'stock count session or line not found');
    }
    assertActiveLease(session, actor, lockToken);

    const lines = assembleLines(
      (preResults[1].results ?? []) as LineRow[],
      (preResults[2].results ?? []) as TrackingEntryRow[],
      (preResults[3].results ?? []) as PendingIssueRow[],
      false,
    );
    buildExportRows(lines);

    const newNonce = crypto.randomUUID();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET status = 'completed', mutation_nonce = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND mutation_nonce = ?`,
        )
        .bind(newNonce, sessionId, session.mutation_nonce),
      ...sessionDetailReadStmts(db, sessionId),
    ]);

    if ((results[0].meta?.changes ?? 0) === 0) {
      continue;
    }

    return assembleDetailFromBatch(results, 1, lockToken, false, actor);
  }

  throw new DomainError(409, 'stock count session conflict');
}

export async function deleteStockCountSession(
  db: D1Database,
  sessionId: number,
  expectedStatus: SessionStatus,
  scope: { actor: string; deleteAll: boolean },
): Promise<void> {
  const [deleted, remaining] = await db.batch([
    db
      .prepare(
        `DELETE FROM stock_count_sessions
         WHERE id = ? AND status = ? AND (? = 1 OR created_by COLLATE NOCASE = ?)`,
      )
      .bind(sessionId, expectedStatus, scope.deleteAll ? 1 : 0, scope.actor),
    db
      .prepare(
        `SELECT created_by COLLATE NOCASE = ? AS is_creator
         FROM stock_count_sessions WHERE id = ?`,
      )
      .bind(scope.actor, sessionId),
  ]);

  if ((deleted.meta?.changes ?? 0) === 0) {
    if (remaining.results?.length) {
      const row = remaining.results[0] as { is_creator: number };
      if (!scope.deleteAll && !row.is_creator) {
        throw new DomainError(403, 'Insufficient permissions');
      }
      throw new DomainError(409, 'stock count session conflict');
    }
    throw new DomainError(404, 'stock count session or line not found');
  }
}

export async function reopenStockCountSession(
  db: D1Database,
  sessionId: number,
  actor: string,
): Promise<StockCountSessionMutationResponse> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const session = await db
      .prepare(SESSION_SELECT_SQL)
      .bind(sessionId)
      .first<SessionRow>();

    if (!session) {
      throw new DomainError(404, 'stock count session or line not found');
    }
    if (session.status !== 'completed') {
      throw new DomainError(409, 'stock count session conflict');
    }

    const newToken = generateLockToken();
    const newNonce = crypto.randomUUID();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET status = 'active',
               revision = revision + 1,
               locked_by = ?,
               lock_token = ?,
               mutation_nonce = ?,
               locked_at = CURRENT_TIMESTAMP,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND status = 'completed' AND mutation_nonce = ?`,
        )
        .bind(actor, newToken, newNonce, sessionId, session.mutation_nonce),
      ...sessionDetailReadStmts(db, sessionId),
    ]);

    if ((results[0].meta?.changes ?? 0) === 0) {
      continue;
    }

    return {
      session: assembleDetailFromBatch(results, 1, newToken, false, actor),
      lock_token: newToken,
    };
  }

  throw new DomainError(409, 'stock count session conflict');
}
