import {
  affects,
  createEffect,
  createMemo,
  createSignal,
  Errored,
  flush,
  For,
  Loading,
  refresh,
  Show,
  type Component,
} from 'solid-js';
import { PermissionGuard, useAuth } from '~/auth';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import {
  completeStockSession,
  correctStockLine,
  getStockExportRows,
  getStockSession,
  listStockEvents,
  listStockSessions,
  reopenStockSession,
  replaceStockPendingIssues,
  replaceStockTrackingEntries,
  scanStockSession,
  setStockBlindMode,
  setStockTracking,
  takeOverStockSession,
} from '~/lib/stock-functions';
import {
  formatStockQuantity,
  parseStockQuantity,
} from '~/lib/stock-quantity';
import { ApiError, unwrapWarehouseResult } from '~/lib/warehouse-result';
import {
  generateExportXlsxInWorker,
  parseWarehouseXlsxInWorker,
} from '~/lib/warehouse-xlsx-client';
import type {
  StockCountImportResponse,
  StockCountLine,
  StockCountScanEvent,
  StockCountSessionDetail,
  StockCountSessionHeader,
  TrackingType,
} from '~/types';

const tokenKey = (id: number) => `opname_lock_token_${id}`;

function readToken(id: number): string {
  if (typeof sessionStorage === 'undefined') return '';
  return sessionStorage.getItem(tokenKey(id)) ?? '';
}

function saveToken(id: number, token: string): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.setItem(tokenKey(id), token);
}

