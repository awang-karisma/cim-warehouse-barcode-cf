import 'server-only';
import { BARCODE_PAGE_GRANT } from '../domain';
import { isBarcodeQueueRow } from '../lib/barcode-queue-row';
import { DomainError } from './auth-repository';
import type { WorkerBindings } from './env';
import { isAuthBypassEnabled } from './google-auth';
import { assertSameOriginMutation, authorizeWarehouse } from './request';

const MAX_ENVELOPE = 512 * 1024 + 4096;
const MAX_CHUNK = 512 * 1024;
const MAX_SNAPSHOT = 32 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
interface SnapshotRow {
  active_revision: string | null;
  saved_at: string | null;
  active_rows: number;
  active_chunks: number;
  pending_revision: string | null;
  pending_bytes: number;
}
interface Snapshot { revision: string; savedAt: string; rowCount: number; chunkCount: number }
function snapshot(row: SnapshotRow | null): Snapshot | null {
  return row?.active_revision && row.saved_at ? { revision: row.active_revision, savedAt: row.saved_at, rowCount: row.active_rows, chunkCount: row.active_chunks } : null;
}
function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}
function revision(value: unknown): value is string { return typeof value === 'string' && UUID.test(value); }
function integer(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }
function badShape(): never { throw new DomainError(422, 'Invalid queue sync request'); }

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') throw new DomainError(415, 'Expected application/json');
  if (!request.body) return badShape();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    size += result.value.byteLength;
    if (size > MAX_ENVELOPE) { await reader.cancel(); throw new DomainError(413, 'Queue sync request is too large'); }
    chunks.push(result.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try {
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!value || typeof value !== 'object' || Array.isArray(value)) return badShape();
    return Object.fromEntries(Object.entries(value));
  } catch (error) {
    if (error instanceof DomainError) throw error;
    return badShape();
  }
}
async function current(db: D1Database, owner: string): Promise<SnapshotRow | null> {
  return db.prepare('SELECT active_revision, saved_at, active_rows, active_chunks, pending_revision, pending_bytes FROM barcode_queue_snapshots WHERE owner = ?').bind(owner).first<SnapshotRow>();
}
function changed(result: D1Result): boolean { return (result.meta.changes ?? 0) === 1; }

