import 'server-only';
import { reviewNativeReference } from '../../lib/native-report-review';
import { assessAcceptedAllocation, assessAllocation, type ReferenceGroup, type StockExportReadiness } from '../../lib/stock-export-readiness';
import {
  formatStockQuantity,
  MAX_STOCK_MICROS,
  parseStockQuantity,
  STOCK_MICRO_SCALE,
  stockCodeKey,
} from '../../lib/stock-quantity';
import { acceptanceBasis } from '../../lib/stock-acceptance';
import { calculateStockReconciliation } from '../../lib/stock-reconciliation';
import { LOT_EXPIRATION_CONFLICT_MESSAGE } from '../../lib/readiness-messages';
import { buildStokOpnameFormRows } from '../../lib/opname-form-rows';
import type { StokOpnameFormRow } from '../../lib/opname-form';
import { readPreviousResults } from './previous-results';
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
  StockReconciliationReportResponse,
  TrackingType,
} from '../../types';
import { DomainError } from '../auth-repository';
import { toUtcRfc3339 } from '../time';
import type { ImportedReference } from './import-ndjson';
import { JsonTupleChunker } from './json-chunks';

const PAGE_SIZE = 25;
const MAX_ATTEMPTS = 5;
const DEFAULT_EVENTS_LIMIT = 100;

interface SessionRow {
  id: number;
  warehouse_name: string;
  snapshot_at: string;
  source_filename: string;
  status: SessionStatus;
  blind_mode: number;
  revision: number;
  locked_by: string;
  lock_token: string;
  mutation_nonce: string;
  locked_at: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  contributor_history_complete: number;
  verified_by: string | null;
  verified_at: string | null;
  verified_revision: number | null;
}

interface LineRow {
  item_notes: string | null;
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
  expiration_required: number | null;
  snapshot_tracking_type: TrackingType | null;
  snapshot_expiration_required: number | null;
  expiration_entries_json: string;
  legacy_dispatch_evidence_json: string;
  accepted_micros_text: string | null;
  accepted_status: string | null;
  accepted_keterangan: string | null;
  accepted_basis: string | null;
  accepted_revision: number | null;
  accepted_by: string | null;
  accepted_at: string | null;
}

interface TrackingEntryRow {
  line_id: number;
  identifier: string;
  quantity_micros_text: string;
  expiration_date: string | null;
}

interface PendingIssueRow {
  direction: 'dispatch' | 'receipt';
  arrival_date: string | null;
  line_id: number;
  reference: string;
  quantity_micros_text: string;
  approved_by: string | null;
  approved_at: string | null;
  recipient: string | null;
  notes: string | null;
  expiration_date: string | null;
  tracking_entries: string;
  recorded_by: string | null;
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
    verified_by: row.verified_by ?? null,
    verified_at: row.verified_at ? toUtcRfc3339(row.verified_at) : null,
    verified_revision: row.verified_revision ?? null,
    created_by: row.created_by,
    created_at: toUtcRfc3339(row.created_at),
    updated_at: toUtcRfc3339(row.updated_at),
  };
}

function groupByLine<T extends { line_id: number }>(rows: T[]): Map<number, T[]> {
  const result = new Map<number, T[]>();
  for (const row of rows) {
    const list = result.get(row.line_id) ?? [];
    list.push(row);
    result.set(row.line_id, list);
  }
  return result;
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
      expiration_date: tr.expiration_date,
    });
    trackingByLine.set(tr.line_id, list);
  }

  const trackingRowsByLine = groupByLine(trackingRows);
  const pendingRowsByLine = groupByLine(pendingRows);
  const pendingByLine = new Map<number, StockCountPendingIssue[]>();
  for (const pi of pendingRows) {
    const list = pendingByLine.get(pi.line_id) ?? [];
    list.push({
      reference: pi.reference,
      direction: pi.direction,
      arrival_date: pi.arrival_date,
      quantity: formatStockQuantity(BigInt(pi.quantity_micros_text)),
      approved_by: pi.approved_by,
      approved_at: pi.approved_at ? toUtcRfc3339(pi.approved_at) : null,
      recipient: pi.recipient,
      notes: pi.notes,
      expiration_date: pi.expiration_date,
      tracking_entries: JSON.parse(pi.tracking_entries) as StockCountTrackingEntry[],
      recorded_by: pi.recorded_by,
    });
    pendingByLine.set(pi.line_id, list);
  }

  return lineRows.map((row) => {
    const expectedMicros = BigInt(row.expected_micros_text);
    const countedMicros =
      row.counted_micros_text !== null ? BigInt(row.counted_micros_text) : null;
    const pendingIssues = pendingByLine.get(row.id) ?? [];
    let dispatch = 0n;
    let receipt = 0n;
    for (const pi of pendingIssues) {
      try {
        if (pi.direction === 'receipt') receipt += parseStockQuantity(pi.quantity);
        else dispatch += parseStockQuantity(pi.quantity);
      } catch {
        // ignore malformed pending quantity
      }
    }
    const formulaResult = calculateStockReconciliation(blindMode ? null : expectedMicros, countedMicros, dispatch, receipt);
    const accepted = acceptedResult(row, countedMicros, trackingRowsByLine.get(row.id) ?? [], pendingRowsByLine.get(row.id) ?? []);
    const reconciliation = accepted
      ? {
          ...formulaResult,
          proposed_reconciled_qty: formatStockQuantity(accepted.micros),
          variance: blindMode ? null : '0',
          quantity_status: blindMode ? null : 'accepted' as const,
        }
      : formulaResult;
    return {
      id: row.id,
      item_notes: row.item_notes,
      item_code: row.item_code,
      item_name: row.item_name,
      unit: row.unit,
      tracking_type: row.tracking_type,
      expiration_required: row.expiration_required === null ? null : row.expiration_required !== 0,
      expiration_entries: (JSON.parse(row.expiration_entries_json) as Array<[string, string]>).map(([expiration_date, quantity]) => ({ expiration_date, quantity: formatStockQuantity(BigInt(quantity)) })),
      legacy_dispatch_evidence: (JSON.parse(row.legacy_dispatch_evidence_json) as Array<[string, string, string, string]>).map(([reference, quantity, approved_by, approved_at]) => ({ reference, quantity: formatStockQuantity(BigInt(quantity)), approved_by, approved_at: toUtcRfc3339(approved_at) })),
      expected_qty: blindMode ? null : formatStockQuantity(expectedMicros),
      counted_qty:
        countedMicros !== null ? formatStockQuantity(countedMicros) : null,
      ...reconciliation,
      accepted_result: accepted ? {
        quantity: formatStockQuantity(accepted.micros),
        status: 'SESUAI' as const,
        keterangan: row.accepted_keterangan,
        revision: row.accepted_revision!,
        actor: row.accepted_by,
        accepted_at: row.accepted_at ? toUtcRfc3339(row.accepted_at) : null,
        snapshot_difference: blindMode ? null : formatStockQuantity(accepted.micros - expectedMicros),
      } : null,
      tracking_entries: trackingByLine.get(row.id) ?? [],
      pending_issues: pendingIssues,
    };
  });
}

/** The Session Replacement result, if the line still holds exactly the evidence it accepted. */
function acceptedResult(row: LineRow, counted: bigint | null, tracking: TrackingEntryRow[], pending: PendingIssueRow[]): { micros: bigint } | null {
  if (row.accepted_micros_text === null || row.accepted_basis === null || row.accepted_status !== 'SESUAI' || row.accepted_revision === null) return null;
  const basis = acceptanceBasis({
    trackingType: row.tracking_type,
    expirationRequired: row.expiration_required === null ? null : row.expiration_required !== 0,
    counted,
    tracking: tracking.map((entry) => ({ identifier: entry.identifier, quantity: BigInt(entry.quantity_micros_text), expirationDate: entry.expiration_date })),
    expiration: (JSON.parse(row.expiration_entries_json) as Array<[string, string]>).map(([expirationDate, quantity]) => ({ expirationDate, quantity: BigInt(quantity) })),
    movements: pending.map((issue) => ({ direction: issue.direction, reference: issue.reference, quantity: BigInt(issue.quantity_micros_text) })),
  });
  return basis === row.accepted_basis ? { micros: BigInt(row.accepted_micros_text) } : null;
}

function assertActiveLease(
  session: SessionRow,
  actor: string,
  lockToken: string | undefined,
): void {
  if (session.status !== 'active') {
    throw new DomainError(409, 'stock count session is frozen; refresh its status');
  }
  if (!lockToken || lockToken !== session.lock_token || session.locked_by.toLowerCase() !== actor.toLowerCase()) {
    throw new DomainError(
      409,
      `stock count session is locked by another operator: locked by ${session.locked_by}`,
    );
  }
}

