import { createEffect, createSignal, onCleanup } from 'solid-js';
import type { AuthContextValue } from '~/auth';
import type { QtyMode } from '~/domain';
import { BarcodeQueueConflictError, openBarcodeQueue, type BarcodeQueueConnection, type BarcodeQueueSummary } from '~/lib/barcode-queue-db';
import type { BarcodeQueueRow } from '~/lib/barcode-queue-row';

/** Account-scoped persistence. Every mutation uses the last observed IDB revision. */
export function createBarcodeQueue(auth: AuthContextValue) {
  const [queueOwner, setQueueOwner] = createSignal<string>();
  const [queueSummary, setQueueSummary] = createSignal<BarcodeQueueSummary>();
  const [queueReady, setQueueReady] = createSignal(false);
  const [queueBusy, setQueueBusy] = createSignal(false);
  const [queueError, setQueueError] = createSignal<string>();
  let connection: BarcodeQueueConnection | undefined;
  let currentOwner: string | undefined;
  let currentSummary: BarcodeQueueSummary | undefined;
  let generation = 0;
  let activeWrite = false;
  let currentWrite: Promise<unknown> | undefined;
  let unsubscribe: (() => void) | undefined;

  const refreshQueue = async () => {
    const current = connection;
    const version = generation;
    if (!current) throw new Error('Queue storage is unavailable');
    try {
      const summary = await current.readSummary();
      if (version !== generation || current !== connection) throw new DOMException('Aborted', 'AbortError');
      if (!currentSummary || summary.revision >= currentSummary.revision) {
        currentSummary = summary;
        setQueueSummary(summary);
      }
      return summary;
    } catch (error) {
      if (version === generation && !(error instanceof DOMException && error.name === 'AbortError')) {
        setQueueError(error instanceof Error ? error.message : 'Queue storage is unavailable');
        setQueueReady(false);
      }
      throw error;
    }
  };

  createEffect(
    () => {
      if (auth.loading() || !auth.user() || !auth.authConfig()) return undefined;
      if (auth.authConfig()?.auth_enabled === false) return 'auth-bypass';
      return auth.user()?.email.trim().toLowerCase() || undefined;
    },
    (owner) => {
      const version = ++generation;
      unsubscribe?.(); unsubscribe = undefined;
      connection?.close(); connection = undefined;
      currentOwner = owner; currentSummary = undefined; activeWrite = false; currentWrite = undefined;
      setQueueOwner(owner); setQueueSummary(undefined); setQueueReady(false); setQueueBusy(false); setQueueError(undefined);
      if (!owner || typeof indexedDB === 'undefined') {
        if (owner) setQueueError('IndexedDB is unavailable');
        return;
      }
      void (async () => {
        try {
          const opened = await openBarcodeQueue(owner);
          if (version !== generation) { opened.close(); return; }
          connection = opened;
          unsubscribe = opened.subscribe(() => { void refreshQueue().catch(() => {}); });
          await opened.pruneIncoming();
          await refreshQueue();
          if (version === generation) setQueueReady(true);
        } catch (error) {
          if (version === generation) {
            setQueueError(error instanceof Error ? error.message : 'Queue storage is unavailable');
            setQueueReady(false);
          }
        }
      })();
      const focus = () => { if (connection) void refreshQueue().catch(() => {}); };
      window.addEventListener('focus', focus);
      return () => { window.removeEventListener('focus', focus); };
    },
  );
  onCleanup(() => { generation++; unsubscribe?.(); connection?.close(); connection = undefined; });

  const read = async <T>(fn: (queue: BarcodeQueueConnection) => Promise<T>): Promise<T> => {
    const current = connection;
    const version = generation;
    if (!current || !currentSummary) throw new Error('Queue storage is unavailable');
    try {
      const result = await fn(current);
      if (version !== generation || current !== connection) throw new DOMException('Aborted', 'AbortError');
      return result;
    } catch (error) {
      if (error instanceof BarcodeQueueConflictError && version === generation) void refreshQueue().catch(() => {});
      else if (version === generation && !(error instanceof DOMException && error.name === 'AbortError')) {
        setQueueError(error instanceof Error ? error.message : 'Queue storage is unavailable');
        setQueueReady(false);
      }
      throw error;
    }
  };
  const mutate = (fn: (queue: BarcodeQueueConnection, revision: number, owner: string) => Promise<number>, expectedRevision?: number): Promise<number> => {
    const wasActive = activeWrite;
    const write = runWrite(fn, expectedRevision);
    // Track only a write that took the lock; a rejected busy attempt must not hide the running one.
    if (!wasActive && activeWrite) {
      currentWrite = write;
      void write.catch(() => {}).finally(() => { if (currentWrite === write) currentWrite = undefined; });
    }
    return write;
  };
  /** Waits for in-flight writes, then starts this one; `mutate` runs its synchronous checks before yielding, so a woken waiter claims the lock before the next one wakes. */
  const mutateWhenIdle = async (fn: (queue: BarcodeQueueConnection, revision: number, owner: string) => Promise<number>): Promise<number> => {
    while (currentWrite) await currentWrite.catch(() => {});
    return mutate(fn);
  };
  const runWrite = async (fn: (queue: BarcodeQueueConnection, revision: number, owner: string) => Promise<number>, expectedRevision?: number): Promise<number> => {
    const current = connection;
    const version = generation;
    const owner = currentOwner;
    const summary = currentSummary;
    if (!current || !owner || !summary || activeWrite) throw new Error('Queue storage is unavailable or busy');
    activeWrite = true;
    setQueueBusy(true);
    try {
      const revision = await fn(current, expectedRevision ?? summary.revision, owner);
      if (version !== generation || current !== connection) throw new DOMException('Aborted', 'AbortError');
      await refreshQueue();
      return revision;
    } catch (error) {
      if (version === generation) {
        if (error instanceof BarcodeQueueConflictError) await refreshQueue().catch(() => {});
        else if (error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'UnknownError')) {
          setQueueError(error.message || 'Queue storage is full'); setQueueReady(false);
        }
      }
      throw error;
    } finally {
      if (version === generation) { activeWrite = false; setQueueBusy(false); }
    }
  };
  const defaultRow = (partial: Partial<BarcodeQueueRow>, number: number): BarcodeQueueRow => ({
    selected: partial.selected ?? true,
    itemNo: partial.itemNo || `BRG-${String(number).padStart(3, '0')}`,
    itemName: partial.itemName || `New Item ${number}`,
    barcode: partial.barcode || `899${String(Date.now()).slice(-9)}`,
    quantity: partial.quantity ?? 1,
    unit: partial.unit || 'Pcs',
  });
  const addItem = (partial: Partial<BarcodeQueueRow> = {}) => mutate((queue, revision) => queue.writeRows([defaultRow(partial, (currentSummary?.rowCount ?? 0) + 1)], 'append', revision));
  /** Scanner intake: queues behind other writes instead of failing as busy. */
  const addItemWhenIdle = (partial: Partial<BarcodeQueueRow>) => mutateWhenIdle((queue, revision) => queue.writeRows([defaultRow(partial, (currentSummary?.rowCount ?? 0) + 1)], 'append', revision));
  const appendItems = (partials: Partial<BarcodeQueueRow>[]) => mutate((queue, revision) => queue.writeRows(partials.map((item, index) => defaultRow(item, (currentSummary?.rowCount ?? 0) + index + 1)), 'append', revision));
  const replaceItems = (partials: Partial<BarcodeQueueRow>[]) => mutate((queue, revision) => queue.writeRows(partials.map((item, index) => defaultRow(item, index + 1)), 'replace', revision));
  const updateItemField = <K extends keyof BarcodeQueueRow>(id: number, field: K, value: BarcodeQueueRow[K]) => mutate((queue, revision) => queue.updateItemField(id, field, value, revision));
  const deleteItem = (id: number) => mutate((queue, revision) => queue.deleteItem(id, revision));
  const clearItems = () => mutate((queue, revision) => queue.clearItems(revision));
  const toggleSelectAll = (selected: boolean) => mutate((queue, revision) => queue.toggleSelectAll(selected, revision));
  const readPage = (page: number, revision: number) => read((queue) => queue.readPage(page, revision));
  const readSelectedCopies = (start: number, end: number, mode: QtyMode, revision: number) => read((queue) => queue.readSelectedCopies(start, end, mode, revision));
  const readRowBatch = (afterId: number, revision: number) => read((queue) => queue.readRowBatch(afterId, revision));
  const commitQueueImport = (expectedRevision: number, commit: (owner: string, revision: number) => Promise<number>) => mutate((_queue, revision, owner) => commit(owner, revision), expectedRevision);
  const restoreIncoming = (operationId: string, expectedRevision: number) => mutate((queue, revision) => queue.restoreIncoming(operationId, revision), expectedRevision);
  const bindQueueSync = () => {
    const current = connection;
    const owner = currentOwner;
    const version = generation;
    if (!current || !owner || !currentSummary) throw new Error('Queue storage is unavailable');
    const ensureCurrent = () => {
      if (version !== generation || connection !== current) throw new DOMException('Aborted', 'AbortError');
    };
    return {
      readRowBatch: (afterId: number, revision: number) => { ensureCurrent(); return current.readRowBatch(afterId, revision); },
      refreshQueue: async () => { ensureCurrent(); return refreshQueue(); },
      stageIncoming: (operationId: string, ordinal: number, rows: BarcodeQueueRow[]) => { ensureCurrent(); return current.stageIncoming(operationId, ordinal, rows); },
      discardIncoming: async (operationId: string) => {
        if (version === generation && connection === current) return current.discardIncoming(operationId);
        const old = await openBarcodeQueue(owner);
        try { await old.discardIncoming(operationId); } finally { old.close(); }
      },
      restoreIncoming: (operationId: string, revision: number) => { ensureCurrent(); return restoreIncoming(operationId, revision); },
    };
  };

  return { queueOwner, queueSummary, queueReady, queueBusy, queueError, refreshQueue, readPage, readSelectedCopies, readRowBatch, addItem, addItemWhenIdle, appendItems, replaceItems, updateItemField, deleteItem, clearItems, toggleSelectAll, commitQueueImport, bindQueueSync };
}
