import { isBarcodeQueueRow, type BarcodeQueueRow } from './barcode-queue-row';
import type { BarcodeQueueItem, BarcodeQueueSummary } from './barcode-queue-db';

const endpoint = '/_warehouse/barcode-queue-sync';
const MAX_CHUNK = 512 * 1024;
const MAX_TOTAL = 32 * 1024 * 1024;
const encoder = new TextEncoder();
export interface CloudQueueSnapshot { revision: string; savedAt: string; rowCount: number; chunkCount: number }
export interface QueueSyncAccess {
  readRowBatch(afterId: number, revision: number): Promise<BarcodeQueueItem[]>;
  refreshQueue(): Promise<BarcodeQueueSummary>;
  stageIncoming(operationId: string, ordinal: number, rows: BarcodeQueueRow[]): Promise<void>;
  discardIncoming(operationId: string): Promise<void>;
  restoreIncoming(operationId: string, expectedRevision: number): Promise<number>;
}
export interface QueueSyncProgress { chunks: number; rows: number }

function object(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function snapshot(value: unknown): value is CloudQueueSnapshot {
  return object(value) && typeof value.revision === 'string' && typeof value.savedAt === 'string' && typeof value.rowCount === 'number' && Number.isSafeInteger(value.rowCount) && value.rowCount > 0 && typeof value.chunkCount === 'number' && Number.isSafeInteger(value.chunkCount) && value.chunkCount > 0;
}
async function json(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, cache: 'no-store' });
  const value: unknown = await response.json().catch(() => undefined);
  if (!response.ok) throw new Error(object(value) && typeof value.error === 'string' ? value.error : `Cloud copy request failed (${response.status})`);
  if (!object(value)) throw new Error('Invalid cloud copy response');
  return value;
}
async function post(body: object, signal?: AbortSignal): Promise<Record<string, unknown>> {
  return json(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
}
export async function getCloudQueueSnapshot(signal?: AbortSignal): Promise<CloudQueueSnapshot | null> {
  const response = await json(endpoint, { signal });
  if (response.snapshot === null) return null;
  if (!snapshot(response.snapshot)) throw new Error('Invalid cloud copy metadata');
  return response.snapshot;
}
function checkSignal(signal?: AbortSignal): void { if (signal?.aborted) throw new DOMException('Aborted', 'AbortError'); }
function asRow(item: BarcodeQueueItem): BarcodeQueueRow {
  return { selected: item.selected, itemNo: item.itemNo, itemName: item.itemName, barcode: item.barcode, quantity: item.quantity, unit: item.unit };
}

export async function saveCloudQueue(queue: QueueSyncAccess, local: BarcodeQueueSummary, cloud: CloudQueueSnapshot | null, signal?: AbortSignal, progress?: (value: QueueSyncProgress) => void): Promise<CloudQueueSnapshot> {
  if (!local.rowCount) throw new Error('The local queue is empty');
  let uploadRevision: string | undefined;
  try {
    checkSignal(signal);
    if ((await queue.refreshQueue()).revision !== local.revision) throw new Error('Local queue changed; confirm the save again');
    const begin = await post({ action: 'begin', expectedRevision: cloud?.revision ?? null }, signal);
    if (typeof begin.uploadRevision !== 'string') throw new Error('Invalid upload response');
    uploadRevision = begin.uploadRevision;
    let after = 0, rowCount = 0, chunkCount = 0, totalBytes = 0;
    const send = async (rows: BarcodeQueueRow[], bytes: number) => {
      if ((await queue.refreshQueue()).revision !== local.revision) throw new Error('Local queue changed; confirm the save again');
      totalBytes += bytes;
      if (totalBytes > MAX_TOTAL) throw new Error('Cloud copy exceeds 32 MiB');
      const result = await post({ action: 'chunk', uploadRevision, index: chunkCount, rows }, signal);
      if (result.nextChunk !== chunkCount + 1) throw new Error('Invalid cloud upload progress');
      chunkCount++; rowCount += rows.length;
      progress?.({ chunks: chunkCount, rows: rowCount });
    };
    while (true) {
      checkSignal(signal);
      const batch = await queue.readRowBatch(after, local.revision);
      if (!batch.length) break;
      let chunk: BarcodeQueueRow[] = [];
      let bytes = 2;
      for (const item of batch) {
        const row = asRow(item);
        if (!isBarcodeQueueRow(row)) throw new Error('Local queue contains an invalid row');
        const rowBytes = encoder.encode(JSON.stringify(row)).byteLength;
        const nextBytes = bytes + rowBytes + (chunk.length ? 1 : 0);
        if (nextBytes > MAX_CHUNK) {
          await send(chunk, bytes);
          chunk = []; bytes = 2;
        }
        bytes += rowBytes + (chunk.length ? 1 : 0);
        chunk.push(row);
      }
      if (chunk.length) await send(chunk, bytes);
      after = batch[batch.length - 1].id;
    }
    if (rowCount !== local.rowCount || (await queue.refreshQueue()).revision !== local.revision) throw new Error('Local queue changed; confirm the save again');
    checkSignal(signal);
    const result = await post({ action: 'finish', uploadRevision, chunkCount, rowCount }, signal);
    if (!snapshot(result.snapshot) || result.snapshot.revision !== uploadRevision) throw new Error('Invalid cloud copy response');
    return result.snapshot;
  } catch (error) {
    if (uploadRevision && !signal?.aborted) await post({ action: 'cancel', uploadRevision }).catch(() => {});
    throw error;
  }
}

export async function restoreCloudQueue(queue: QueueSyncAccess, localRevision: number, cloud: CloudQueueSnapshot, signal?: AbortSignal, progress?: (value: QueueSyncProgress) => void): Promise<number> {
  const operationId = crypto.randomUUID();
  try {
    let rowCount = 0;
    for (let index = 0; index < cloud.chunkCount; index++) {
      checkSignal(signal);
      if ((await queue.refreshQueue()).revision !== localRevision) throw new Error('Local queue changed; confirm the restore again');
      const response = await json(`${endpoint}?revision=${encodeURIComponent(cloud.revision)}&chunk=${index}`, { signal });
      if (!Array.isArray(response.rows) || response.rows.length < 1 || response.rows.length > 256 || !response.rows.every(isBarcodeQueueRow)) throw new Error('Cloud copy contains invalid rows');
      rowCount += response.rows.length;
      if (!Number.isSafeInteger(rowCount) || rowCount > cloud.rowCount) throw new Error('Cloud copy row count does not match');
      await queue.stageIncoming(operationId, index, response.rows);
      progress?.({ chunks: index + 1, rows: rowCount });
    }
    if (rowCount !== cloud.rowCount) throw new Error('Cloud copy row count does not match');
    const latest = await getCloudQueueSnapshot(signal);
    if (!latest || latest.revision !== cloud.revision || latest.rowCount !== cloud.rowCount || latest.chunkCount !== cloud.chunkCount) throw new Error('Cloud copy changed; confirm the restore again');
    checkSignal(signal);
    return await queue.restoreIncoming(operationId, localRevision);
  } catch (error) {
    await queue.discardIncoming(operationId).catch(() => {});
    throw error;
  }
}
