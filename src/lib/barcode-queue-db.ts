import { QTY_MODE, type QtyMode } from '~/domain';
import { printCopyCount } from './barcode-print-layout';
import { isBarcodeQueueRow, type BarcodeQueueRow } from './barcode-queue-row';

export interface BarcodeQueueItem extends BarcodeQueueRow { id: number }
export interface BarcodeQueueSummary {
  revision: number;
  nextId: number;
  rowCount: number;
  selectedCount: number;
  selectedCopies: number;
}
interface StoredRow extends BarcodeQueueItem { selectedKey: 0 | 1 }
interface QueueMeta extends BarcodeQueueSummary { key: 'queue' }
interface QueueBlock { block: number; rowCount: number; selectedCount: number; selectedCopies: number }

const BLOCK_SIZE = 256;
const PAGE_SIZE = 100;
const initialMeta = (): QueueMeta => ({ key: 'queue', revision: 0, nextId: 1, rowCount: 0, selectedCount: 0, selectedCopies: 0 });
const initialBlock = (block: number): QueueBlock => ({ block, rowCount: 0, selectedCount: 0, selectedCopies: 0 });
const blockId = (id: number) => Math.floor((id - 1) / BLOCK_SIZE);

export class BarcodeQueueConflictError extends Error {
  constructor() { super('The queue changed in another operation. Refresh and try again.'); }
}

function safeAdd(a: number, b: number): number {
  const result = a + b;
  if (!Number.isSafeInteger(result) || result < 0) throw new Error('Queue totals exceed the safe integer limit');
  return result;
}
function applyStats(target: QueueMeta | QueueBlock, row: BarcodeQueueRow, direction: 1 | -1): void {
  target.rowCount = safeAdd(target.rowCount, direction);
  if (row.selected) {
    target.selectedCount = safeAdd(target.selectedCount, direction);
    target.selectedCopies = safeAdd(target.selectedCopies, direction * printCopyCount(row.quantity, QTY_MODE.MULTIPLY));
  }
}
function wireRow(row: StoredRow): BarcodeQueueItem {
  return { id: row.id, selected: row.selected, itemNo: row.itemNo, itemName: row.itemName, barcode: row.barcode, quantity: row.quantity, unit: row.unit };
}
function validRevision(revision: number): void {
  if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Invalid queue revision');
}
function validRow(row: BarcodeQueueRow): void {
  if (!isBarcodeQueueRow(row)) throw new Error('Invalid queue row or row exceeds 4 KiB');
}
function transactionFailure(tx: IDBTransaction): Error {
  return tx.error ?? new Error('Queue storage transaction failed');
}

export class BarcodeQueueConnection {
  private channel: BroadcastChannel | undefined;
  private listeners = new Set<(revision: number) => void>();
  private closed = false;