const SESSION_SELECT_SQL = `SELECT id, warehouse_name, snapshot_at, source_filename, workflow_status AS status, blind_mode,
  revision, locked_by, lock_token, mutation_nonce, locked_at, created_by,
  created_at, updated_at, contributor_history_complete, verified_by, verified_at, verified_revision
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
                tracking_type, expiration_required, snapshot_tracking_type, snapshot_expiration_required,
                item_notes,
                CAST(accepted_micros AS TEXT) AS accepted_micros_text, accepted_status, accepted_keterangan, accepted_basis, accepted_revision, accepted_by, accepted_at,
                (SELECT json_group_array(json_array(expiration_date, CAST(quantity_micros AS TEXT))) FROM (SELECT expiration_date, quantity_micros FROM stock_count_expiration_entries WHERE line_id = stock_count_lines.id ORDER BY expiration_date)) AS expiration_entries_json,
                (SELECT json_group_array(json_array(reference, CAST(quantity_micros AS TEXT), approved_by, approved_at)) FROM (SELECT reference, quantity_micros, approved_by, approved_at FROM stock_count_legacy_dispatch_evidence WHERE line_id = stock_count_lines.id ORDER BY id)) AS legacy_dispatch_evidence_json
         FROM stock_count_lines
         WHERE session_id = ?
         ORDER BY line_order ASC, id ASC`,
      )
      .bind(sessionId),
    db
      .prepare(
        `SELECT te.line_id, te.identifier,
                CAST(te.quantity_micros AS TEXT) AS quantity_micros_text, te.expiration_date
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
                pi.direction, pi.arrival_date,
                pi.approved_by, pi.approved_at, pi.recipient, pi.notes, pi.expiration_date, pi.recorded_by, pi.tracking_entries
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
                tracking_type, expiration_required, snapshot_tracking_type, snapshot_expiration_required,
                item_notes,
                CAST(accepted_micros AS TEXT) AS accepted_micros_text, accepted_status, accepted_keterangan, accepted_basis, accepted_revision, accepted_by, accepted_at,
                (SELECT json_group_array(json_array(expiration_date, CAST(quantity_micros AS TEXT))) FROM (SELECT expiration_date, quantity_micros FROM stock_count_expiration_entries WHERE line_id = stock_count_lines.id ORDER BY expiration_date)) AS expiration_entries_json,
                (SELECT json_group_array(json_array(reference, CAST(quantity_micros AS TEXT), approved_by, approved_at)) FROM (SELECT reference, quantity_micros, approved_by, approved_at FROM stock_count_legacy_dispatch_evidence WHERE line_id = stock_count_lines.id ORDER BY id)) AS legacy_dispatch_evidence_json
         FROM stock_count_lines
         WHERE id = ? AND session_id = ?
         LIMIT 1`,
      )
      .bind(lineId, sessionId),
    db
      .prepare(
        `SELECT te.line_id, te.identifier,
                CAST(te.quantity_micros AS TEXT) AS quantity_micros_text, te.expiration_date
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
                pi.direction, pi.arrival_date,
                pi.approved_by, pi.approved_at, pi.recipient, pi.notes, pi.expiration_date, pi.recorded_by, pi.tracking_entries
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
    ...(unredact ? { snapshot_nonce: sessionRow.mutation_nonce } : {}),
    lines,
  };
}

function contributorStatement(db: D1Database, sessionId: number, actor: string, nonce: string): D1PreparedStatement {
  return db.prepare(`INSERT OR IGNORE INTO stock_count_contributors (session_id, actor)
    SELECT id, ? FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?`)
    .bind(actor, sessionId, nonce);
}

export async function importStockCountSession(
  db: D1Database,
  metadata: {
    warehouse_name: string;
    snapshot_at: string;
    source_filename: string;
    company_name?: string | null;
    actor: string;
  },
  chunks: string[],
  references: ImportedReference[] = [],
): Promise<StockCountImportResponse> {
  const lockToken = generateLockToken();
  const nonce = crypto.randomUUID();

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO stock_count_sessions (
           warehouse_name, snapshot_at, source_filename, status, blind_mode,
           revision, locked_by, lock_token, mutation_nonce, created_by, contributor_history_complete, company_name
         ) VALUES (?, ?, ?, 'active', 1, 1, ?, ?, ?, ?, 1, ?)`,
      )
      .bind(
        metadata.warehouse_name,
        metadata.snapshot_at,
        metadata.source_filename,
        metadata.actor,
        lockToken,
        nonce,
        metadata.actor,
        metadata.company_name ?? null,
      ),
  ];

  for (const chunkJson of chunks) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO stock_count_lines (
             session_id, line_order, code_key, item_code, item_name, unit,
             expected_micros, counted_micros, tracking_type, expiration_required, snapshot_tracking_type, snapshot_expiration_required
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
             COALESCE(json_extract(j.value, '$[6]'), 'unknown'),
             json_extract(j.value, '$[7]'),
             json_extract(j.value, '$[6]'),
             json_extract(j.value, '$[7]')
           FROM stock_count_sessions s
           JOIN json_each(?) j
           WHERE s.lock_token = ?`,
        )
        .bind(chunkJson, lockToken),
    );
  }

  for (const reference of references) {
    stmts.push(db.prepare(`INSERT INTO stock_count_reference_reports (session_id, source_filename, item_code, item_name, identity_source, mapped_by, source_group_row, source_warehouse, source_cutoff, source_unit)
      SELECT id, ?, ?, ?, ?, CASE WHEN ? = 'manual' THEN created_by ELSE NULL END, ?, ?, ?, ? FROM stock_count_sessions WHERE lock_token = ?`)
      .bind(reference.source_filename, reference.item_code, reference.item_name, reference.identity_source, reference.identity_source, reference.source_group_row, reference.source_warehouse, reference.source_cutoff, reference.source_unit, lockToken));
    for (const chunk of reference.entries) {
      stmts.push(db.prepare(`INSERT INTO stock_count_reference_entries (report_id, identifier, quantity_micros, expiration_date, source_row)
        SELECT r.id, json_extract(j.value, '$[0]'), CAST(json_extract(j.value, '$[1]') AS INTEGER), json_extract(j.value, '$[2]'), CAST(json_extract(j.value, '$[3]') AS INTEGER)
        FROM stock_count_reference_reports r JOIN stock_count_sessions s ON s.id = r.session_id JOIN json_each(?) j WHERE s.lock_token = ? AND r.source_filename = ? AND r.source_group_row = ?`)
        .bind(chunk, lockToken, reference.source_filename, reference.source_group_row));
    }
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
    db.prepare(`INSERT OR IGNORE INTO stock_count_contributors (session_id, actor)
      SELECT id, created_by FROM stock_count_sessions WHERE lock_token = ?`).bind(lockToken),
    db
      .prepare(
        `SELECT id, warehouse_name, snapshot_at, source_filename, workflow_status AS status, blind_mode,
                revision, locked_by, lock_token, mutation_nonce, locked_at, created_by,
                created_at, updated_at, contributor_history_complete, verified_by, verified_at, verified_revision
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

  const sql = `SELECT id, warehouse_name, snapshot_at, source_filename, workflow_status AS status, blind_mode,
              revision, locked_by, lock_token, mutation_nonce, locked_at, created_by,
              created_at, updated_at, contributor_history_complete, verified_by, verified_at, verified_revision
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

export async function getStockCountReferenceReview(db: D1Database, sessionId: number) {
  const detail = await getStockCountSessionDetail(db, sessionId, undefined, { unredact: true });
  const results = await db.batch([
    db.prepare(`SELECT id, source_filename, item_code, item_name, identity_source, mapped_by, source_group_row, source_warehouse FROM stock_count_reference_reports WHERE session_id = ? ORDER BY id`).bind(sessionId),
    db.prepare(`SELECT e.report_id, e.identifier, CAST(e.quantity_micros AS TEXT) AS quantity_micros_text, e.expiration_date, e.source_row FROM stock_count_reference_entries e JOIN stock_count_reference_reports r ON r.id = e.report_id WHERE r.session_id = ? ORDER BY e.id`).bind(sessionId),
  ]);
  const reports = (results[0].results ?? []) as Array<{ id: number; source_filename: string; item_code: string | null; item_name: string; identity_source: string; mapped_by: string | null; source_group_row: number; source_warehouse: string | null }>;
  const entries = (results[1].results ?? []) as Array<{ report_id: number; identifier: string; quantity_micros_text: string; expiration_date: string | null; source_row: number }>;
  const entriesByReport = new Map<number, Array<{ identifier: string; quantity: string; expirationDate: string | null; row: number }>>();
  for (const entry of entries) {
    const group = entriesByReport.get(entry.report_id) ?? [];
    group.push({ identifier: entry.identifier, quantity: formatStockQuantity(BigInt(entry.quantity_micros_text)), expirationDate: entry.expiration_date, row: entry.source_row });
    entriesByReport.set(entry.report_id, group);
  }
  const rows = detail.lines.map((line) => ({ item_code: line.item_code, item_name: line.item_name, unit: line.unit, expected_qty: line.expected_qty!, trackingType: line.tracking_type, expirationRequired: line.expiration_required ?? null }));
  return { comparisons: reviewNativeReference(rows, reports.map((report) => ({ report: { itemCode: report.item_code, itemName: report.item_name, groupRow: report.source_group_row, entries: entriesByReport.get(report.id) ?? [] }, sourceFilename: report.source_filename }))), provenance: reports.map((report) => ({ warehouse: report.source_warehouse, itemCode: report.item_code, sourceFilename: report.source_filename, identitySource: report.identity_source, mappedBy: report.mapped_by, groupRow: report.source_group_row })) };
}

interface InternalStockExportReadiness extends Omit<StockExportReadiness, 'lines'> {
  lines: Array<StockExportReadiness['lines'][number] & { evidence: string }>;
  detail: StockCountSessionDetail;
}

/** Reads all evidence in one transaction so downstream exports can pin the exact revision. */
async function readStockCountExportReadiness(db: D1Database, sessionId: number): Promise<InternalStockExportReadiness> {
  const results = await db.batch([
    ...sessionDetailReadStmts(db, sessionId),
    db.prepare(`SELECT r.id, r.item_code, r.item_name, r.source_filename, r.source_warehouse, r.source_cutoff, r.source_unit FROM stock_count_reference_reports r WHERE r.session_id = ? ORDER BY r.id`).bind(sessionId),
    db.prepare(`SELECT e.report_id, e.identifier, CAST(e.quantity_micros AS TEXT) AS quantity_micros_text, e.expiration_date FROM stock_count_reference_entries e JOIN stock_count_reference_reports r ON r.id = e.report_id WHERE r.session_id = ? ORDER BY e.id`).bind(sessionId),
    db.prepare(`SELECT x.line_id, x.evidence, x.confirmed_unit, x.confirmed_by, x.confirmed_at FROM stock_count_reference_reuse x JOIN stock_count_lines l ON l.id = x.line_id WHERE l.session_id = ?`).bind(sessionId),
  ]);
  const detail = assembleDetailFromBatch(results, 0, undefined, true);
  const reports = (results[4].results ?? []) as Array<{ id: number; item_code: string | null; item_name: string; source_filename: string; source_warehouse: string | null; source_cutoff: string | null; source_unit: string | null }>;
  const entries = (results[5].results ?? []) as Array<{ report_id: number; identifier: string; quantity_micros_text: string; expiration_date: string | null }>;
  const entriesByReport = new Map<number, ReferenceGroup['entries']>();
  for (const entry of entries) {
    const group = entriesByReport.get(entry.report_id) ?? [];
    group.push({ identifier: entry.identifier, quantity: formatStockQuantity(BigInt(entry.quantity_micros_text)), expiration_date: entry.expiration_date });
    entriesByReport.set(entry.report_id, group);
  }
  const groups = reports.map(report => ({ ...report, itemCode: report.item_code, sourceFilename: report.source_filename, entries: entriesByReport.get(report.id) ?? [] }));
  const groupsByCode = new Map<string, typeof groups>();
  const unresolvedNames = new Set(groups.filter(group => group.itemCode === null).map(group => stockCodeKey(group.item_name)));
  for (const group of groups) {
    if (group.itemCode === null) continue;
    const key = stockCodeKey(group.itemCode);
    const matching = groupsByCode.get(key) ?? [];
    matching.push(group);
    groupsByCode.set(key, matching);
  }
  const choices = new Map(((results[6].results ?? []) as Array<{ line_id: number; evidence: string; confirmed_unit: string; confirmed_by: string; confirmed_at: string }>).map(row => [row.line_id, row]));
  const lines = detail.lines.map(line => {
    if (line.accepted_result) {
      const assessed = assessAcceptedAllocation(line);
      if (assessed.allocations.some(entry => entry.identifier !== entry.identifier.trim() || /[;\r\n]/.test(entry.identifier))) assessed.blockers.push('Tracking identifier contains an ambiguous delimiter or whitespace');
      if (line.proposed_reconciled_qty != null && parseStockQuantity(String(Number(line.proposed_reconciled_qty))) !== parseStockQuantity(line.proposed_reconciled_qty)) assessed.blockers.push('Reconciled Quantity cannot be represented safely in Excel');
      return { ...assessed, evidence: JSON.stringify({ line, accepted: true }), confirmed_by: null, confirmed_at: null };
    }
    const relevant = groupsByCode.get(stockCodeKey(line.item_code)) ?? [];
    const evidence = JSON.stringify({ line, groups: relevant, unresolvedName: unresolvedNames.has(stockCodeKey(line.item_name)) });
    const choice = choices.get(line.id);
    const validChoice = !!choice && choice.evidence === evidence && choice.confirmed_unit === line.unit;
    const group = relevant[0];
    const referenceCompatible = relevant.length === 1 && !!group.source_warehouse && group.source_warehouse === detail.warehouse_name && group.source_cutoff === detail.snapshot_at.slice(0, 10) &&
      (!group.source_unit || group.source_unit === line.unit) && !unresolvedNames.has(stockCodeKey(line.item_name));
    const assessed = assessAllocation(line, relevant, validChoice, { referenceCompatible });
    if (choice && !validChoice) assessed.warnings.push('Tracking Reference confirmation is stale; review and confirm again');
    if (validChoice) {
      if (!group || !group.source_warehouse || !group.source_cutoff) assessed.blockers.push('Tracking Reference warehouse or cutoff is unproven');
      else if (group.source_warehouse !== detail.warehouse_name || group.source_cutoff !== detail.snapshot_at.slice(0, 10)) assessed.blockers.push('Tracking Reference warehouse or cutoff conflicts with Snapshot');
      if (group?.source_unit && group.source_unit !== line.unit) assessed.blockers.push('Tracking Reference unit conflicts with Snapshot');
      if (unresolvedNames.has(stockCodeKey(line.item_name))) assessed.blockers.push('Tracking Reference contains an unresolved matching item identity');
      if (assessed.blockers.length) assessed.allocations = [];
    }
    if (assessed.allocations.some(entry => entry.identifier !== entry.identifier.trim() || /[;\r\n]/.test(entry.identifier))) assessed.blockers.push('Tracking identifier contains an ambiguous delimiter or whitespace');
    if (line.tracking_type === 'serial' && !assessed.blockers.length) {
      const group = relevant[0];
      const expectedIds = new Set(group?.entries.map(entry => entry.identifier));
      const unchanged = relevant.length === 1 && group.source_warehouse === detail.warehouse_name &&
        group.source_cutoff === detail.snapshot_at.slice(0, 10) &&
        (validChoice || group.source_unit === line.unit) &&
        !unresolvedNames.has(stockCodeKey(line.item_name)) &&
        line.proposed_reconciled_qty === line.expected_qty &&
        assessed.allocations.length > 0 && expectedIds.size === group.entries.length &&
        expectedIds.size === assessed.allocations.length &&
        group.entries.every(entry => entry.quantity === '1') &&
        assessed.allocations.every(entry => expectedIds.has(entry.identifier));
      if (!unchanged) assessed.warnings.push('Serial numbers differ from the Tracking Reference; check the final identifiers before exporting');
    }
    if (line.variance !== null && line.variance !== '0') assessed.blockers.push(`Unresolved difference ${line.variance} ${line.unit}: check the count and pending movements or correct the Stok Opname Form`);
    if (line.proposed_reconciled_qty != null && parseStockQuantity(String(Number(line.proposed_reconciled_qty))) !== parseStockQuantity(line.proposed_reconciled_qty)) assessed.blockers.push('Reconciled Quantity cannot be represented safely in Excel');
    return { ...assessed, evidence, confirmed_by: validChoice ? choice.confirmed_by : null, confirmed_at: validChoice ? choice.confirmed_at : null };
  });
  return { revision: detail.revision, verified_revision: detail.verified_revision ?? null, snapshot_nonce: (results[0].results![0] as SessionRow).mutation_nonce, ready: detail.status === 'verified' && detail.verified_revision === detail.revision && lines.every(line => line.blockers.length === 0), lines, detail };
}

export async function getStockCountExportReadiness(db: D1Database, sessionId: number): Promise<StockExportReadiness> {
  const readiness = await readStockCountExportReadiness(db, sessionId);
  const { detail: _detail, ...publicReadiness } = readiness;
  return { ...publicReadiness, lines: readiness.lines.map(({ evidence: _evidence, ...line }) => line) };
}

export async function setStockCountReferenceReuse(db: D1Database, sessionId: number, lineId: number, confirmed: boolean, confirmedUnit: string, expectedNonce: string, actor: string, token: string) {
  const { session, line: target } = await loadSingleLine(db, sessionId, lineId);
  assertActiveLease(session, actor, token);
  if (session.mutation_nonce !== expectedNonce) throw new DomainError(409, 'Session changed; review the refreshed evidence before confirming');
  const readiness = await readStockCountExportReadiness(db, sessionId);
  if (readiness.snapshot_nonce !== expectedNonce) throw new DomainError(409, 'Session changed; review the refreshed evidence before confirming');
  const line = readiness.lines.find(item => item.line_id === lineId);
  if (!line) throw new DomainError(404, 'stock count session or line not found');
  if (confirmed && confirmedUnit !== target.unit) throw new DomainError(422, 'Confirm the Tracking Reference unit explicitly');
  const nonce = crypto.randomUUID();
  const results = await db.batch([
    db.prepare(`UPDATE stock_count_sessions SET mutation_nonce = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND mutation_nonce = ? AND workflow_status = 'active' AND lock_token = ? AND locked_by COLLATE NOCASE = ?`).bind(nonce, sessionId, expectedNonce, token, actor),
    confirmed
      ? db.prepare(`INSERT INTO stock_count_reference_reuse (line_id, confirmed_by, evidence, confirmed_unit) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?) ON CONFLICT(line_id) DO UPDATE SET confirmed_by = excluded.confirmed_by, evidence = excluded.evidence, confirmed_unit = excluded.confirmed_unit, confirmed_at = CURRENT_TIMESTAMP`).bind(lineId, actor, line.evidence, confirmedUnit, sessionId, nonce)
      : db.prepare(`DELETE FROM stock_count_reference_reuse WHERE line_id = ? AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`).bind(lineId, sessionId, nonce),
    contributorStatement(db, sessionId, actor, nonce),
  ]);
  if ((results[0].meta?.changes ?? 0) === 0) throw new DomainError(409, 'Session changed; review the refreshed evidence before confirming');
  return getStockCountExportReadiness(db, sessionId);
}

function assertNativeExportSnapshot(snapshot: InternalStockExportReadiness, revision: number, snapshotNonce: string): void {
  if (!snapshot.ready || snapshot.revision !== revision || snapshot.verified_revision !== revision || snapshot.snapshot_nonce !== snapshotNonce) {
    throw new DomainError(409, 'Export is unavailable or the verified snapshot changed; refresh and review it');
  }
  for (let index = 0; index < snapshot.detail.lines.length; index++) {
    const line = snapshot.detail.lines[index];
    const allocation = snapshot.lines[index];
    const quantity = line.proposed_reconciled_qty;
    if (quantity == null || !line.item_code.trim() || !line.item_name.trim() || !line.unit.trim()) throw new DomainError(409, `${line.item_code}: invalid export data`);
    if (parseStockQuantity(String(Number(quantity))) !== parseStockQuantity(quantity)) throw new DomainError(409, `${line.item_code}: quantity cannot be represented safely in Excel`);
    let identifierLength = 0;
    let quantityLength = 0;
    for (const entry of allocation.allocations) {
      const id = entry.identifier;
      if (!id.trim() || id !== id.trim() || id === '-' || /[;\r\n]/.test(id)) throw new DomainError(409, `${line.item_code}: ambiguous or invalid tracking identifier`);
      if (identifierLength) { identifierLength++; quantityLength++; }
      identifierLength += id.length;
      quantityLength += entry.quantity.length;
    }
    if (identifierLength > 32767 || quantityLength > 32767) throw new DomainError(409, `${line.item_code}: tracking allocations exceed Excel cell limit`);
  }
}

export async function getStockCountExportRows(db: D1Database, sessionId: number, revision: number, snapshotNonce: string): Promise<StockCountExportRowsResponse> {
  const snapshot = await readStockCountExportReadiness(db, sessionId);
  assertNativeExportSnapshot(snapshot, revision, snapshotNonce);
  const rows: StockCountExportRowsResponse['rows'] = snapshot.detail.lines.map((line, index) => {
    const allocation = snapshot.lines[index];
    const identifiers = allocation.allocations.map(entry => entry.identifier).join(';');
    const amounts = allocation.allocations.map(entry => entry.quantity).join(';');
    return [line.item_name, line.item_code, line.unit, line.proposed_reconciled_qty!, line.tracking_type === 'none' ? 'TIDAK' : 'YA', line.tracking_type === 'lot' ? 'YA' : '', identifiers, line.tracking_type === 'lot' ? amounts : ''];
  });
  return { filename: `accurate-opname-${sessionId}-revision-${revision}.xlsx`, rows };
}
function assertReportSnapshot(snapshot: InternalStockExportReadiness, revision: number, snapshotNonce: string): void {
  if (snapshot.detail.status !== 'verified' || snapshot.detail.verified_revision !== revision || snapshot.revision !== revision || snapshot.snapshot_nonce !== snapshotNonce) {
    throw new DomainError(409, 'Reconciliation report is unavailable or the verified snapshot changed; refresh and review it');
  }
}

function trackingText(entries: StockCountTrackingEntry[]): string {
  return entries.map(entry => `${entry.identifier} (${entry.quantity}${entry.expiration_date ? `; ED ${entry.expiration_date}` : ''})`).join(' | ');
}

function sumQuantities(entries: StockCountPendingIssue[]): string {
  let total = 0n;
  for (const entry of entries) if (entry.direction !== 'receipt') total += parseStockQuantity(entry.quantity);
  return formatStockQuantity(total);
}

interface ReportReference {
  source_filename: string;
  item_code: string | null;
  item_name: string;
  identity_source: string;
  source_warehouse: string | null;
  source_cutoff: string | null;
  source_unit: string | null;
}

export async function getStockCountReconciliationReport(db: D1Database, sessionId: number, revision: number, snapshotNonce: string): Promise<StockReconciliationReportResponse> {
  const snapshot = await readStockCountExportReadiness(db, sessionId);
  assertReportSnapshot(snapshot, revision, snapshotNonce);
  const referenceResult = await db.prepare(`SELECT source_filename, item_code, item_name, identity_source, source_warehouse, source_cutoff, source_unit
    FROM stock_count_reference_reports WHERE session_id = ? ORDER BY id`).bind(sessionId).all<ReportReference>();
  const references = referenceResult.results ?? [];
  const referencesByCode = new Map<string, ReportReference[]>();
  for (const reference of references) {
    if (reference.item_code === null) continue;
    const key = stockCodeKey(reference.item_code);
    const list = referencesByCode.get(key) ?? [];
    list.push(reference);
    referencesByCode.set(key, list);
  }
  const rows = snapshot.detail.lines.map((line, index) => {
    const readiness = snapshot.lines[index];
    const refs = referencesByCode.get(stockCodeKey(line.item_code)) ?? [];
    const dispatched = line.pending_issues.filter(issue => issue.direction !== 'receipt').flatMap(issue => issue.tracking_entries.map(entry => ({ ...entry, expiration_date: entry.expiration_date ?? issue.expiration_date })));
    const expirationDates = [...line.expiration_entries ?? [], ...line.tracking_entries, ...dispatched].map(entry => entry.expiration_date).filter((date): date is string => Boolean(date));
    const expirationFlags = [...readiness.blockers, ...readiness.warnings].flatMap(message => {
      if (line.tracking_type === 'lot' && message.startsWith('New identifier:')) return ['new-lot'];
      if (/^(Physical |Reference )?Expiration Date is missing$|^Reference Expiration Date missing:/.test(message)) return ['missing'];
      if (/^Expiration Date differs:|^Dispatch Expiration Date conflicts:|^Tracking Reference contradicts documented Expiration Date:/.test(message)) return ['different'];
      return [];
    });
    return {
      item_code: line.item_code,
      item_name: line.item_name,
      unit: line.unit,
      expected_qty: line.expected_qty,
      physical_qty: line.counted_qty,
      physical_quantity_state: line.accepted_result ? 'replaced' as const : line.counted_qty === null ? 'missing' as const : line.counted_qty === '0' ? 'recorded_zero' as const : 'recorded' as const,
      dispatch_qty: sumQuantities(line.pending_issues),
      dispatch_quantity_state: line.pending_issues.some(issue => issue.direction !== 'receipt') ? 'recorded' as const : 'none' as const,
      reconciled_qty: line.proposed_reconciled_qty ?? null,
      variance: line.variance ?? null,
      quantity_status: line.quantity_status ?? 'unresolved',
      tracking_type: line.tracking_type,
      physical_tracking: trackingText(line.tracking_entries),
      dispatch_tracking: trackingText(dispatched),
      accounting_allocations: trackingText(readiness.allocations),
      allocation_provenance: line.accepted_result ? 'replacement' : readiness.reference_confirmed
        ? (readiness.allocations.length ? 'reference' : 'none')
        : (line.tracking_entries.length || line.pending_issues.some(issue => issue.tracking_entries.length > 0) ? 'actual' : 'none'),
      reference_sources: refs.map(ref => `${ref.source_filename}${ref.identity_source ? ` (${ref.identity_source})` : ''}${ref.source_warehouse ? `; warehouse ${ref.source_warehouse}` : ''}${ref.source_cutoff ? `; cutoff ${ref.source_cutoff}` : ''}${ref.source_unit ? `; unit ${ref.source_unit}` : ''}`).join(' | '),
      receipts: line.pending_issues.map(issue => `${issue.reference}; qty ${issue.direction === 'receipt' ? '-' : ''}${issue.quantity}${issue.arrival_date ? `; arrival ${issue.arrival_date}` : ''}${issue.recipient ? `; ${issue.direction === 'receipt' ? 'sender' : 'recipient'} ${issue.recipient}` : ''}${issue.notes ? `; notes ${issue.notes}` : ''}${issue.approved_by ? `; approved by ${issue.approved_by}` : ''}${issue.approved_at ? `; approved at ${issue.approved_at}` : ''}${issue.recorded_by ? `; recorded by ${issue.recorded_by}` : ''}${issue.expiration_date ? `; ED ${issue.expiration_date}` : ''}${issue.tracking_entries.length ? `; tracking ${trackingText(issue.tracking_entries)}` : ''}`).join(' | '),
      expiration_dates: [...new Set(expirationDates)].join(' | '),
      expiration_flags: [...new Set(expirationFlags)].join(', '),
      blockers: readiness.blockers.join(' | '),
      warnings: readiness.warnings.join(' | '),
    };
  });
  return {
    filename: `reconciliation-report-${sessionId}-revision-${revision}.xlsx`,
    revision,
    snapshot_nonce: snapshotNonce,
    metadata: {
      warehouse_name: snapshot.detail.warehouse_name,
      cutoff: snapshot.detail.snapshot_at,
      source_filename: snapshot.detail.source_filename,
      revision,
      verified_by: snapshot.detail.verified_by ?? null,
      verified_at: snapshot.detail.verified_at ?? null,
      result_source: replacementSource(snapshot.detail.lines),
    },
    rows,
  };
}

export interface StockOpnameFormContent {
  companyName: string;
  sessionDate: string;
  filename: string;
  rows: StokOpnameFormRow[];
  brands: Array<{ itemCode: string; brand: string }>;
}

/**
 * The Stok Opname Form rows for a pinned verified revision, built here from the
 * final result so the browser never supplies them.
 */
export async function getStockCountOpnameFormContent(db: D1Database, sessionId: number, revision: number, snapshotNonce: string): Promise<StockOpnameFormContent> {
  const snapshot = await readStockCountExportReadiness(db, sessionId);
  if (snapshot.detail.status !== 'verified' || snapshot.detail.verified_revision !== revision || snapshot.revision !== revision || snapshot.snapshot_nonce !== snapshotNonce) {
    throw new DomainError(409, 'Stok Opname Form is unavailable or the verified snapshot changed; refresh and review it');
  }
  const previous = await readPreviousResults(db, sessionId);
  const company = await db.prepare(`SELECT company_name FROM stock_count_sessions WHERE id = ?`).bind(sessionId).first<{ company_name: string | null }>();
  // A conflicting brand is stored blank: leave it out so the VLOOKUP falls back to blank.
  const brands = Object.entries(previous?.brands ?? {}).filter(([, brand]) => brand.trim()).map(([itemCode, brand]) => ({ itemCode, brand })).sort((left, right) => left.itemCode.localeCompare(right.itemCode));
  return {
    // Mapped Snapshot imports carry no company name: the heading then names the warehouse.
    companyName: company?.company_name?.trim() || snapshot.detail.warehouse_name,
    sessionDate: snapshot.detail.snapshot_at.slice(0, 10),
    filename: `stok-opname-${sessionId}-revision-${revision}.xlsx`,
    rows: buildStokOpnameFormRows(snapshot.detail.lines, snapshot.lines),
    brands,
  };
}

function replacementSource(lines: StockCountLine[]): string | null {
  const accepted = lines.filter(line => line.accepted_result);
  if (!accepted.length) return null;
  const sources = [...new Set(accepted.map(line => `revision ${line.accepted_result!.revision} by ${line.accepted_result!.actor ?? 'unknown'}${line.accepted_result!.accepted_at ? ` at ${line.accepted_result!.accepted_at}` : ''}`))];
  return `Session Replacement (${accepted.length} of ${lines.length} items; ${sources.join(' | ')}): accepted results, not new physical observations`;
}

export async function listStockCountExportHistory(db: D1Database, sessionId: number) {
  const result = await db.prepare(`SELECT id, revision, output_type, actor, created_at FROM stock_count_export_history WHERE session_id = ? ORDER BY id DESC`).bind(sessionId).all<{ id: number; revision: number; output_type: string; actor: string; created_at: string }>();
  return result.results ?? [];
}

/** Call only after generating and validating the output from the pinned verified snapshot. */
export async function recordVerifiedStockOutput(db: D1Database, sessionId: number, revision: number, snapshotNonce: string, actor: string, outputType: 'accurate_import' | 'reconciliation_report' | 'stok_opname_form') {
  const result = await db.prepare(`INSERT INTO stock_count_export_history (session_id, revision, output_type, actor)
    SELECT id, revision, ?, ? FROM stock_count_sessions
    WHERE id = ? AND workflow_status = 'verified' AND revision = ? AND verified_revision = ? AND mutation_nonce = ?`)
    .bind(outputType, actor, sessionId, revision, revision, snapshotNonce).run();
  if (!(result.meta?.changes ?? 0)) throw new DomainError(409, 'Session changed before the generated workbook could be recorded');
}

export async function recordStockCountExport(db: D1Database, sessionId: number, revision: number, snapshotNonce: string, actor: string) {
  const snapshot = await readStockCountExportReadiness(db, sessionId);
  assertNativeExportSnapshot(snapshot, revision, snapshotNonce);
  await recordVerifiedStockOutput(db, sessionId, revision, snapshotNonce, actor, 'accurate_import');
}

export async function recordStockCountReconciliationReport(db: D1Database, sessionId: number, revision: number, snapshotNonce: string, actor: string) {
  const snapshot = await readStockCountExportReadiness(db, sessionId);
  assertReportSnapshot(snapshot, revision, snapshotNonce);
  await recordVerifiedStockOutput(db, sessionId, revision, snapshotNonce, actor, 'reconciliation_report');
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
                  tracking_type, expiration_required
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
    if (line.tracking_type === 'serial' && nextMicros % STOCK_MICRO_SCALE !== 0n) {
      throw new DomainError(422, 'serial physical quantity must be a whole number');
    }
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
      contributorStatement(db, sessionId, actor, newNonce),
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
    if (line.tracking_type === 'serial' && micros % STOCK_MICRO_SCALE !== 0n) {
      throw new DomainError(422, 'serial physical quantity must be a whole number');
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
        .bind(micros.toString(), line.id, sessionId, sessionId, newNonce),
      ...lineReadStmts(db, sessionId, line.id),
      contributorStatement(db, sessionId, actor, newNonce),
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

    assertActiveLease(session, actor, lockToken);
    if (line.snapshot_tracking_type && line.snapshot_tracking_type !== 'unknown' && line.snapshot_tracking_type !== trackingType) {
      throw new DomainError(409, 'Tracking type is required by the imported Snapshot');
    }
    if (trackingType === 'serial' && line.counted_micros_text !== null &&
        BigInt(line.counted_micros_text) % STOCK_MICRO_SCALE !== 0n) {
      throw new DomainError(422, 'serial physical quantity must be a whole number');
    }
    if (trackingType === 'serial') {
      const serials = new Set(tracking.map((entry) => stockCodeKey(entry.identifier)));
      for (const issue of pending) {
        if (BigInt(issue.quantity_micros_text) % STOCK_MICRO_SCALE !== 0n) throw new DomainError(422, 'serial dispatch quantity must be whole');
        if (issue.direction === 'receipt') continue;
        for (const entry of JSON.parse(issue.tracking_entries) as StockCountTrackingEntry[]) {
          const key = stockCodeKey(entry.identifier);
          if (parseStockQuantity(entry.quantity) !== STOCK_MICRO_SCALE || serials.has(key)) throw new DomainError(422, 'invalid serial dispatch allocation');
          serials.add(key);
        }
      }
    }

    if (line.tracking_type !== 'unknown' && line.tracking_type !== trackingType) {
      if (!isReviewer) {
        throw new DomainError(409, 'stock count session conflict');
      }
      if (tracking.length > 0 || pending.length > 0) {
        throw new DomainError(409, 'clear entries and pending issues first');
      }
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
           SET tracking_type = ?
           WHERE id = ? AND session_id = ?
             AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`,
        )
        .bind(trackingType, line.id, sessionId, sessionId, newNonce),
      ...lineReadStmts(db, sessionId, line.id),
      contributorStatement(db, sessionId, actor, newNonce),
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