export const LocalOpname: Component = () => {
  const auth = useAuth();
  const { t } = useI18n();

  const [page, setPage] = createSignal(1);
  const sessionsData = createMemo(async () =>
    unwrapWarehouseResult(await listStockSessions(page())),
  );

  const [active, setActive] = createSignal<
    StockCountSessionDetail | StockCountSessionHeader | undefined
  >(undefined);
  const [warehouse, setWarehouse] = createSignal('');
  const [snapshotAt, setSnapshotAt] = createSignal(
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16),
  );
  const [file, setFile] = createSignal<File | undefined>(undefined);
  const [isImporting, setIsImporting] = createSignal(false);
  const [isExporting, setIsExporting] = createSignal(false);
  const [scan, setScan] = createSignal('');
  const [message, setMessage] = createSignal('');
  const [filter, setFilter] = createSignal('');
  const [events, setEvents] = createSignal<StockCountScanEvent[]>([]);
  const [scanQueue, setScanQueue] = createSignal<string[]>([]);
  const [scanStopped, setScanStopped] = createSignal(false);
  let processingScans = false;

  const refetchSessions = () => {
    affects(sessionsData);
    refresh(sessionsData);
  };

  const activeLines = (): StockCountLine[] => {
    const s = active();
    if (!s || !('lines' in s)) return [];
    return s.lines;
  };

  const load = async (id: number) => {
    if (scanQueue().length && active()?.id !== id) {
      throw new Error(t('localCount.resolveQueue'));
    }
    const detail = unwrapWarehouseResult(
      await getStockSession(id, readToken(id)),
    );
    setActive(detail);
    setEvents([]);
  };

  const run = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t('localCount.requestFailed'),
      );
    }
  };

  const handleConflict = async (sessionId: number, resStatus: number) => {
    if (resStatus === 409) {
      await load(sessionId);
    }
  };

  const updateActiveLine = (sessionId: number, updated: StockCountLine) => {
    setActive((current) => {
      if (!current || current.id !== sessionId || !('lines' in current)) {
        return current;
      }
      return {
        ...current,
        lines: current.lines.map((item) =>
          item.id === updated.id ? updated : item,
        ),
      };
    });
  };

  const takeover = () =>
    run(async () => {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const res = await takeOverStockSession(session.id);
      if (!res.ok) {
        await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      saveToken(res.data.session.id, res.data.lock_token);
      setActive(res.data.session);
    });

  const reopen = () =>
    run(async () => {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const res = await reopenStockSession(session.id);
      if (!res.ok) {
        await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      saveToken(res.data.session.id, res.data.lock_token);
      setActive(res.data.session);
      refetchSessions();
    });

  const toggleBlind = () =>
    run(async () => {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const res = await setStockBlindMode(
        session.id,
        readToken(session.id),
        !session.blind_mode,
      );
      if (!res.ok) {
        await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      setActive(res.data);
    });

  const loadEvents = () =>
    run(async () => {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const data = unwrapWarehouseResult(
        await listStockEvents(session.id, 100),
      );
      setEvents(data.items);
    });

  const downloadExport = () =>
    run(async () => {
      const session = active();
      if (!session || isExporting()) return;
      setIsExporting(true);
      try {
        const exportData = unwrapWarehouseResult(
          await getStockExportRows(session.id),
        );
        const blob = await generateExportXlsxInWorker(exportData.rows);
        const url = URL.createObjectURL(blob);
        try {
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = exportData.filename;
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
        } finally {
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      } finally {
        setIsExporting(false);
      }
    });

  const LineEditor: Component<{ line: StockCountLine }> = (props) => {
    const [expanded, setExpanded] = createSignal(false);
    const [count, setCount] = createSignal('');
    const [entries, setEntries] = createSignal('');
    const [issues, setIssues] = createSignal('');

    createEffect(
      () => [expanded(), props.line] as const,
      ([isOpen, line]) => {
        if (!isOpen) return;
        setCount(line.counted_qty ?? '');
        setEntries(
          (line.tracking_entries ?? [])
            .map((e) => `${e.identifier},${e.quantity}`)
            .join('\n'),
        );
        setIssues(
          (line.pending_issues ?? [])
            .map((e) => `${e.reference},${e.quantity}`)
            .join('\n'),
        );
      },
    );

    const pairs = (text: string) =>
      text
        .split('\n')
        .filter((row) => row.trim())
        .map((row) => {
          const comma = row.lastIndexOf(',');
          if (comma < 0) throw new Error(t('localCount.pairFormat'));
          return [row.slice(0, comma).trim(), row.slice(comma + 1).trim()];
        });

    const pendingMicros = () =>
      (props.line.pending_issues ?? []).reduce((sum, issue) => {
        try {
          return sum + parseStockQuantity(issue.quantity);
        } catch {
          return sum;
        }
      }, 0n);

    const exportTotalText = () => {
      if (props.line.counted_qty === null) return '—';
      try {
        return formatStockQuantity(
          parseStockQuantity(props.line.counted_qty) + pendingMicros(),
        );
      } catch {
        return '—';
      }
    };

    const saveCount = () =>
      run(async () => {
        const session = active();
        if (!session) throw new Error(t('localCount.selectSession'));
        const res = await correctStockLine(
          session.id,
          props.line.id,
          readToken(session.id),
          count(),
        );
        if (!res.ok) {
          await handleConflict(session.id, res.status);
          throw new ApiError(res.status, res.message);
        }
        updateActiveLine(session.id, res.data);
        setMessage(`${props.line.item_code}: ${t('localCount.saved')}`);
      });

    const saveTrackingType = (trackingType: string) =>
      run(async () => {
        const session = active();
        if (!session) throw new Error(t('localCount.selectSession'));
        const res = await setStockTracking(
          session.id,
          props.line.id,
          readToken(session.id),
          trackingType as Exclude<TrackingType, 'unknown'>,
        );
        if (!res.ok) {
          await handleConflict(session.id, res.status);
          throw new ApiError(res.status, res.message);
        }
        updateActiveLine(session.id, res.data);
        setMessage(`${props.line.item_code}: ${t('localCount.saved')}`);
      });

    const saveTrackingEntries = () =>
      run(async () => {
        const session = active();
        if (!session) throw new Error(t('localCount.selectSession'));
        const mapped = pairs(entries()).map(([identifier, quantity]) => ({
          identifier,
          quantity,
        }));
        const res = await replaceStockTrackingEntries(
          session.id,
          props.line.id,
          readToken(session.id),
          mapped,
        );
        if (!res.ok) {
          await handleConflict(session.id, res.status);
          throw new ApiError(res.status, res.message);
        }
        updateActiveLine(session.id, res.data);
        setMessage(`${props.line.item_code}: ${t('localCount.saved')}`);
      });

    const savePendingIssues = () =>
      run(async () => {
        const session = active();
        if (!session) throw new Error(t('localCount.selectSession'));
        const mapped = pairs(issues()).map(([reference, quantity]) => ({
          reference,
          quantity,
        }));
        const res = await replaceStockPendingIssues(
          session.id,
          props.line.id,
          readToken(session.id),
          mapped,
        );
        if (!res.ok) {
          await handleConflict(session.id, res.status);
          throw new ApiError(res.status, res.message);
        }
        updateActiveLine(session.id, res.data);
        setMessage(`${props.line.item_code}: ${t('localCount.saved')}`);
      });

    return (
      <details
        class="border-t py-3"
        onToggle={(e) => setExpanded(e.currentTarget.open)}
      >
        <summary class="cursor-pointer text-sm">
          <span class="font-mono font-semibold">{props.line.item_code}</span> ·{' '}
          {props.line.item_name} · {props.line.counted_qty ?? '—'}{' '}
          {props.line.unit} · {props.line.tracking_type}
        </summary>
        <Show when={expanded()}>
          <p class="mt-2 text-sm">
            {t('localCount.physical')}: {props.line.counted_qty ?? '—'} ·{' '}
            {t('localCount.pending')}: {formatStockQuantity(pendingMicros())} ·{' '}
            {t('localCount.exportTotal')}: {exportTotalText()} {props.line.unit}
          </p>
          <div class="mt-3 grid gap-3 md:grid-cols-2">
            <div class="space-y-2">
              <p>
                {t('localCount.expected')}: {props.line.expected_qty ?? '—'} ·{' '}
                {t('localCount.variance')}: {props.line.variance ?? '—'}
              </p>
              <Show
                when={
                  active()?.status === 'active' &&
                  active()?.is_lock_owner &&
                  auth.hasPermission('opname:write')
                }
              >
                <label class="block">
                  {t('localCount.physicalCount')}{' '}
                  <input
                    class="border rounded px-2 h-9 w-32 bg-background"
                    inputmode="decimal"
                    value={count()}
                    onInput={(e) => setCount(e.currentTarget.value)}
                  />
                </label>
                <Button size="sm" onClick={() => void saveCount()}>
                  {t('localCount.saveCount')}
                </Button>
                <label class="block">
                  {t('localCount.tracking')}{' '}
                  <select
                    class="border rounded px-2 h-9 bg-background"
                    value={props.line.tracking_type}
                    onChange={(e) =>
                      void saveTrackingType(e.currentTarget.value)
                    }
                  >
                    <option value="unknown" disabled>
                      {t('localCount.unknown')}
                    </option>
                    <option value="none">{t('localCount.none')}</option>
                    <option value="lot">LOT</option>
                    <option value="serial">Serial</option>
                  </select>
                </label>
              </Show>
            </div>
            <Show
              when={
                props.line.tracking_type === 'lot' ||
                props.line.tracking_type === 'serial'
              }
            >
              <div class="space-y-2">
                <label class="block">
                  {t('localCount.identifiers')}
                  <textarea
                    class="border rounded p-2 w-full min-h-24 font-mono bg-background"
                    value={entries()}
                    onInput={(e) => setEntries(e.currentTarget.value)}
                    disabled={
                      !active()?.is_lock_owner || active()?.status !== 'active'
                    }
                  />
                </label>
                <Show
                  when={
                    active()?.is_lock_owner &&
                    active()?.status === 'active' &&
                    auth.hasPermission('opname:write')
                  }
                >
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void saveTrackingEntries()}
                  >
                    {t('localCount.saveIdentifiers')}
                  </Button>
                </Show>
                <label class="block">
                  {t('localCount.dispatches')}
                  <textarea
                    class="border rounded p-2 w-full min-h-24 font-mono bg-background"
                    value={issues()}
                    onInput={(e) => setIssues(e.currentTarget.value)}
                    disabled={
                      !active()?.is_lock_owner ||
                      active()?.status !== 'active' ||
                      !auth.hasPermission('opname:review')
                    }
                  />
                </label>
                <For each={props.line.pending_issues}>
                  {(issue) => (
                    <p class="text-xs text-muted-foreground">
                      {issue.reference}: {issue.quantity} · {issue.approved_by}{' '}
                      · {issue.approved_at}
                    </p>
                  )}
                </For>
                <Show
                  when={
                    active()?.is_lock_owner &&
                    active()?.status === 'active' &&
                    auth.hasPermission('opname:review')
                  }
                >
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void savePendingIssues()}
                  >
                    {t('localCount.savePending')}
                  </Button>
                </Show>
              </div>
            </Show>
          </div>
        </Show>
      </details>
    );
  };

  const importSnapshot = async () => {
    if (isImporting()) return;
    if (scanQueue().length) {
      setMessage(t('localCount.resolveQueue'));
      return;
    }
    const selectedFile = file();
    const warehouseName = warehouse().trim();
    if (!selectedFile || !warehouseName) {
      setMessage(t('localCount.required'));
      return;
    }
    const parsedSnapshot = new Date(snapshotAt());
    if (Number.isNaN(parsedSnapshot.getTime())) {
      setMessage(t('localCount.requestFailed'));
      return;
    }

    setIsImporting(true);
    try {
      const { rows } = await parseWarehouseXlsxInWorker(selectedFile);
      const metadata = {
        warehouse_name: warehouseName,
        snapshot_at: parsedSnapshot.toISOString(),
        source_filename: selectedFile.name,
      };
      const payload = new Blob([`${JSON.stringify(metadata)}\n`, rows], {
        type: 'application/x-ndjson',
      });

      const response = await fetch('/_warehouse/stock-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-ndjson' },
        body: payload,
      });
      const body = (await response.json()) as
        | StockCountImportResponse
        | { error?: string };
      if (!response.ok || !('session' in body)) {
        setMessage(
          'error' in body && body.error
            ? body.error
            : t('localCount.requestFailed'),
        );
        return;
      }

      saveToken(body.session.id, body.lock_token);
      setActive(body.session);
      setMessage(t('localCount.imported'));
      refetchSessions();
      await load(body.session.id);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t('localCount.requestFailed'),
      );
    } finally {
      setIsImporting(false);
    }
  };

  const processScans = async (sessionID: number) => {
    if (processingScans || scanStopped()) return;
    processingScans = true;
    try {
      while (true) {
        flush();
        if (scanQueue().length === 0 || scanStopped()) {
          break;
        }
        const currentActive = active();
        if (
          !currentActive ||
          currentActive.id !== sessionID ||
          !currentActive.is_lock_owner ||
          currentActive.status !== 'active'
        ) {
          setScanStopped(true);
          setMessage(t('localCount.leaseLost'));
          flush();
          break;
        }
        const code = scanQueue()[0];
        try {
          const res = await scanStockSession(
            sessionID,
            readToken(sessionID),
            code,
          );
          if (!res.ok) {
            await handleConflict(sessionID, res.status);
            throw new ApiError(res.status, res.message);
          }
          const body = res.data;
          updateActiveLine(sessionID, body);
          setScanQueue((queue) => queue.slice(1));
          setMessage(`${body.item_code}: ${body.counted_qty}`);
          flush();
        } catch (error) {
          setScanStopped(true);
          setMessage(
            `${t('localCount.scanStopped')} ${code}: ${
              error instanceof Error
                ? error.message
                : t('localCount.requestFailed')
            }. ${t('localCount.checkFailed')}`,
          );
          flush();
          break;
        }
      }
    } finally {
      processingScans = false;
    }
  };

  const scanItem = () => {
    const session = active();
    const code = scan().trim();
    if (!session || !code || scanStopped()) return;
    setScanQueue((queue) => [...queue, code]);
    setScan('');
    flush();
    void processScans(session.id);
  };

  const discardFailedScan = () => {
    const session = active();
    if (!session) return;
    setScanQueue((queue) => queue.slice(1));
    setScanStopped(false);
    flush();
    void processScans(session.id);
  };

  const complete = () =>
    run(async () => {
      const session = active();
      if (!session || scanQueue().length) {
        setMessage(t('localCount.resolveQueue'));
        return;
      }
      const res = await completeStockSession(
        session.id,
        readToken(session.id),
      );
      if (!res.ok) {
        await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      setActive(res.data);
      refetchSessions();
    });

  return (
    <PermissionGuard
      permission="opname:read"
      fallback={
        <Alert variant="destructive">
          <AlertTitle>{t('labelPrinting.accessDeniedTitle')}</AlertTitle>
          <AlertDescription>{t('localCount.accessDenied')}</AlertDescription>
        </Alert>
      }
    >
      <div class="space-y-6">
        <Show when={auth.hasPermission('opname:write')}>
          <section class="rounded-lg border p-4 space-y-3">
            <h2 class="font-semibold">{t('localCount.importTitle')}</h2>
            <div class="grid gap-3 md:grid-cols-3">
              <input
                class="border rounded px-3 h-9 min-w-0 w-full bg-background"
                list="warehouse-suggestions"
                placeholder={t('localCount.warehouse')}
                value={warehouse()}
                onInput={(e) => setWarehouse(e.currentTarget.value)}
              />
              <input
                class="border rounded px-3 h-9 min-w-0 w-full bg-background"
                type="datetime-local"
                value={snapshotAt()}
                onInput={(e) => setSnapshotAt(e.currentTarget.value)}
              />
              <input
                class="border rounded px-3 h-9 min-w-0 w-full bg-background"
                type="file"
                accept=".xlsx"
                onChange={(e) => setFile(e.currentTarget.files?.[0])}
              />
            </div>
            <Loading fallback={null}>
              <datalist id="warehouse-suggestions">
                <For
                  each={[
                    ...new Set(
                      sessionsData().items.map(
                        (session) => session.warehouse_name,
                      ),
                    ),
                  ]}
                >
                  {(name) => <option value={name} />}
                </For>
              </datalist>
            </Loading>
            <Button
              disabled={isImporting()}
              onClick={() => void importSnapshot()}
            >
              {isImporting() ? t('common.loading') : t('localCount.import')}
            </Button>
          </section>
        </Show>

        <Show when={message()}>
          <Alert>
            <AlertDescription>{message()}</AlertDescription>
          </Alert>
        </Show>

        <section class="rounded-lg border p-4">
          <h2 class="font-semibold mb-3">{t('localCount.sessions')}</h2>
          <Errored
            fallback={(err, reset) => {
              const e = err();
              return (
                <div class="text-sm text-destructive flex items-center justify-between gap-2">
                  <span>
                    {e instanceof Error
                      ? e.message
                      : t('localCount.requestFailed')}
                  </span>
                  <Button variant="outline" size="sm" onClick={reset}>
                    {t('common.retry')}
                  </Button>
                </div>
              );
            }}
          >
            <Loading
              fallback={
                <p class="text-sm text-muted-foreground">
                  {t('common.loading')}
                </p>
              }
            >
              <div class="grid gap-2">
                <For each={sessionsData().items}>
                  {(session) => (
                    <button
                      type="button"
                      class="border rounded p-3 text-left hover:bg-muted/40 transition-colors"
                      onClick={() => void run(() => load(session.id))}
                    >
                      <b>{session.warehouse_name}</b> ·{' '}
                      {session.status === 'active'
                        ? t('localCount.active')
                        : t('localCount.completed')}{' '}
                      · {session.source_filename}
                    </button>
                  )}
                </For>
              </div>
              <div class="flex items-center gap-2 mt-3">
                <Button
                  variant="outline"
                  disabled={page() <= 1}
                  onClick={() => setPage(page() - 1)}
                >
                  {t('common.previous')}
                </Button>
                <span>{page()}</span>
                <Button
                  variant="outline"
                  disabled={!sessionsData().has_more}
                  onClick={() => setPage(page() + 1)}
                >
                  {t('common.next')}
                </Button>
              </div>
            </Loading>
          </Errored>
        </section>

        <Show when={active()}>
          {(session) => (
            <section class="rounded-lg border p-4 space-y-4">
              <div>
                <h2 class="font-semibold">{session().warehouse_name}</h2>
                <p class="text-sm text-muted-foreground">
                  {session().status === 'active'
                    ? t('localCount.active')
                    : t('localCount.completed')}{' '}
                  · {t('localCount.revision')} {session().revision} ·{' '}
                  {t('localCount.lockedBy')} {session().locked_by} (
                  {session().is_lock_owner
                    ? t('localCount.owner')
                    : t('localCount.readOnly')}
                  )
                </p>
              </div>

              <div class="flex flex-wrap gap-2">
                <Show
                  when={
                    session().status === 'active' &&
                    !session().is_lock_owner &&
                    auth.hasPermission('opname:write')
                  }
                >
                  <Button variant="outline" onClick={() => void takeover()}>
                    {t('localCount.takeover')}
                  </Button>
                </Show>
                <Show
                  when={
                    session().status === 'active' &&
                    session().is_lock_owner &&
                    auth.hasPermission('opname:review')
                  }
                >
                  <Button variant="outline" onClick={() => void toggleBlind()}>
                    {session().blind_mode
                      ? t('localCount.showExpected')
                      : t('localCount.hideExpected')}
                  </Button>
                </Show>
                <Show
                  when={
                    session().status === 'completed' &&
                    auth.hasPermission('opname:review')
                  }
                >
                  <Button variant="outline" onClick={() => void reopen()}>
                    {t('localCount.reopen')}
                  </Button>
                </Show>
                <Button variant="outline" onClick={() => void loadEvents()}>
                  {t('localCount.history')}
                </Button>
              </div>

              <Show
                when={
                  session().status === 'active' &&
                  session().is_lock_owner &&
                  auth.hasPermission('opname:write')
                }
              >
                <div class="flex flex-wrap gap-2">
                  <input
                    class="border rounded px-3 h-9 font-mono bg-background"
                    autofocus
                    value={scan()}
                    onInput={(e) => setScan(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') scanItem();
                    }}
                    placeholder={t('localCount.scan')}
                  />
                  <Button onClick={scanItem}>{t('localCount.count')}</Button>
                  <Button variant="outline" onClick={() => void complete()}>
                    {t('localCount.complete')}
                  </Button>
                </div>
              </Show>

              <Show when={scanQueue().length > 0}>
                <p class="text-sm">
                  {t('localCount.queued')}: {scanQueue().join(', ')}
                </p>
              </Show>
              <Show when={scanStopped()}>
                <Button variant="outline" onClick={discardFailedScan}>
                  {t('localCount.discard')}
                </Button>
              </Show>

              <Show
                when={
                  session().status === 'completed' &&
                  auth.hasPermission('opname:export')
                }
              >
                <Button
                  type="button"
                  variant="outline"
                  disabled={isExporting()}
                  onClick={() => void downloadExport()}
                >
                  {isExporting()
                    ? t('common.loading')
                    : t('localCount.download')}
                </Button>
              </Show>

              <p class="text-sm text-muted-foreground">
                {t('localCount.warning')}
              </p>

              <input
                class="border rounded px-3 h-9 w-full bg-background"
                placeholder={t('localCount.filter')}
                value={filter()}
                onInput={(e) => setFilter(e.currentTarget.value)}
              />

              <For
                each={activeLines().filter((line) =>
                  `${line.item_code} ${line.item_name}`
                    .toUpperCase()
                    .includes(filter().trim().toUpperCase()),
                )}
                keyed={(line) => line.id}
              >
                {(line) => <LineEditor line={line()} />}
              </For>

              <Show when={events().length > 0}>
                <h3 class="font-semibold">{t('localCount.recent')}</h3>
                <For each={events()}>
                  {(event) => (
                    <p class="text-sm">
                      {event.scanned_code} · +{event.delta_qty} · {event.actor}{' '}
                      · {event.created_at}
                    </p>
                  )}
                </For>
              </Show>
            </section>
          )}
        </Show>
      </div>
    </PermissionGuard>
  );
};