  constructor(private readonly db: IDBDatabase, owner: string) {
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`warehouse-barcode-queue-v1:${encodeURIComponent(owner)}`);
      this.channel.onmessage = (event: MessageEvent<unknown>) => {
        if (typeof event.data === 'number' && Number.isSafeInteger(event.data) && event.data >= 0) {
          for (const listener of this.listeners) listener(event.data);
        }
      };
    }
    db.onversionchange = () => this.close();
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.channel?.close();
    this.db.close();
    this.listeners.clear();
    this.channel = undefined;
  }
  subscribe(listener: (revision: number) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private announce(revision: number): void {
    try { this.channel?.postMessage(revision); } catch { /* The committed transaction remains authoritative. */ }
  }

  readSummary(): Promise<BarcodeQueueSummary> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('meta', 'readonly');
      let result: QueueMeta;
      tx.objectStore('meta').get('queue').onsuccess = (event) => { result = (event.target as IDBRequest<QueueMeta>).result; };
      tx.oncomplete = () => resolve({ revision: result.revision, nextId: result.nextId, rowCount: result.rowCount, selectedCount: result.selectedCount, selectedCopies: result.selectedCopies });
      tx.onabort = () => reject(transactionFailure(tx));
    });
  }

  readPage(page: number, revision: number): Promise<BarcodeQueueItem[]> {
    validRevision(revision);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger((page - 1) * PAGE_SIZE)) return Promise.reject(new Error('Invalid queue page'));
    return this.readRows(revision, (store, done, fail) => {
      const output: BarcodeQueueItem[] = [];
      const request = store.openCursor();
      let skipped = false;
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { done(output); return; }
        if (!skipped && page > 1) { skipped = true; cursor.advance((page - 1) * PAGE_SIZE); return; }
        output.push(wireRow(cursor.value));
        if (output.length === PAGE_SIZE) done(output); else cursor.continue();
      };
      request.onerror = () => fail(request.error ?? new Error('Queue page read failed'));
    });
  }

  readRowBatch(afterId: number, revision: number): Promise<BarcodeQueueItem[]> {
    validRevision(revision);
    if (!Number.isSafeInteger(afterId) || afterId < 0) return Promise.reject(new Error('Invalid queue row cursor'));
    return this.readRows(revision, (store, done, fail) => {
      const output: BarcodeQueueItem[] = [];
      const request = store.openCursor(IDBKeyRange.lowerBound(afterId, true));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { done(output); return; }
        output.push(wireRow(cursor.value));
        if (output.length === BLOCK_SIZE) done(output); else cursor.continue();
      };
      request.onerror = () => fail(request.error ?? new Error('Queue batch read failed'));
    });
  }

  private readRows(revision: number, read: (store: IDBObjectStore, done: (rows: BarcodeQueueItem[]) => void, fail: (error: Error) => void) => void): Promise<BarcodeQueueItem[]> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(['meta', 'rows'], 'readonly');
      let result: BarcodeQueueItem[] = [];
      let failure: Error | undefined;
      const fail = (error: Error) => { failure = error; tx.abort(); };
      const meta = tx.objectStore('meta').get('queue');
      meta.onsuccess = () => {
        if (meta.result.revision !== revision) { fail(new BarcodeQueueConflictError()); return; }
        read(tx.objectStore('rows'), (rows) => { result = rows; }, fail);
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? transactionFailure(tx));
    });
  }

  readSelectedCopies(start: number, end: number, mode: QtyMode, revision: number): Promise<BarcodeQueueItem[]> {
    validRevision(revision);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) return Promise.reject(new Error('Invalid copy range'));
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(['meta', 'rows', 'blocks'], 'readonly');
      const output: BarcodeQueueItem[] = [];
      let failure: Error | undefined;
      const fail = (error: Error) => { failure = error; tx.abort(); };
      const meta = tx.objectStore('meta').get('queue');
      meta.onsuccess = () => {
        if (meta.result.revision !== revision) { fail(new BarcodeQueueConflictError()); return; }
        const total = mode === QTY_MODE.MULTIPLY ? meta.result.selectedCopies : meta.result.selectedCount;
        if (end > total) { fail(new Error('Copy range exceeds selection')); return; }
        if (start === end) return;
        let passed = 0;
        const blocks = tx.objectStore('blocks').openCursor();
        blocks.onsuccess = () => {
          const cursor = blocks.result;
          if (!cursor) return;
          const block: QueueBlock = cursor.value;
          const count = mode === QTY_MODE.MULTIPLY ? block.selectedCopies : block.selectedCount;
          if (passed + count <= start) { passed += count; cursor.continue(); return; }
          const firstId = block.block * BLOCK_SIZE + 1;
          const rows = tx.objectStore('rows').index('selectedId').openCursor(IDBKeyRange.bound([1, firstId], [1, Number.MAX_SAFE_INTEGER]));
          rows.onsuccess = () => {
            const rowCursor = rows.result;
            if (!rowCursor || passed >= end) return;
            const item = wireRow(rowCursor.value);
            const copies = printCopyCount(item.quantity, mode);
            const from = Math.max(start, passed);
            const to = Math.min(end, passed + copies);
            for (let i = from; i < to; i++) output.push(item);
            passed += copies;
            if (passed < end) rowCursor.continue();
          };
        };
      };
      tx.oncomplete = () => resolve(output);
      tx.onabort = () => reject(failure ?? transactionFailure(tx));
    });
  }

  writeRows(rows: Iterable<BarcodeQueueRow>, mode: 'append' | 'replace', expectedRevision: number): Promise<number> {
    validRevision(expectedRevision);
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(['meta', 'rows', 'blocks'], 'readwrite');
      const rowStore = tx.objectStore('rows');
      const blockStore = tx.objectStore('blocks');
      const metaStore = tx.objectStore('meta');
      let failure: Error | undefined;
      let revision = 0;
      const abort = (error: unknown) => { failure = error instanceof Error ? error : new Error('Queue write failed'); tx.abort(); };
      const request = metaStore.get('queue');
      request.onsuccess = () => {
        try {
          const meta: QueueMeta = request.result;
          if (meta.revision !== expectedRevision) throw new BarcodeQueueConflictError();
          revision = safeAdd(meta.revision, 1);
          meta.revision = revision;
          if (mode === 'replace') {
            rowStore.clear();
            blockStore.clear();
            meta.rowCount = 0; meta.selectedCount = 0; meta.selectedCopies = 0;
          }
          const iterator = rows[Symbol.iterator]();
          let current: QueueBlock | undefined;
          let pending = 0;
          let exhausted = false;
          const finish = () => {
            if (!exhausted || pending) return;
            if (current) blockStore.put(current);
            metaStore.put(meta);
          };
          const pump = () => {
            try {
              while (pending < BLOCK_SIZE && !exhausted) {
                const next = iterator.next();
                if (next.done) { exhausted = true; break; }
                const row = next.value;
                validRow(row);
                const id = meta.nextId;
                meta.nextId = safeAdd(id, 1);
                const number = blockId(id);
                if (!current || current.block !== number) {
                  if (current) blockStore.put(current);
                  current = initialBlock(number);
                }
                applyStats(meta, row, 1);
                applyStats(current, row, 1);
                const put = rowStore.put({ ...row, id, selectedKey: row.selected ? 1 : 0 } satisfies StoredRow);
                pending++;
                put.onsuccess = () => { pending--; pump(); };
              }
              finish();
            } catch (error) { abort(error); }
          };
          if (mode === 'append' && meta.nextId > 1 && (meta.nextId - 1) % BLOCK_SIZE !== 0) {
            const blockRequest = blockStore.get(blockId(meta.nextId));
            blockRequest.onsuccess = () => { current = blockRequest.result; pump(); };
          } else {
            pump();
          }
        } catch (error) { abort(error); }
      };
      tx.oncomplete = () => { this.announce(revision); resolve(revision); };
      tx.onabort = () => reject(failure ?? transactionFailure(tx));
    });
  }
  updateItemField<K extends keyof BarcodeQueueRow>(id: number, field: K, value: BarcodeQueueRow[K], expectedRevision: number): Promise<number> {
    return this.mutateItem(id, expectedRevision, (old) => ({ ...old, [field]: value }));
  }

  deleteItem(id: number, expectedRevision: number): Promise<number> {
    return this.mutateItem(id, expectedRevision, () => undefined);
  }

  clearItems(expectedRevision: number): Promise<number> {
    return this.writeRows([], 'replace', expectedRevision);
  }

  private mutateItem(id: number, expectedRevision: number, change: (row: BarcodeQueueRow) => BarcodeQueueRow | undefined): Promise<number> {
    validRevision(expectedRevision);
    if (!Number.isSafeInteger(id) || id < 1) return Promise.reject(new Error('Invalid queue item'));
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(['meta', 'rows', 'blocks'], 'readwrite');
      const rows = tx.objectStore('rows');
      const blocks = tx.objectStore('blocks');
      const metaStore = tx.objectStore('meta');
      let failure: Error | undefined;
      let revision = 0;
      const fail = (error: unknown) => { failure = error instanceof Error ? error : new Error('Queue update failed'); tx.abort(); };
      const metaRequest = metaStore.get('queue');
      metaRequest.onsuccess = () => {
        const meta: QueueMeta = metaRequest.result;
        if (meta.revision !== expectedRevision) { fail(new BarcodeQueueConflictError()); return; }
        const rowRequest = rows.get(id);
        rowRequest.onsuccess = () => {
          try {
            const stored: StoredRow | undefined = rowRequest.result;
            if (!stored) throw new BarcodeQueueConflictError();
            const old: BarcodeQueueRow = { selected: stored.selected, itemNo: stored.itemNo, itemName: stored.itemName, barcode: stored.barcode, quantity: stored.quantity, unit: stored.unit };
            const next = change(old);
            if (next) validRow(next);
            const blockRequest = blocks.get(blockId(id));
            blockRequest.onsuccess = () => {
              try {
                const block: QueueBlock | undefined = blockRequest.result;
                if (!block) throw new Error('Queue block is missing');
                applyStats(meta, old, -1); applyStats(block, old, -1);
                if (next) {
                  applyStats(meta, next, 1); applyStats(block, next, 1);
                  rows.put({ ...next, id, selectedKey: next.selected ? 1 : 0 } satisfies StoredRow);
                } else rows.delete(id);
                if (block.rowCount) blocks.put(block); else blocks.delete(block.block);
                meta.revision = revision = safeAdd(meta.revision, 1);
                metaStore.put(meta);
              } catch (error) { fail(error); }
            };
          } catch (error) { fail(error); }
        };
      };
      tx.oncomplete = () => { this.announce(revision); resolve(revision); };
      tx.onabort = () => reject(failure ?? transactionFailure(tx));
    });
  }

  toggleSelectAll(selected: boolean, expectedRevision: number): Promise<number> {
    validRevision(expectedRevision);
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(['meta', 'rows', 'blocks'], 'readwrite');
      const rows = tx.objectStore('rows');
      const blocks = tx.objectStore('blocks');
      const metaStore = tx.objectStore('meta');
      let failure: Error | undefined;
      let revision = 0;
      const fail = (error: unknown) => { failure = error instanceof Error ? error : new Error('Queue selection failed'); tx.abort(); };
      const metaRequest = metaStore.get('queue');
      metaRequest.onsuccess = () => {
        try {
          const meta: QueueMeta = metaRequest.result;
          if (meta.revision !== expectedRevision) throw new BarcodeQueueConflictError();
          meta.selectedCount = 0; meta.selectedCopies = 0;
          let block: QueueBlock | undefined;
          const cursorRequest = rows.openCursor();
          cursorRequest.onsuccess = () => {
            try {
              const cursor = cursorRequest.result;
              if (!cursor) {
                if (block) blocks.put(block);
                meta.revision = revision = safeAdd(meta.revision, 1);
                metaStore.put(meta);
                return;
              }
              const row: StoredRow = cursor.value;
              const number = blockId(row.id);
              if (!block || block.block !== number) {
                if (block) blocks.put(block);
                block = initialBlock(number);
              }
              row.selected = selected;
              row.selectedKey = selected ? 1 : 0;
              applyStats(block, row, 1);
              if (selected) {
                meta.selectedCount = safeAdd(meta.selectedCount, 1);
                meta.selectedCopies = safeAdd(meta.selectedCopies, printCopyCount(row.quantity, QTY_MODE.MULTIPLY));
              }
              cursor.update(row);
              cursor.continue();
            } catch (error) { fail(error); }
          };
        } catch (error) { fail(error); }
      };
      tx.oncomplete = () => { this.announce(revision); resolve(revision); };
      tx.onabort = () => reject(failure ?? transactionFailure(tx));
    });
  }

  stageIncoming(operationId: string, ordinal: number, rows: BarcodeQueueRow[]): Promise<void> {
    if (!operationId || !Number.isSafeInteger(ordinal) || ordinal < 0 || !Array.isArray(rows) || rows.length < 1 || rows.length > BLOCK_SIZE) return Promise.reject(new Error('Invalid incoming queue chunk'));
    try { for (const row of rows) validRow(row); } catch (error) { return Promise.reject(error); }
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    try {
      const tx = this.db.transaction('incoming', 'readwrite');
      const store = tx.objectStore('incoming');
      let failure: Error | undefined;
      const request = store.get([operationId, -1]);
      request.onsuccess = () => {
        try {
          const header = request.result ?? { operationId, ordinal: -1, nextChunk: 0, rowCount: 0, updatedAt: 0 };
          if (header.nextChunk !== ordinal) throw new Error('Incoming queue chunk is out of order');
          header.nextChunk = safeAdd(header.nextChunk, 1);
          header.rowCount = safeAdd(header.rowCount, rows.length);
          header.updatedAt = Date.now();
          store.put({ operationId, ordinal, rows });
          store.put(header);
        } catch (error) { failure = error instanceof Error ? error : new Error('Unable to stage queue'); tx.abort(); }
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(failure ?? transactionFailure(tx));
    } catch (error) { reject(error); }
    return promise;
  }

  discardIncoming(operationId: string): Promise<void> {
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    try {
      if (!operationId) throw new Error('Invalid incoming operation');
      const tx = this.db.transaction('incoming', 'readwrite');
      tx.objectStore('incoming').delete(IDBKeyRange.bound([operationId, -1], [operationId, Number.MAX_SAFE_INTEGER]));
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(transactionFailure(tx));
    } catch (error) { reject(error); }
    return promise;
  }

  pruneIncoming(now = Date.now()): Promise<void> {
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    try {
      const tx = this.db.transaction('incoming', 'readwrite');
      const store = tx.objectStore('incoming');
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const value = cursor.value;
        if (value.ordinal === -1 && typeof value.updatedAt === 'number' && value.updatedAt < now - 24 * 60 * 60 * 1000) {
          store.delete(IDBKeyRange.bound([value.operationId, -1], [value.operationId, Number.MAX_SAFE_INTEGER]));
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(transactionFailure(tx));
    } catch (error) { reject(error); }
    return promise;
  }

  restoreIncoming(operationId: string, expectedRevision: number): Promise<number> {
    validRevision(expectedRevision);
    const { promise, resolve, reject } = Promise.withResolvers<number>();
    try {
      if (!operationId) throw new Error('Invalid incoming operation');
      const tx = this.db.transaction(['meta', 'rows', 'blocks', 'incoming'], 'readwrite');
      const metaStore = tx.objectStore('meta');
      const rows = tx.objectStore('rows');
      const blocks = tx.objectStore('blocks');
      const incoming = tx.objectStore('incoming');
      let failure: Error | undefined;
      let revision = 0;
      const fail = (error: unknown) => { failure = error instanceof Error ? error : new Error('Queue restore failed'); tx.abort(); };
      const metaRequest = metaStore.get('queue');
      metaRequest.onsuccess = () => {
        try {
          const meta: QueueMeta = metaRequest.result;
          if (meta.revision !== expectedRevision) throw new BarcodeQueueConflictError();
          const headerRequest = incoming.get([operationId, -1]);
          headerRequest.onsuccess = () => {
            try {
              const header = headerRequest.result;
              if (!header || !Number.isSafeInteger(header.rowCount) || header.rowCount < 1 || !Number.isSafeInteger(header.nextChunk)) throw new Error('Incoming queue is incomplete');
              rows.clear(); blocks.clear();
              meta.rowCount = 0; meta.selectedCount = 0; meta.selectedCopies = 0;
              let block: QueueBlock | undefined;
              let ordinal = 0;
              const cursorRequest = incoming.openCursor(IDBKeyRange.bound([operationId, 0], [operationId, Number.MAX_SAFE_INTEGER]));
              cursorRequest.onsuccess = () => {
                try {
                  const cursor = cursorRequest.result;
                  if (!cursor) {
                    if (ordinal !== header.nextChunk || meta.rowCount !== header.rowCount) throw new Error('Incoming queue is incomplete');
                    if (block) blocks.put(block);
                    incoming.delete(IDBKeyRange.bound([operationId, -1], [operationId, Number.MAX_SAFE_INTEGER]));
                    meta.revision = revision = safeAdd(meta.revision, 1);
                    metaStore.put(meta);
                    return;
                  }
                  const chunk = cursor.value;
                  if (chunk.ordinal !== ordinal || !Array.isArray(chunk.rows) || chunk.rows.length < 1 || chunk.rows.length > BLOCK_SIZE) throw new Error('Incoming queue chunk is invalid');
                  ordinal++;
                  let pending = chunk.rows.length;
                  for (const row of chunk.rows) {
                    validRow(row);
                    const id = meta.nextId;
                    meta.nextId = safeAdd(id, 1);
                    const number = blockId(id);
                    if (!block || block.block !== number) {
                      if (block) blocks.put(block);
                      block = initialBlock(number);
                    }
                    applyStats(meta, row, 1); applyStats(block, row, 1);
                    const put = rows.put({ ...row, id, selectedKey: row.selected ? 1 : 0 } satisfies StoredRow);
                    put.onsuccess = () => { if (--pending === 0) cursor.continue(); };
                  }
                } catch (error) { fail(error); }
              };
            } catch (error) { fail(error); }
          };
        } catch (error) { fail(error); }
      };
      tx.oncomplete = () => { this.announce(revision); resolve(revision); };
      tx.onabort = () => reject(failure ?? transactionFailure(tx));
    } catch (error) { reject(error); }
    return promise;
  }

}

export function openBarcodeQueue(owner: string): Promise<BarcodeQueueConnection> {
  if (!owner) return Promise.reject(new Error('Queue owner is required'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(`warehouse-barcode-queue-v1:${encodeURIComponent(owner)}`, 1);
    let rejected = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      const rows = db.createObjectStore('rows', { keyPath: 'id' });
      rows.createIndex('selectedId', ['selectedKey', 'id']);
      db.createObjectStore('blocks', { keyPath: 'block' });
      const meta = db.createObjectStore('meta', { keyPath: 'key' });
      meta.put(initialMeta());
      db.createObjectStore('incoming', { keyPath: ['operationId', 'ordinal'] });
    };
    request.onerror = () => { rejected = true; reject(request.error ?? new Error('Unable to open queue storage')); };
    request.onblocked = () => { rejected = true; reject(new Error('Queue storage is blocked by another tab')); };
    request.onsuccess = () => {
      if (rejected) { request.result.close(); return; }
      resolve(new BarcodeQueueConnection(request.result, owner));
    };
  });
}