export async function replaceLineExpirationEntries(
  db: D1Database, sessionId: number, lineId: number,
  entries: Array<{ expiration_date: string; quantity: string }>,
  expectedEntries: Array<{ expiration_date: string; quantity: string }>,
  actor: string, lockToken: string | undefined,
): Promise<StockCountLine> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { session, line } = await loadSingleLine(db, sessionId, lineId);
    assertActiveLease(session, actor, lockToken);
    if (line.tracking_type !== 'none' && line.tracking_type !== 'unknown') throw new DomainError(422, LOT_REQUIRED_MESSAGE);
    const current = (JSON.parse(line.expiration_entries_json) as Array<[string, string]>).map(([expiration_date, quantity]) => ({ expiration_date, quantity: formatStockQuantity(BigInt(quantity)) }));
    if (JSON.stringify(current) !== JSON.stringify(expectedEntries)) throw new DomainError(409, 'expiration entries changed; reload before saving');
    const seen = new Set<string>();
    const chunker = new JsonTupleChunker();
    let total = 0n;
    for (const entry of entries) {
      const date = validateExpirationDate(entry.expiration_date);
      let quantity: bigint;
      try { quantity = parseStockQuantity(entry.quantity); } catch { throw new DomainError(422, 'invalid expiration entry'); }
      if (!date || quantity <= 0n || seen.has(date)) throw new DomainError(422, 'invalid or duplicate expiration entry');
      seen.add(date);
      total += quantity;
      if (total > MAX_STOCK_MICROS) throw new DomainError(422, 'expiration quantity is too large');
      chunker.push([date, quantity.toString()]);
    }
    if (line.counted_micros_text !== null && total > BigInt(line.counted_micros_text)) {
      throw new DomainError(422, 'expiration quantity exceeds physical quantity');
    }
    const nonce = crypto.randomUUID();
    const statements: D1PreparedStatement[] = [
      db.prepare(`UPDATE stock_count_sessions SET mutation_nonce = ? WHERE id = ? AND mutation_nonce = ?`).bind(nonce, sessionId, session.mutation_nonce),
      db.prepare(`DELETE FROM stock_count_expiration_entries WHERE line_id = ? AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`).bind(lineId, sessionId, nonce),
    ];
    // An ED alone on a line without Lot/Serial tracking establishes that its Expiration Date applies,
    // whether the requirement was unclassified or set to "no ED" (user decision, opname-lot-entry spec).
    if (line.expiration_required !== 1 && entries.length > 0) {
      statements.push(db.prepare(`UPDATE stock_count_lines SET expiration_required = 1 WHERE id = ? AND session_id = ? AND (expiration_required IS NULL OR expiration_required = 0) AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`).bind(lineId, sessionId, sessionId, nonce));
    }
    for (const chunk of chunker.finish()) {
      statements.push(db.prepare(`INSERT INTO stock_count_expiration_entries (line_id, expiration_date, quantity_micros)
        SELECT ?, json_extract(j.value, '$[0]'), CAST(json_extract(j.value, '$[1]') AS INTEGER) FROM json_each(?) j
        WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`).bind(lineId, chunk, sessionId, nonce));
    }
    const readIndex = statements.length;
    statements.push(...lineReadStmts(db, sessionId, lineId), contributorStatement(db, sessionId, actor, nonce));
    const results = await db.batch(statements);
    if ((results[0].meta?.changes ?? 0) === 0) continue;
    const updated = (results[readIndex].results?.[0] ?? null) as LineRow | null;
    if (!updated) throw new Error('Failed to load updated line');
    return assembleLines([updated], (results[readIndex + 1].results ?? []) as TrackingEntryRow[], (results[readIndex + 2].results ?? []) as PendingIssueRow[], session.blind_mode !== 0)[0];
  }
  throw new DomainError(409, 'stock count session conflict');
}