export async function handleBarcodeQueueSync(request: Request, bindings: WorkerBindings): Promise<Response> {
  const headers = new Headers({ 'Cache-Control': 'no-store', Allow: 'GET, POST' });
  const respond = (body: unknown, status = 200) => Response.json(body, { status, headers });
  try {
    const method = request.method.toUpperCase();
    if (method !== 'GET' && method !== 'POST') return respond({ error: 'Method not allowed' }, 405);
    if (method === 'POST') assertSameOriginMutation(request);
    const user = await authorizeWarehouse(request, bindings, headers, BARCODE_PAGE_GRANT);
    if (isAuthBypassEnabled(bindings) && !['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname)) throw new DomainError(403, 'Cloud copy requires authenticated access');
    const owner = user.email.trim().toLowerCase();
    if (!owner) throw new DomainError(401, 'Not authenticated');
    const db = bindings.DB;
    if (method === 'GET') {
      const params = new URL(request.url).searchParams;
      if (!params.size) return respond({ snapshot: snapshot(await current(db, owner)) });
      if (params.size !== 2 || params.getAll('revision').length !== 1 || params.getAll('chunk').length !== 1) return badShape();
      const requested = params.get('revision');
      const rawIndex = params.get('chunk');
      if (!revision(requested) || rawIndex === null || !/^\d+$/.test(rawIndex) || !integer(Number(rawIndex))) return badShape();
      const state = snapshot(await current(db, owner));
      if (!state) throw new DomainError(404, 'Cloud copy not found');
      if (state.revision !== requested) throw new DomainError(409, 'Cloud copy changed; confirm again');
      const chunk = await db.prepare('SELECT payload FROM barcode_queue_snapshot_chunks WHERE owner = ? AND revision = ? AND chunk_index = ? AND EXISTS (SELECT 1 FROM barcode_queue_snapshots WHERE owner = ? AND active_revision = ?)').bind(owner, requested, Number(rawIndex), owner, requested).first<{ payload: string }>();
      if (!chunk) {
        const latest = snapshot(await current(db, owner));
        if (latest && latest.revision !== requested) throw new DomainError(409, 'Cloud copy changed; confirm again');
        throw new DomainError(404, 'Cloud copy chunk not found');
      }
      return respond({ rows: JSON.parse(chunk.payload) });
    }

    const command = await readBody(request);
    if (command.action === 'begin') {
      if (!exactKeys(command, ['action', 'expectedRevision']) || !(command.expectedRevision === null || revision(command.expectedRevision))) return badShape();
      const upload = crypto.randomUUID();
      const results = await db.batch([
        db.prepare('INSERT INTO barcode_queue_snapshots (owner) VALUES (?) ON CONFLICT(owner) DO NOTHING').bind(owner),
        db.prepare('DELETE FROM barcode_queue_snapshot_chunks WHERE owner = ? AND revision = (SELECT pending_revision FROM barcode_queue_snapshots WHERE owner = ? AND active_revision IS ?)').bind(owner, owner, command.expectedRevision),
        db.prepare('UPDATE barcode_queue_snapshots SET pending_revision = ?, pending_base_revision = active_revision, pending_rows = 0, pending_bytes = 0, next_chunk = 0 WHERE owner = ? AND active_revision IS ?').bind(upload, owner, command.expectedRevision),
      ]);
      if (!changed(results[2])) throw new DomainError(409, 'Cloud copy changed; confirm again');
      return respond({ uploadRevision: upload });
    }
    if (command.action === 'chunk') {
      if (!exactKeys(command, ['action', 'uploadRevision', 'index', 'rows']) || !revision(command.uploadRevision) || !integer(command.index) || !Array.isArray(command.rows) || command.rows.length < 1 || command.rows.length > 256 || !command.rows.every(isBarcodeQueueRow)) return badShape();
      const payload = JSON.stringify(command.rows);
      const bytes = new TextEncoder().encode(payload).byteLength;
      if (bytes > MAX_CHUNK) throw new DomainError(413, 'Queue sync chunk is too large');
      const results = await db.batch([
        db.prepare('INSERT INTO barcode_queue_snapshot_chunks (owner, revision, chunk_index, payload) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM barcode_queue_snapshots WHERE owner = ? AND pending_revision = ? AND next_chunk = ? AND pending_bytes + ? <= ?)').bind(owner, command.uploadRevision, command.index, payload, owner, command.uploadRevision, command.index, bytes, MAX_SNAPSHOT),
        db.prepare('UPDATE barcode_queue_snapshots SET pending_rows = pending_rows + ?, pending_bytes = pending_bytes + ?, next_chunk = next_chunk + 1 WHERE owner = ? AND pending_revision = ? AND next_chunk = ? AND pending_bytes + ? <= ? AND EXISTS (SELECT 1 FROM barcode_queue_snapshot_chunks WHERE owner = ? AND revision = ? AND chunk_index = ?)').bind(command.rows.length, bytes, owner, command.uploadRevision, command.index, bytes, MAX_SNAPSHOT, owner, command.uploadRevision, command.index),
      ]);
      if (!changed(results[0]) || !changed(results[1])) {
        const state = await current(db, owner);
        if (state?.pending_revision === command.uploadRevision && state.pending_bytes + bytes > MAX_SNAPSHOT) throw new DomainError(413, 'Cloud copy exceeds 32 MiB');
        throw new DomainError(409, 'Upload changed or chunk is out of order');
      }
      return respond({ nextChunk: command.index + 1 });
    }
    if (command.action === 'finish') {
      if (!exactKeys(command, ['action', 'uploadRevision', 'chunkCount', 'rowCount']) || !revision(command.uploadRevision) || !integer(command.chunkCount) || command.chunkCount < 1 || !integer(command.rowCount) || command.rowCount < 1) return badShape();
      const savedAt = new Date().toISOString();
      const results = await db.batch([
        db.prepare('UPDATE barcode_queue_snapshots SET active_revision = pending_revision, saved_at = ?, active_rows = pending_rows, active_chunks = next_chunk, pending_revision = NULL, pending_base_revision = NULL, pending_rows = 0, pending_bytes = 0, next_chunk = 0 WHERE owner = ? AND pending_revision = ? AND next_chunk = ? AND pending_rows = ? AND active_revision IS pending_base_revision').bind(savedAt, owner, command.uploadRevision, command.chunkCount, command.rowCount),
        db.prepare('DELETE FROM barcode_queue_snapshot_chunks WHERE owner = ? AND revision <> ? AND EXISTS (SELECT 1 FROM barcode_queue_snapshots WHERE owner = ? AND active_revision = ? AND pending_revision IS NULL)').bind(owner, command.uploadRevision, owner, command.uploadRevision),
      ]);
      if (!changed(results[0])) throw new DomainError(409, 'Upload or cloud copy changed; confirm again');
      return respond({ snapshot: { revision: command.uploadRevision, savedAt, rowCount: command.rowCount, chunkCount: command.chunkCount } });
    }
    if (command.action === 'cancel') {
      if (!exactKeys(command, ['action', 'uploadRevision']) || !revision(command.uploadRevision)) return badShape();
      const results = await db.batch([
        db.prepare('DELETE FROM barcode_queue_snapshot_chunks WHERE owner = ? AND revision = ? AND EXISTS (SELECT 1 FROM barcode_queue_snapshots WHERE owner = ? AND pending_revision = ?)').bind(owner, command.uploadRevision, owner, command.uploadRevision),
        db.prepare('UPDATE barcode_queue_snapshots SET pending_revision = NULL, pending_base_revision = NULL, pending_rows = 0, pending_bytes = 0, next_chunk = 0 WHERE owner = ? AND pending_revision = ?').bind(owner, command.uploadRevision),
      ]);
      return respond({ cancelled: changed(results[1]) });
    }
    return badShape();
  } catch (error) {
    if (error instanceof DomainError) return respond({ error: error.message }, error.status);
    const category = error instanceof Error ? error.constructor.name : typeof error;
    console.error(`[warehouse] handleBarcodeQueueSync failed (${category})`);
    return respond({ error: 'Internal server error' }, 500);
  }
}