export async function setLineExpirationRequired(db: D1Database, sessionId: number, lineId: number, required: boolean, actor: string, lockToken: string | undefined): Promise<StockCountLine> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { session, line } = await loadSingleLine(db, sessionId, lineId);
    assertActiveLease(session, actor, lockToken);
    if (line.snapshot_expiration_required !== null && line.snapshot_expiration_required !== Number(required)) {
      throw new DomainError(409, 'Expiration setting is required by the imported Snapshot');
    }
    const nonce = crypto.randomUUID();
    const results = await db.batch([
      db.prepare(`UPDATE stock_count_sessions SET mutation_nonce = ? WHERE id = ? AND mutation_nonce = ?`).bind(nonce, sessionId, session.mutation_nonce),
      db.prepare(`UPDATE stock_count_lines SET expiration_required = ? WHERE id = ? AND session_id = ? AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`).bind(required ? 1 : 0, lineId, sessionId, sessionId, nonce),
      ...lineReadStmts(db, sessionId, lineId),
      contributorStatement(db, sessionId, actor, nonce),
    ]);
    if ((results[0].meta?.changes ?? 0) === 0) continue;
    const updatedLine = (results[2].results?.[0] ?? null) as LineRow | null;
    if (!updatedLine) throw new Error('Failed to load updated line');
    return assembleLines([updatedLine], (results[3].results ?? []) as TrackingEntryRow[], (results[4].results ?? []) as PendingIssueRow[], session.blind_mode !== 0)[0];
  }
  throw new DomainError(409, 'stock count session conflict');
}

function validateExpirationDate(value: string | null | undefined): string | null {
  if (value == null || value === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new DomainError(422, 'invalid expiration date');
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
    throw new DomainError(422, 'invalid expiration date');
  }
  return value;
}
/** Specific messages for Last Scan saves, shown beside the card fields (localized in readiness-messages). */
export const SERIAL_QUANTITY_MESSAGE = 'A Serial Number attaches only to a quantity of 1';
export const SERIAL_EXISTS_MESSAGE = 'This Serial Number is already recorded for this item';
export const LOT_REQUIRED_MESSAGE = 'Enter the Lot first: this item is tracked by Lot or Serial';

function dispatchSerialKeys(pending: PendingIssueRow[]): Set<string> {
  const keys = new Set<string>();
  for (const issue of pending) {
    if (issue.direction === 'receipt') continue;
    for (const entry of JSON.parse(issue.tracking_entries) as StockCountTrackingEntry[]) keys.add(stockCodeKey(entry.identifier));
  }
  return keys;
}


export async function recordLineTracking(
  db: D1Database,
  sessionId: number,
  lineId: number,
  entry: { identifier: string; quantity: string; mode: 'count' | 'attach'; expiration_date?: string | null },
  actor: string,
  lockToken: string | undefined,
): Promise<StockCountLine> {
  const identifier = entry.identifier.trim();
  let micros: bigint;
  try {
    micros = parseStockQuantity(entry.quantity);
  } catch {
    throw new DomainError(422, 'invalid tracking entry');
  }
  if (!identifier || identifier === '-' || identifier.includes(';') || micros <= 0n) {
    throw new DomainError(422, 'invalid tracking entry');
  }
  const expirationDate = validateExpirationDate(entry.expiration_date);
  const key = stockCodeKey(identifier);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { session, line, tracking, pending } = await loadSingleLine(db, sessionId, lineId);
    assertActiveLease(session, actor, lockToken);
    // An Unclassified line becomes Lot for this session. A None line keeps
    // its type and the entry is flagged as a tracking mismatch for review.
    const trackingType = line.tracking_type === 'unknown' ? 'lot' : line.tracking_type;
    const existing = tracking.find((item) => stockCodeKey(item.identifier) === key);
    if (trackingType === 'serial') {
      if (micros !== STOCK_MICRO_SCALE) throw new DomainError(422, SERIAL_QUANTITY_MESSAGE);
      if (existing || dispatchSerialKeys(pending).has(key)) throw new DomainError(422, SERIAL_EXISTS_MESSAGE);
    }
    // One ED per Lot: never overwrite or drop the stored one. The client
    // reloads on this 409 and asks to keep or replace it.
    if (existing && existing.expiration_date !== expirationDate) {
      throw new DomainError(409, LOT_EXPIRATION_CONFLICT_MESSAGE);
    }
    const identified = tracking.reduce((total, item) => total + BigInt(item.quantity_micros_text), 0n);
    const counted = line.counted_micros_text === null ? null : BigInt(line.counted_micros_text);
    const nextCount = entry.mode === 'count' ? (counted ?? 0n) + micros : counted;
    if (nextCount === null || identified + micros > nextCount || nextCount > MAX_STOCK_MICROS) {
      throw new DomainError(422, 'tracking quantity exceeds physical quantity');
    }
    const newNonce = crypto.randomUUID();
    const results = await db.batch([
      db.prepare(`UPDATE stock_count_sessions SET mutation_nonce = ? WHERE id = ? AND mutation_nonce = ?`).bind(newNonce, sessionId, session.mutation_nonce),
      db.prepare(`UPDATE stock_count_lines SET counted_micros = CAST(? AS INTEGER), tracking_type = ? WHERE id = ? AND session_id = ? AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`).bind(nextCount.toString(), trackingType, lineId, sessionId, sessionId, newNonce),
      db.prepare(`INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros, expiration_date)
        SELECT ?, ?, ?, CAST(? AS INTEGER), ? WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)
        ON CONFLICT(line_id, identifier_key) DO UPDATE SET quantity_micros = quantity_micros + excluded.quantity_micros`).bind(lineId, identifier, key, micros.toString(), expirationDate, sessionId, newNonce),
      db.prepare(`INSERT INTO stock_count_scan_events (session_id, line_id, scanned_code, delta_micros, actor)
        SELECT ?, ?, ?, CAST(? AS INTEGER), ? WHERE ? = 'count' AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`).bind(sessionId, lineId, line.item_code, micros.toString(), actor, entry.mode, sessionId, newNonce),
      db.prepare(`UPDATE stock_count_sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = ? AND mutation_nonce = ?`).bind(sessionId, newNonce),
      ...lineReadStmts(db, sessionId, lineId),
      contributorStatement(db, sessionId, actor, newNonce),
    ]);
    if ((results[0].meta?.changes ?? 0) === 0) continue;
    const updatedLine = (results[5].results?.[0] ?? null) as LineRow | null;
    if (!updatedLine) throw new Error('Failed to load updated line');
    return assembleLines([updatedLine], (results[6].results ?? []) as TrackingEntryRow[], (results[7].results ?? []) as PendingIssueRow[], session.blind_mode !== 0)[0];
  }
  throw new DomainError(409, 'stock count session conflict');
}

export async function replaceLineTrackingEntries(
  db: D1Database,
  sessionId: number,
  lineId: number,
  entries: Array<{ identifier: string; quantity: string; expiration_date?: string | null }>,
  expectedEntries: Array<{ identifier: string; quantity: string; expiration_date?: string | null }>,
  derive: { mode: 'derive'; expected_count: string | null } | undefined,
  actor: string,
  lockToken: string | undefined,
): Promise<StockCountLine> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { session, line, tracking, pending } = await loadSingleLine(db, sessionId, lineId);
    assertActiveLease(session, actor, lockToken);
    if (tracking.length !== expectedEntries.length || tracking.some((current, index) => {
      const expected = expectedEntries[index];
      return !expected || current.identifier !== expected.identifier ||
        formatStockQuantity(BigInt(current.quantity_micros_text)) !== expected.quantity ||
        current.expiration_date !== (expected.expiration_date ?? null);
    })) throw new DomainError(409, 'tracking entries changed; reload before saving');
    if (derive && (line.counted_micros_text === null ? null : formatStockQuantity(BigInt(line.counted_micros_text))) !== derive.expected_count) {
      throw new DomainError(409, 'physical quantity changed; reload before saving');
    }

    // A None line may only edit the mismatched entries a Last Scan attached;
    // it never derives its count from them.
    if (line.tracking_type === 'unknown' || (line.tracking_type === 'none' && derive)) {
      throw new DomainError(409, 'stock count session conflict');
    }

    const chunker = new JsonTupleChunker();
    const seenKeys = new Set<string>();
    const dispatchedSerials = line.tracking_type === 'serial' ? dispatchSerialKeys(pending) : new Set<string>();
    let totalMicros = 0n;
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
      if (seenKeys.has(idKey) || dispatchedSerials.has(idKey)) {
        throw new DomainError(422, 'duplicate tracking identifier');
      }
      seenKeys.add(idKey);
      totalMicros += micros;
      if (totalMicros > MAX_STOCK_MICROS) throw new DomainError(422, 'tracking quantity is too large');
      chunker.push([identifier, idKey, micros.toString(), validateExpirationDate(entry.expiration_date)]);
    }
    if (derive && entries.length === 0) throw new DomainError(422, 'at least one tracking entry is required');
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
            `INSERT INTO stock_count_tracking_entries (line_id, identifier, identifier_key, quantity_micros, expiration_date)
             SELECT
               ?,
               json_extract(j.value, '$[0]'),
               json_extract(j.value, '$[1]'),
               CAST(json_extract(j.value, '$[2]') AS INTEGER),
               json_extract(j.value, '$[3]')
             FROM json_each(?) j
             WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`,
          )
          .bind(line.id, chunkJson, sessionId, newNonce),
      );
    }
    if (derive) {
      stmts.push(db.prepare(`UPDATE stock_count_lines SET counted_micros = CAST(? AS INTEGER) WHERE id = ? AND session_id = ? AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`).bind(totalMicros.toString(), lineId, sessionId, sessionId, newNonce));
    }

    const readStartIdx = stmts.length;
    stmts.push(...lineReadStmts(db, sessionId, line.id));
    stmts.push(contributorStatement(db, sessionId, actor, newNonce));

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
  issues: Array<{ reference: string; quantity: string; recipient: string; direction?: 'receipt' | 'dispatch'; arrival_date?: string | null; notes?: string | null; expiration_date?: string | null; tracking_entries?: StockCountTrackingEntry[] }>,
  actor: string,
  lockToken: string | undefined,
): Promise<StockCountLine> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { session, line, tracking, pending } = await loadSingleLine(db, sessionId, lineId);
    assertActiveLease(session, actor, lockToken);


    const chunker = new JsonTupleChunker();
    const seenRefs = new Set<string>();
    const serials = new Set(line.tracking_type === 'serial' ? tracking.map((entry) => stockCodeKey(entry.identifier)) : []);
    const incoming = new Set<string>();
    let receiptTotal = 0n;
    for (const issue of issues) {
      const reference = issue.reference.trim();
      const recipient = issue.recipient.trim();
      const receipt = issue.direction === 'receipt';
      const arrival = receipt ? validateExpirationDate(issue.arrival_date) : null;
      if (receipt && (!arrival || !recipient)) throw new DomainError(422, 'Enter the arrival date and sender for the pending receipt');
      const refKey = reference.toUpperCase();
      let micros: bigint;
      try {
        micros = parseStockQuantity(issue.quantity);
      } catch {
        throw new DomainError(422, 'invalid pending issue');
      }
      if (receipt) receiptTotal += micros;
      const legacy = pending.find((row) => row.reference === reference && row.approved_by && row.recipient === null);
      const unchangedLegacy = legacy && !recipient && BigInt(legacy.quantity_micros_text) === micros && !issue.notes && !issue.expiration_date && !(issue.tracking_entries?.length);
      if (
        !reference ||
        (!recipient && !unchangedLegacy) ||
        micros <= 0n ||
        (line.tracking_type === 'serial' && micros % STOCK_MICRO_SCALE !== 0n)
      ) {
        throw new DomainError(422, 'invalid pending issue');
      }
      if (seenRefs.has(refKey)) {
        throw new DomainError(422, 'duplicate pending reference');
      }
      seenRefs.add(refKey);
      let allocated = 0n;
      const identifiers = new Set<string>();
      const allocations = (issue.tracking_entries ?? []).map((entry) => {
        const identifier = entry.identifier.trim();
        const key = stockCodeKey(identifier);
        let quantity: bigint;
        try { quantity = parseStockQuantity(entry.quantity); } catch { throw new DomainError(422, 'invalid dispatch allocation'); }
        if (!identifier || identifier === '-' || identifier.includes(';') || identifiers.has(key) || quantity <= 0n || (line.tracking_type === 'serial' && (quantity !== STOCK_MICRO_SCALE || (receipt ? incoming : serials).has(key)))) throw new DomainError(422, 'invalid movement allocation');
        identifiers.add(key);
        if (line.tracking_type === 'serial') (receipt ? incoming : serials).add(key);
        allocated += quantity;
        return { identifier, quantity: formatStockQuantity(quantity), expiration_date: validateExpirationDate(entry.expiration_date) };
      });
      if (allocated > micros) throw new DomainError(422, 'movement allocations exceed quantity');
      chunker.push([reference, micros.toString(), recipient || null, issue.notes?.trim() || null, validateExpirationDate(issue.expiration_date), JSON.stringify(allocations), receipt ? 'receipt' : 'dispatch', arrival]);
    }
    if (receiptTotal > BigInt(line.counted_micros_text ?? '0')) throw new DomainError(422, 'Pending receipts exceed the physical count');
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
    ];

    for (const chunkJson of chunks) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO stock_count_pending_issues (line_id, reference, quantity_micros, recorded_by, recipient, notes, expiration_date, tracking_entries, direction, arrival_date, write_nonce)
             SELECT
               ?,
               json_extract(j.value, '$[0]'),
               CAST(json_extract(j.value, '$[1]') AS INTEGER),
               ?,
               json_extract(j.value, '$[2]'), json_extract(j.value, '$[3]'), json_extract(j.value, '$[4]'), json_extract(j.value, '$[5]'), json_extract(j.value, '$[6]'), json_extract(j.value, '$[7]'), ?
             FROM json_each(?) j
             WHERE EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)
             ON CONFLICT(line_id, reference) DO UPDATE SET direction = excluded.direction, arrival_date = excluded.arrival_date, quantity_micros = excluded.quantity_micros, recipient = excluded.recipient, notes = excluded.notes, expiration_date = excluded.expiration_date, tracking_entries = excluded.tracking_entries, recorded_by = CASE WHEN stock_count_pending_issues.recipient IS NOT NULL OR excluded.recipient IS NULL THEN stock_count_pending_issues.recorded_by ELSE excluded.recorded_by END, write_nonce = excluded.write_nonce`,
          )
          .bind(line.id, actor, newNonce, chunkJson, sessionId, newNonce),
      );
    }
    stmts.push(db.prepare(`DELETE FROM stock_count_pending_issues WHERE line_id = ? AND (write_nonce IS NULL OR write_nonce != ?) AND EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?)`)
      .bind(line.id, newNonce, sessionId, newNonce));

    const readStartIdx = stmts.length;
    stmts.push(...lineReadStmts(db, sessionId, line.id));
    stmts.push(contributorStatement(db, sessionId, actor, newNonce));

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
    if (session.status !== 'active') {
      throw new DomainError(409, 'stock count session is frozen; refresh its status');
    }

    const newToken = generateLockToken();
    const newNonce = crypto.randomUUID();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE stock_count_sessions
           SET locked_by = ?, lock_token = ?, mutation_nonce = ?,
               locked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND workflow_status = 'active' AND mutation_nonce = ?`,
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
         WHERE id = ? AND workflow_status = ? AND (? = 1 OR created_by COLLATE NOCASE = ?)`,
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

type ReviewGrants = { review: boolean; selfApprove: boolean };

export async function canReviewStockCountSession(db: D1Database, sessionId: number, actor: string, grants: ReviewGrants): Promise<boolean> {
  const row = await db.prepare(`SELECT contributor_history_complete,
    EXISTS(SELECT 1 FROM stock_count_contributors WHERE session_id = s.id AND actor COLLATE NOCASE = ?) AS contributed
    FROM stock_count_sessions s WHERE id = ?`).bind(actor, sessionId)
    .first<{ contributor_history_complete: number; contributed: number }>();
  if (!row) throw new DomainError(404, 'stock count session or line not found');
  if (row.contributed) return grants.selfApprove;
  // An unrecorded actor on a legacy session may still have contributed.
  return grants.review && (row.contributor_history_complete === 1 || grants.selfApprove);
}

async function transitionSession(db: D1Database, sessionId: number, revision: number, actor: string, action: 'submitted' | 'verified' | 'returned', options: { token?: string; edit?: boolean; reason?: string; grants?: ReviewGrants; exportAcknowledgement?: number } = {}): Promise<StockCountSessionMutationResponse> {
  const before = await db.batch(sessionDetailReadStmts(db, sessionId));
  const session = (before[0].results?.[0] ?? null) as SessionRow | null;
  if (!session) throw new DomainError(404, 'stock count session or line not found');
  if (session.revision !== revision) throw new DomainError(409, 'Session revision changed; refresh and try again');
  if (action === 'submitted') {
    assertActiveLease(session, actor, options.token);
  } else {
    if (!options.grants || !await canReviewStockCountSession(db, sessionId, actor, options.grants)) {
      throw new DomainError(403, 'Review requires independent Review or applicable Self Approve permission');
    }
    if (action === 'verified' ? session.status !== 'submitted' : session.status !== 'submitted' && session.status !== 'verified') {
      throw new DomainError(409, 'Session status changed; refresh and try again');
    }
    if (action === 'verified') {
      const lines = assembleLines((before[1].results ?? []) as LineRow[], (before[2].results ?? []) as TrackingEntryRow[], (before[3].results ?? []) as PendingIssueRow[], false);
      const unresolved = lines.find(line => line.proposed_reconciled_qty === null);
      if (unresolved) throw new DomainError(409, `Resolve the missing count for ${unresolved.item_code} before verification`);
    }
  }
  const nonce = crypto.randomUUID();
  const token = generateLockToken();
  const nextStatus = action === 'returned' ? 'active' : action;
  const nextRevision = action === 'returned' ? revision + 1 : revision;
  const lockedBy = action === 'returned' && options.edit ? actor : '';
  const results = await db.batch([
    db.prepare(`UPDATE stock_count_sessions SET workflow_status = ?, revision = ?, locked_by = ?, lock_token = ?, mutation_nonce = ?,
      verified_by = CASE WHEN ? = 'verified' THEN ? ELSE NULL END,
      verified_at = CASE WHEN ? = 'verified' THEN CURRENT_TIMESTAMP ELSE NULL END,
      verified_revision = CASE WHEN ? = 'verified' THEN ? ELSE NULL END,
      locked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND workflow_status = ? AND revision = ? AND mutation_nonce = ?
      AND (? != 'returned' OR workflow_status != 'verified' OR COALESCE((SELECT MAX(id) FROM stock_count_export_history WHERE session_id = ? AND revision = ? AND output_type = 'accurate_import'), 0) = ?)`)
      .bind(nextStatus, nextRevision, lockedBy, token, nonce, action, actor, action, action, revision, sessionId, session.status, revision, session.mutation_nonce, action, sessionId, revision, options.exportAcknowledgement ?? 0),
    db.prepare(`INSERT INTO stock_count_session_transitions (session_id, revision, action, actor, reason)
      SELECT id, ?, ?, ?, ? FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?`)
      .bind(revision, action, actor, options.reason ?? null, sessionId, nonce),
    ...sessionDetailReadStmts(db, sessionId),
  ]);
  if (!(results[0].meta?.changes ?? 0)) throw new DomainError(409, 'Session changed; refresh and try again');
  return { session: assembleDetailFromBatch(results, 2, lockedBy ? token : undefined, false, actor), lock_token: lockedBy ? token : '' };
}

export async function submitStockCountSession(db: D1Database, id: number, revision: number, actor: string, token: string) {
  return (await transitionSession(db, id, revision, actor, 'submitted', { token })).session;
}

export async function verifyStockCountSession(db: D1Database, id: number, revision: number, actor: string, grants: ReviewGrants) {
  return (await transitionSession(db, id, revision, actor, 'verified', { grants })).session;
}

export async function returnStockCountSession(db: D1Database, id: number, revision: number, actor: string, grants: ReviewGrants, edit: boolean, reason?: string, exportAcknowledgement?: number) {
  return transitionSession(db, id, revision, actor, 'returned', { grants, edit, reason, exportAcknowledgement });
}

export async function acquireStockCountSession(db: D1Database, id: number, actor: string): Promise<StockCountSessionMutationResponse> {
  const token = generateLockToken();
  const nonce = crypto.randomUUID();
  const results = await db.batch([
    db.prepare(`UPDATE stock_count_sessions SET locked_by = ?, lock_token = ?, mutation_nonce = ?, locked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND workflow_status = 'active' AND locked_by = ''`).bind(actor, token, nonce, id),
    ...sessionDetailReadStmts(db, id),
  ]);
  if (!(results[0].meta?.changes ?? 0)) throw new DomainError(409, 'Session is frozen or already locked; refresh and try again');
  return { session: assembleDetailFromBatch(results, 1, token, false, actor), lock_token: token };
}
