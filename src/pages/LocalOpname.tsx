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
import { DataTable } from '~/components/DataTable';
import {
  IconAlertTriangle,
  IconBarcode,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClipboardCheck,
  IconDownload,
  IconEye,
  IconEyeOff,
  IconHistory,
  IconLock,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconUpload,
  IconX,
} from '~/components/icons';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '~/components/ui/card';
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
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

function sumPendingMicros(line: StockCountLine): bigint {
  return (line.pending_issues ?? []).reduce((sum, issue) => {
    try {
      return sum + parseStockQuantity(issue.quantity);
    } catch {
      return sum;
    }
  }, 0n);
}

function formatExportTotal(line: StockCountLine): string {
  if (line.counted_qty === null) return '—';
  try {
    return formatStockQuantity(
      parseStockQuantity(line.counted_qty) + sumPendingMicros(line),
    );
  } catch {
    return '—';
  }
}

export const LocalOpname: Component = () => {
  const { t } = useI18n();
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
      <LocalOpnameWorkspace />
    </PermissionGuard>
  );
};

const LocalOpnameWorkspace: Component = () => {
  const auth = useAuth();
  const { t } = useI18n();

  const [page, setPage] = createSignal(1);
  const sessionsData = createMemo(async () =>
    unwrapWarehouseResult(await listStockSessions(page())),
  );

  const [active, setActive] = createSignal<
    StockCountSessionDetail | StockCountSessionHeader | undefined
  >(undefined);
  const [mobileStep, setMobileStep] = createSignal<'sessions' | 'items'>(
    'sessions',
  );
  const [showImport, setShowImport] = createSignal(false);

  const [sessionSearch, setSessionSearch] = createSignal('');
  const [sessionStatusFilter, setSessionStatusFilter] = createSignal<
    'all' | 'active' | 'completed'
  >('all');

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
  const [scanQty, setScanQty] = createSignal('1');
  const [message, setMessage] = createSignal('');
  const [filter, setFilter] = createSignal('');
  const [expandedLineId, setExpandedLineId] = createSignal<number | null>(null);
  const [events, setEvents] = createSignal<StockCountScanEvent[]>([]);
  const [scanQueue, setScanQueue] = createSignal<
    Array<{ code: string; qty: string }>
  >([]);
  const [scanStopped, setScanStopped] = createSignal(false);
  let processingScans = false;
  let qtyInputRef: HTMLInputElement | undefined;
  let scanInputRef: HTMLInputElement | undefined;

  const refetchSessions = () => {
    affects(sessionsData);
    refresh(sessionsData);
  };

  const activeLines = createMemo((): StockCountLine[] => {
    const s = active();
    if (!s || !('lines' in s)) return [];
    return s.lines;
  });

  const filteredLines = createMemo(() => {
    const q = filter().trim().toUpperCase();
    if (!q) return activeLines();
    return activeLines().filter((line) =>
      `${line.item_code} ${line.item_name}`.toUpperCase().includes(q),
    );
  });

  const lineMetrics = createMemo(() => {
    const lines = activeLines();
    let counted = 0;
    let physicalMicros = 0n;
    for (const line of lines) {
      if (line.counted_qty !== null) {
        counted += 1;
        try {
          physicalMicros += parseStockQuantity(line.counted_qty);
        } catch {
          // ignore malformed quantity
        }
      }
    }
    return {
      total: lines.length,
      counted,
      physicalTotal: formatStockQuantity(physicalMicros),
    };
  });

  const hasSessionFilters = createMemo(
    () =>
      sessionSearch().trim().length > 0 || sessionStatusFilter() !== 'all',
  );

  const resetSessionFilters = () => {
    setSessionSearch('');
    setSessionStatusFilter('all');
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
    setExpandedLineId(null);
    setMobileStep('items');
  };

  async function run(work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t('localCount.requestFailed'),
      );
    }
  }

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

  const takeover = () => {
    void run(async () => {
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
  };

  const reopen = () => {
    void run(async () => {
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
  };

  const toggleBlind = () => {
    void run(async () => {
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
  };

  const loadEvents = () => {
    void run(async () => {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const data = unwrapWarehouseResult(
        await listStockEvents(session.id, 100),
      );
      setEvents(data.items);
    });
  };

  const downloadExport = () => {
    void run(async () => {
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
      setShowImport(false);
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
        const item = scanQueue()[0];
        try {
          const res = await scanStockSession(
            sessionID,
            readToken(sessionID),
            item.code,
            item.qty,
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
            `${t('localCount.scanStopped')} ${item.code}: ${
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
    const rawQty = scanQty().trim() || '1';
    let normalizedQty = '1';
    try {
      const parsed = parseStockQuantity(rawQty);
      if (parsed <= 0n) {
        setMessage(t('localCount.requestFailed'));
        qtyInputRef?.focus();
        qtyInputRef?.select();
        return;
      }
      normalizedQty = formatStockQuantity(parsed);
    } catch {
      setMessage(t('localCount.requestFailed'));
      qtyInputRef?.focus();
      qtyInputRef?.select();
      return;
    }
    setScanQueue((queue) => [...queue, { code, qty: normalizedQty }]);
    setScan('');
    setScanQty('1');
    flush();
    scanInputRef?.focus();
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

  const complete = () => {
    void run(async () => {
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
  };

  const LineEditorPanel: Component<{ line: StockCountLine }> = (props) => {
    const [count, setCount] = createSignal(props.line.counted_qty ?? '');
    const [entries, setEntries] = createSignal(
      (props.line.tracking_entries ?? [])
        .map((e) => `${e.identifier},${e.quantity}`)
        .join('\n'),
    );
    const [issues, setIssues] = createSignal(
      (props.line.pending_issues ?? [])
        .map((e) => `${e.reference},${e.quantity}`)
        .join('\n'),
    );

    createEffect(
      () => props.line,
      (line) => {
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

    const canEditLine = () =>
      active()?.status === 'active' &&
      active()?.is_lock_owner &&
      auth.hasPermission('opname:write');

    const saveCount = () => {
      void run(async () => {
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
    };

    const saveTrackingType = (trackingType: string) => {
      void run(async () => {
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
    };

    const saveTrackingEntries = () => {
      void run(async () => {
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
    };

    const savePendingIssues = () => {
      void run(async () => {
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
    };

    return (
      <div class="rounded-lg border bg-muted/20 p-3 space-y-3">
        <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
          <span class="inline-flex items-center rounded-md border bg-background px-2 py-0.5 font-medium text-foreground">
            {t('localCount.physical')}: {props.line.counted_qty ?? '—'}
          </span>
          <span class="inline-flex items-center rounded-md border bg-background px-2 py-0.5 font-medium text-foreground">
            {t('localCount.pending')}:{' '}
            {formatStockQuantity(sumPendingMicros(props.line))}
          </span>
          <span class="inline-flex items-center rounded-md border bg-background px-2 py-0.5 font-semibold text-foreground">
            {t('localCount.exportTotal')}: {formatExportTotal(props.line)}{' '}
            {props.line.unit}
          </span>
          <span class="inline-flex items-center rounded-md border bg-background px-2 py-0.5">
            {t('localCount.expected')}: {props.line.expected_qty ?? '—'}
          </span>
          <span class="inline-flex items-center rounded-md border bg-background px-2 py-0.5">
            {t('localCount.variance')}: {props.line.variance ?? '—'}
          </span>
        </div>

        <div class="grid gap-4 md:grid-cols-2">
          <Show when={canEditLine()}>
            <div class="space-y-3">
              <div class="space-y-1">
                <label class="block text-xs font-medium text-muted-foreground">
                  {t('localCount.physicalCount')}
                </label>
                <div class="flex items-center gap-2">
                  <input
                    class="h-10 sm:h-9 w-36 rounded-md border border-input bg-background px-3 text-sm font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    inputmode="decimal"
                    value={count()}
                    onInput={(e) => setCount(e.currentTarget.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    class="h-10 sm:h-9 text-xs"
                    onClick={saveCount}
                  >
                    {t('localCount.saveCount')}
                  </Button>
                </div>
              </div>

              <div class="space-y-1">
                <label class="block text-xs font-medium text-muted-foreground">
                  {t('localCount.tracking')}
                </label>
                <select
                  class="h-10 sm:h-9 w-full max-w-48 rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={props.line.tracking_type}
                  onChange={(e) => saveTrackingType(e.currentTarget.value)}
                >
                  <option value="unknown" disabled>
                    {t('localCount.unknown')}
                  </option>
                  <option value="none">{t('localCount.none')}</option>
                  <option value="lot">LOT</option>
                  <option value="serial">Serial</option>
                </select>
              </div>
            </div>
          </Show>

          <Show
            when={
              props.line.tracking_type === 'lot' ||
              props.line.tracking_type === 'serial'
            }
          >
            <div class="space-y-3">
              <div class="space-y-1.5">
                <label class="block text-xs font-medium text-muted-foreground">
                  {t('localCount.identifiers')}
                </label>
                <textarea
                  class="min-h-24 w-full rounded-md border border-input bg-background p-2.5 text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  value={entries()}
                  onInput={(e) => setEntries(e.currentTarget.value)}
                  disabled={
                    !active()?.is_lock_owner || active()?.status !== 'active'
                  }
                />
                <Show when={canEditLine()}>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    class="h-8 text-xs"
                    onClick={saveTrackingEntries}
                  >
                    {t('localCount.saveIdentifiers')}
                  </Button>
                </Show>
              </div>

              <div class="space-y-1.5">
                <label class="block text-xs font-medium text-muted-foreground">
                  {t('localCount.dispatches')}
                </label>
                <textarea
                  class="min-h-24 w-full rounded-md border border-input bg-background p-2.5 text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  value={issues()}
                  onInput={(e) => setIssues(e.currentTarget.value)}
                  disabled={
                    !active()?.is_lock_owner ||
                    active()?.status !== 'active' ||
                    !auth.hasPermission('opname:review')
                  }
                />
                <Show when={(props.line.pending_issues ?? []).length > 0}>
                  <div class="space-y-0.5">
                    <For each={props.line.pending_issues}>
                      {(issue) => (
                        <p class="text-[11px] text-muted-foreground tabular-nums">
                          {issue.reference}: {issue.quantity} ·{' '}
                          {issue.approved_by} · {issue.approved_at}
                        </p>
                      )}
                    </For>
                  </div>
                </Show>
                <Show
                  when={
                    active()?.is_lock_owner &&
                    active()?.status === 'active' &&
                    auth.hasPermission('opname:review')
                  }
                >
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    class="h-8 text-xs"
                    onClick={savePendingIssues}
                  >
                    {t('localCount.savePending')}
                  </Button>
                </Show>
              </div>
            </div>
          </Show>
        </div>
      </div>
    );
  };

  return (
    <div class="min-w-0 space-y-4">
      {/* Page Header — mirrors /barcode/stock-opname-orders */}
      <div class="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
        <div class="min-w-0 space-y-1">
          <h1 class="text-lg sm:text-xl font-semibold tracking-tight text-foreground">
            {t('localCount.title')}
          </h1>
          <p class="hidden sm:block text-sm text-muted-foreground max-w-3xl">
            {t('localCount.subtitle')}
          </p>
        </div>

        <Show when={auth.hasPermission('opname:write')}>
          <Button
            type="button"
            variant={showImport() ? 'secondary' : 'outline'}
            size="sm"
            class="h-9 shrink-0 gap-1.5 text-xs"
            onClick={() => setShowImport((prev) => !prev)}
          >
            <Show
              when={showImport()}
              fallback={<IconUpload class="size-4" />}
            >
              <IconX class="size-4" />
            </Show>
            <span>{t('localCount.importTitle')}</span>
          </Button>
        </Show>
      </div>

      {/* Collapsible Snapshot Import Card */}
      <Show when={auth.hasPermission('opname:write') && showImport()}>
        <Card>
          <CardHeader class="p-4 pb-3">
            <CardTitle class="text-sm font-semibold">
              {t('localCount.importTitle')}
            </CardTitle>
            <CardDescription class="text-xs">
              {t('localCount.required')}
            </CardDescription>
          </CardHeader>
          <CardContent class="p-4 pt-0 space-y-3">
            <div class="grid gap-3 md:grid-cols-3">
              <div class="space-y-1">
                <label class="block text-xs font-medium text-muted-foreground">
                  {t('localCount.warehouse')}
                </label>
                <input
                  class="h-10 sm:h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  list="warehouse-suggestions"
                  placeholder={t('localCount.warehouse')}
                  value={warehouse()}
                  onInput={(e) => setWarehouse(e.currentTarget.value)}
                />
              </div>
              <div class="space-y-1">
                <label class="block text-xs font-medium text-muted-foreground">
                  {t('localCount.snapshotAt')}
                </label>
                <input
                  class="h-10 sm:h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  type="datetime-local"
                  value={snapshotAt()}
                  onInput={(e) => setSnapshotAt(e.currentTarget.value)}
                />
              </div>
              <div class="space-y-1">
                <label class="block text-xs font-medium text-muted-foreground">
                  {t('localCount.snapshotFile')}
                </label>
                <input
                  class="h-10 sm:h-9 w-full min-w-0 rounded-md border border-input bg-background px-2.5 py-1.5 text-sm file:mr-2 file:rounded file:border-0 file:bg-muted file:px-2 file:py-0.5 file:text-xs file:font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => setFile(e.currentTarget.files?.[0])}
                />
              </div>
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
            <div class="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                class="h-9 gap-1.5 text-xs"
                disabled={isImporting()}
                onClick={() => void importSnapshot()}
              >
                <IconPlus class="size-4" />
                <span>
                  {isImporting()
                    ? t('common.loading')
                    : t('localCount.import')}
                </span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </Show>

      {/* Status / Error Feedback */}
      <Show when={message()}>
        <Alert class="flex items-center justify-between gap-2 py-2.5">
          <AlertDescription class="text-xs">{message()}</AlertDescription>
          <button
            type="button"
            aria-label={t('common.dismiss')}
            onClick={() => setMessage('')}
            class="rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <IconX class="size-3.5" />
          </button>
        </Alert>
      </Show>

      {/* Summary Bar — mirrors TransactionSummaryBar */}
      <Show when={active()}>
        {(session) => (
          <div class="space-y-2 rounded-lg border bg-card p-3 sm:p-4 shadow-sm">
            <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <span class="inline-flex items-center rounded-md border bg-muted/50 px-2.5 py-1 font-medium text-foreground tabular-nums">
                  {t('localCount.linesCount', { count: lineMetrics().total })}
                </span>
                <span class="inline-flex items-center rounded-md border bg-muted/50 px-2.5 py-1 font-medium text-foreground tabular-nums">
                  {t('localCount.countedLinesCount', {
                    counted: lineMetrics().counted,
                    total: lineMetrics().total,
                  })}
                </span>
                <span class="inline-flex items-center rounded-md border border-primary/25 bg-primary/10 px-2.5 py-1 font-semibold text-primary tabular-nums">
                  {t('localCount.totalPhysical', {
                    qty: lineMetrics().physicalTotal,
                  })}
                </span>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <Show
                  when={
                    session().status === 'active' &&
                    !session().is_lock_owner &&
                    auth.hasPermission('opname:write')
                  }
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-9 gap-1.5 text-xs"
                    onClick={takeover}
                  >
                    <IconLock class="size-3.5" />
                    <span>{t('localCount.takeover')}</span>
                  </Button>
                </Show>

                <Show
                  when={
                    session().status === 'active' &&
                    session().is_lock_owner &&
                    auth.hasPermission('opname:review')
                  }
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-9 gap-1.5 text-xs"
                    onClick={toggleBlind}
                  >
                    <Show
                      when={session().blind_mode}
                      fallback={<IconEyeOff class="size-3.5" />}
                    >
                      <IconEye class="size-3.5" />
                    </Show>
                    <span>
                      {session().blind_mode
                        ? t('localCount.showExpected')
                        : t('localCount.hideExpected')}
                    </span>
                  </Button>
                </Show>

                <Show
                  when={
                    session().status === 'completed' &&
                    auth.hasPermission('opname:review')
                  }
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-9 gap-1.5 text-xs"
                    onClick={reopen}
                  >
                    <IconRefresh class="size-3.5" />
                    <span>{t('localCount.reopen')}</span>
                  </Button>
                </Show>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-9 gap-1.5 text-xs"
                  onClick={loadEvents}
                >
                  <IconHistory class="size-3.5" />
                  <span>{t('localCount.history')}</span>
                </Button>

                <Show
                  when={
                    session().status === 'completed' &&
                    auth.hasPermission('opname:export')
                  }
                >
                  <Button
                    type="button"
                    size="sm"
                    class="h-9 gap-1.5 text-xs"
                    disabled={isExporting()}
                    onClick={downloadExport}
                  >
                    <IconDownload class="size-3.5" />
                    <span>
                      {isExporting()
                        ? t('common.loading')
                        : t('localCount.download')}
                    </span>
                  </Button>
                </Show>

                <Show
                  when={
                    session().status === 'active' &&
                    session().is_lock_owner &&
                    auth.hasPermission('opname:write')
                  }
                >
                  <Button
                    type="button"
                    size="sm"
                    class="h-9 gap-1.5 text-xs"
                    onClick={complete}
                  >
                    <IconCheck class="size-3.5" />
                    <span>{t('localCount.complete')}</span>
                  </Button>
                </Show>
              </div>
            </div>
          </div>
        )}
      </Show>

      {/* Two-Column Master-Detail Layout — mirrors TransactionPrintWorkspace */}
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        {/* Left Column (Desktop) / Step 1 (Mobile): Sessions List */}
        <Card
          class={[
            'lg:col-span-5 min-w-0',
            mobileStep() === 'sessions' ? 'block' : 'hidden lg:block',
          ]}
        >
          <CardHeader class="p-4 pb-3 space-y-3">
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <div class="sm:col-span-7 space-y-1">
                <label
                  for="opname-session-search"
                  class="block text-xs font-medium text-muted-foreground"
                >
                  {t('common.search')}
                </label>
                <div class="relative flex items-center">
                  <IconSearch class="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
                  <input
                    id="opname-session-search"
                    type="search"
                    value={sessionSearch()}
                    onInput={(e) => setSessionSearch(e.currentTarget.value)}
                    placeholder={t('localCount.searchSessions')}
                    class="h-10 sm:h-9 w-full rounded-md border border-input bg-background pl-8 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <Show when={sessionSearch().length > 0}>
                    <button
                      type="button"
                      aria-label={t('localCount.clearFilter')}
                      onClick={() => setSessionSearch('')}
                      class="absolute right-2 rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <IconX class="size-4" />
                    </button>
                  </Show>
                </div>
              </div>

              <div class="sm:col-span-5 space-y-1">
                <label
                  for="opname-session-status"
                  class="block text-xs font-medium text-muted-foreground"
                >
                  {t('common.status')}
                </label>
                <select
                  id="opname-session-status"
                  value={sessionStatusFilter()}
                  onChange={(e) =>
                    setSessionStatusFilter(
                      e.currentTarget.value as 'all' | 'active' | 'completed',
                    )
                  }
                  class="h-10 sm:h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="all">
                    {t('common.all')}
                  </option>
                  <option value="active">{t('localCount.active')}</option>
                  <option value="completed">{t('localCount.completed')}</option>
                </select>
              </div>
            </div>
          </CardHeader>

          <CardContent class="p-3 sm:p-4 pt-0 space-y-2.5">
            <Errored
              fallback={(err, reset) => {
                const e = err();
                return (
                  <div
                    role="alert"
                    class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                  >
                    <span>
                      {e instanceof Error
                        ? e.message
                        : t('localCount.requestFailed')}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      class="h-7 text-xs"
                      onClick={reset}
                    >
                      {t('common.retry')}
                    </Button>
                  </div>
                );
              }}
            >
              <Loading
                fallback={
                  <p class="py-8 text-center text-xs text-muted-foreground">
                    {t('common.loading')}
                  </p>
                }
              >
                {(() => {
                  const allItems = () => sessionsData().items;
                  const filteredSessions = () => {
                    const q = sessionSearch().trim().toLowerCase();
                    const status = sessionStatusFilter();
                    return allItems().filter((s) => {
                      if (status !== 'all' && s.status !== status) return false;
                      if (!q) return true;
                      return (
                        s.warehouse_name.toLowerCase().includes(q) ||
                        s.source_filename.toLowerCase().includes(q)
                      );
                    });
                  };

                  return (
                    <>
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-xs text-muted-foreground tabular-nums">
                          {t('localCount.showingSessions', {
                            shown: filteredSessions().length,
                            total: allItems().length,
                          })}
                        </span>
                        <Show when={hasSessionFilters()}>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            class="h-7 text-xs text-muted-foreground hover:text-foreground"
                            onClick={resetSessionFilters}
                          >
                            {t('localCount.resetFilters')}
                          </Button>
                        </Show>
                      </div>

                      <Show
                        when={filteredSessions().length > 0}
                        fallback={
                          <div class="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/20 px-4 py-8 text-center">
                            <IconSearch class="size-7 text-muted-foreground/60" />
                            <div class="space-y-1">
                              <p class="text-sm font-semibold text-foreground">
                                {allItems().length === 0
                                  ? t('localCount.emptySessions')
                                  : t('localCount.noMatchingSessions')}
                              </p>
                              <p class="text-xs text-muted-foreground max-w-xs">
                                {allItems().length === 0
                                  ? t('localCount.emptySessionsDesc')
                                  : t('localCount.noMatchingSessionsDesc')}
                              </p>
                            </div>
                            <Show
                              when={
                                allItems().length === 0 &&
                                auth.hasPermission('opname:write')
                              }
                            >
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                class="mt-1 h-8 gap-1.5 text-xs"
                                onClick={() => setShowImport(true)}
                              >
                                <IconUpload class="size-3.5" />
                                <span>{t('localCount.importTitle')}</span>
                              </Button>
                            </Show>
                            <Show when={hasSessionFilters()}>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                class="mt-1 h-8 text-xs"
                                onClick={resetSessionFilters}
                              >
                                {t('localCount.resetFilters')}
                              </Button>
                            </Show>
                          </div>
                        }
                      >
                        <div class="space-y-2" role="list">
                          <For each={filteredSessions()}>
                            {(session) => {
                              const isFocused = () =>
                                active()?.id === session.id;
                              return (
                                <button
                                  type="button"
                                  role="listitem"
                                  aria-current={
                                    isFocused() ? 'true' : undefined
                                  }
                                  onClick={() =>
                                    void run(() => load(session.id))
                                  }
                                  class={[
                                    'w-full rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    isFocused()
                                      ? 'border-primary bg-primary/5'
                                      : 'border-border bg-card hover:bg-muted/40',
                                  ]}
                                >
                                  <div class="flex flex-wrap items-center justify-between gap-1.5">
                                    <span class="font-mono text-sm lg:text-xs font-semibold text-foreground">
                                      {session.warehouse_name}
                                    </span>
                                    <Badge
                                      variant={
                                        session.status === 'completed'
                                          ? 'success'
                                          : 'warning'
                                      }
                                      class="whitespace-nowrap font-medium"
                                    >
                                      {session.status === 'active'
                                        ? t('localCount.active')
                                        : t('localCount.completed')}
                                    </Badge>
                                  </div>
                                  <p class="mt-1 truncate text-xs text-foreground">
                                    {session.source_filename}
                                  </p>
                                  <div class="mt-1.5 flex items-center justify-between gap-2 text-xs lg:text-[11px] text-muted-foreground tabular-nums">
                                    <span class="truncate">
                                      {session.snapshot_at} ·{' '}
                                      {t('localCount.revision')}{' '}
                                      {session.revision}
                                    </span>
                                    <IconChevronRight class="size-3.5 shrink-0 lg:hidden text-muted-foreground" />
                                  </div>
                                </button>
                              );
                            }}
                          </For>
                        </div>
                      </Show>

                      {/* Server Pagination */}
                      <Show when={page() > 1 || sessionsData().has_more}>
                        <div class="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                          <span class="tabular-nums">
                            {t('localCount.pageLabel', { page: page() })}
                          </span>
                          <div class="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              class="h-8 gap-1 text-xs"
                              disabled={page() <= 1}
                              onClick={() => setPage(page() - 1)}
                            >
                              <IconChevronLeft class="size-3.5" />
                              <span class="hidden sm:inline">
                                {t('common.previous')}
                              </span>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              class="h-8 gap-1 text-xs"
                              disabled={!sessionsData().has_more}
                              onClick={() => setPage(page() + 1)}
                            >
                              <span class="hidden sm:inline">
                                {t('common.next')}
                              </span>
                              <IconChevronRight class="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      </Show>
                    </>
                  );
                })()}
              </Loading>
            </Errored>
          </CardContent>
        </Card>

        {/* Right Column (Desktop) / Step 2 (Mobile): Active Session Detail & Line Editor */}
        <Card
          class={[
            'lg:col-span-7 min-w-0',
            mobileStep() === 'items' ? 'block' : 'hidden lg:block',
          ]}
        >
          <CardContent class="p-3 sm:p-4 space-y-4">
            <div class="flex items-center justify-between gap-2 lg:hidden">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                class="h-8 -ml-2 gap-1 text-xs"
                onClick={() => setMobileStep('sessions')}
              >
                <IconChevronLeft class="size-4" />
                <span>{t('localCount.sessions')}</span>
              </Button>
            </div>

            <Show
              when={active()}
              fallback={
                <div class="flex flex-col items-center justify-center gap-2 py-12 text-center text-muted-foreground">
                  <IconClipboardCheck class="size-8 opacity-50" />
                  <p class="text-xs">
                    {t('localCount.selectSessionPrompt')}
                  </p>
                </div>
              }
            >
              {(session) => (
                <>
                  {/* Session Details Meta — mirrors DocumentDetailsMeta */}
                  <div class="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="font-mono text-sm font-semibold text-foreground">
                          {session().warehouse_name}
                        </span>
                        <Badge
                          variant={
                            session().status === 'completed'
                              ? 'success'
                              : 'warning'
                          }
                        >
                          {session().status === 'active'
                            ? t('localCount.active')
                            : t('localCount.completed')}
                        </Badge>
                        <span class="text-xs text-muted-foreground tabular-nums">
                          {t('localCount.revision')} {session().revision}
                        </span>
                      </div>
                      <Badge variant="outline" class="font-normal text-[11px]">
                        {t('localCount.lockedBy')} {session().locked_by} (
                        {session().is_lock_owner
                          ? t('localCount.owner')
                          : t('localCount.readOnly')}
                        )
                      </Badge>
                    </div>
                    <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      <span>{session().source_filename}</span>
                      <span>{session().snapshot_at}</span>
                    </div>
                  </div>

                  {/* Barcode Scan Bar */}
                  <Show
                    when={
                      session().status === 'active' &&
                      session().is_lock_owner &&
                      auth.hasPermission('opname:write')
                    }
                  >
                    <div class="rounded-lg border bg-muted/20 p-3 space-y-2">
                      <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <div class="flex flex-1 items-center gap-2">
                          <input
                            ref={qtyInputRef}
                            type="text"
                            inputmode="decimal"
                            aria-label={t('common.qty')}
                            placeholder="1"
                            value={scanQty()}
                            onFocus={(e) => e.currentTarget.select()}
                            onInput={(e) => setScanQty(e.currentTarget.value)}
                            onBlur={() => {
                              if (!scanQty().trim()) setScanQty('1');
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab') {
                                e.preventDefault();
                                scanInputRef?.focus();
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                if (!scanQty().trim()) setScanQty('1');
                                scanInputRef?.focus();
                              }
                            }}
                            class="h-10 sm:h-9 w-20 shrink-0 rounded-md border border-input bg-background px-2 text-center text-sm font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                          <div class="relative flex flex-1 items-center">
                            <IconBarcode class="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
                            <input
                              ref={scanInputRef}
                              class="h-10 sm:h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              autofocus
                              value={scan()}
                              onInput={(e) => setScan(e.currentTarget.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Tab') {
                                  e.preventDefault();
                                  qtyInputRef?.focus();
                                  qtyInputRef?.select();
                                } else if (e.key === '*' && !scan().trim()) {
                                  e.preventDefault();
                                  qtyInputRef?.focus();
                                  qtyInputRef?.select();
                                } else if (e.key === 'Enter') {
                                  scanItem();
                                }
                              }}
                              placeholder={t('localCount.scan')}
                            />
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          class="h-10 sm:h-9 shrink-0 text-xs"
                          onClick={scanItem}
                        >
                          {t('localCount.count')}
                        </Button>
                      </div>

                      <Show when={scanQueue().length > 0}>
                        <p class="text-xs text-muted-foreground font-mono">
                          {t('localCount.queued')}:{' '}
                          {scanQueue()
                            .map((item) =>
                              item.qty === '1'
                                ? item.code
                                : `${item.qty}×${item.code}`,
                            )
                            .join(', ')}
                        </p>
                      </Show>

                      <Show when={scanStopped()}>
                        <div class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                          <span class="flex items-center gap-1.5">
                            <IconAlertTriangle class="size-4 shrink-0" />
                            <span>{t('localCount.checkFailed')}</span>
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            class="h-7 text-xs"
                            onClick={discardFailedScan}
                          >
                            {t('localCount.discard')}
                          </Button>
                        </div>
                      </Show>
                    </div>
                  </Show>

                  {/* Workbook Warning */}
                  <div class="flex items-start gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                    <IconAlertTriangle class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span>{t('localCount.warning')}</span>
                  </div>

                  {/* Line Filter */}
                  <div class="relative flex items-center">
                    <IconSearch class="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
                    <input
                      type="search"
                      class="h-10 sm:h-9 w-full rounded-md border border-input bg-background pl-8 pr-8 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      placeholder={t('localCount.filter')}
                      value={filter()}
                      onInput={(e) => setFilter(e.currentTarget.value)}
                    />
                    <Show when={filter().length > 0}>
                      <button
                        type="button"
                        aria-label={t('localCount.clearFilter')}
                        onClick={() => setFilter('')}
                        class="absolute right-2 rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <IconX class="size-4" />
                      </button>
                    </Show>
                  </div>

                  {/* Lines: Empty Filtered State */}
                  <Show
                    when={filteredLines().length > 0}
                    fallback={
                      <p class="py-6 text-center text-xs text-muted-foreground">
                        {t('localCount.noMatchingLines')}
                      </p>
                    }
                  >
                    {/* Mobile Stacked Cards (< md) */}
                    <div class="md:hidden space-y-2.5">
                      <For
                        each={filteredLines()}
                        keyed={(line) => line.id}
                      >
                        {(line) => {
                          const isExpanded = () =>
                            expandedLineId() === line().id;
                          return (
                            <div class="rounded-lg border bg-card p-3 space-y-2.5">
                              <button
                                type="button"
                                class="w-full text-left space-y-1.5"
                                onClick={() =>
                                  setExpandedLineId((prev) =>
                                    prev === line().id ? null : line().id,
                                  )
                                }
                              >
                                <div class="flex items-start justify-between gap-2">
                                  <div class="min-w-0 space-y-0.5">
                                    <div class="font-mono text-xs font-semibold text-foreground break-all">
                                      {line().item_code}
                                    </div>
                                    <div class="text-xs text-foreground break-words">
                                      {line().item_name}
                                    </div>
                                  </div>
                                  <div class="flex items-center gap-1.5 shrink-0">
                                    <Badge
                                      variant="secondary"
                                      class="text-[11px]"
                                    >
                                      {line().tracking_type}
                                    </Badge>
                                    <IconChevronDown
                                      class={[
                                        'size-4 text-muted-foreground transition-transform',
                                        { 'rotate-180': isExpanded() },
                                      ]}
                                    />
                                  </div>
                                </div>
                                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                                  <span>
                                    {t('localCount.colPhysical')}:{' '}
                                    <strong class="text-foreground">
                                      {line().counted_qty ?? '—'} {line().unit}
                                    </strong>
                                  </span>
                                  <span>
                                    {t('localCount.colExportTotal')}:{' '}
                                    <strong class="text-foreground">
                                      {formatExportTotal(line())}
                                    </strong>
                                  </span>
                                  <Show when={line().expected_qty !== null}>
                                    <span>
                                      {t('localCount.colVariance')}:{' '}
                                      {line().variance ?? '—'}
                                    </span>
                                  </Show>
                                </div>
                              </button>
                              <Show when={isExpanded()}>
                                <LineEditorPanel line={line()} />
                              </Show>
                            </div>
                          );
                        }}
                      </For>
                    </div>

                    {/* Desktop DataTable (>= md) */}
                    <div class="hidden md:block">
                      <DataTable>
                        <TableHeader>
                          <TableRow>
                            <TableHead class="w-32">
                              {t('localCount.colCode')}
                            </TableHead>
                            <TableHead>{t('localCount.colName')}</TableHead>
                            <TableHead class="text-right">
                              {t('localCount.colPhysical')}
                            </TableHead>
                            <TableHead class="text-right">
                              {t('localCount.colPending')}
                            </TableHead>
                            <TableHead class="text-right">
                              {t('localCount.colExportTotal')}
                            </TableHead>
                            <TableHead class="text-right">
                              {t('localCount.colExpected')}
                            </TableHead>
                            <TableHead class="text-right">
                              {t('localCount.colVariance')}
                            </TableHead>
                            <TableHead>{t('localCount.colTracking')}</TableHead>
                            <TableHead class="w-10" />
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          <For
                            each={filteredLines()}
                            keyed={(line) => line.id}
                          >
                            {(line) => {
                              const isExpanded = () =>
                                expandedLineId() === line().id;
                              return (
                                <>
                                  <TableRow
                                    class="cursor-pointer"
                                    onClick={() =>
                                      setExpandedLineId((prev) =>
                                        prev === line().id ? null : line().id,
                                      )
                                    }
                                  >
                                    <TableCell class="font-mono text-xs font-semibold">
                                      {line().item_code}
                                    </TableCell>
                                    <TableCell class="text-xs">
                                      {line().item_name}
                                    </TableCell>
                                    <TableCell class="text-right font-mono text-xs tabular-nums">
                                      {line().counted_qty ?? '—'} {line().unit}
                                    </TableCell>
                                    <TableCell class="text-right font-mono text-xs tabular-nums text-muted-foreground">
                                      {formatStockQuantity(
                                        sumPendingMicros(line()),
                                      )}
                                    </TableCell>
                                    <TableCell class="text-right font-mono text-xs font-semibold tabular-nums">
                                      {formatExportTotal(line())}
                                    </TableCell>
                                    <TableCell class="text-right font-mono text-xs tabular-nums text-muted-foreground">
                                      {line().expected_qty ?? '—'}
                                    </TableCell>
                                    <TableCell class="text-right font-mono text-xs tabular-nums text-muted-foreground">
                                      {line().variance ?? '—'}
                                    </TableCell>
                                    <TableCell>
                                      <Badge
                                        variant="secondary"
                                        class="text-[11px]"
                                      >
                                        {line().tracking_type}
                                      </Badge>
                                    </TableCell>
                                    <TableCell>
                                      <IconChevronDown
                                        class={[
                                          'size-4 text-muted-foreground transition-transform',
                                          { 'rotate-180': isExpanded() },
                                        ]}
                                      />
                                    </TableCell>
                                  </TableRow>
                                  <Show when={isExpanded()}>
                                    <TableRow class="hover:bg-transparent">
                                      <TableCell colspan={9} class="p-3">
                                        <LineEditorPanel line={line()} />
                                      </TableCell>
                                    </TableRow>
                                  </Show>
                                </>
                              );
                            }}
                          </For>
                        </TableBody>
                      </DataTable>
                    </div>
                  </Show>

                  {/* Recent Scan Events */}
                  <Show when={events().length > 0}>
                    <div class="rounded-lg border p-3 space-y-2">
                      <h3 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {t('localCount.recent')}
                      </h3>
                      <div class="divide-y">
                        <For each={events()}>
                          {(event) => (
                            <div class="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs tabular-nums">
                              <span class="font-mono font-semibold text-foreground">
                                {event.scanned_code}
                              </span>
                              <span class="text-muted-foreground">
                                +{event.delta_qty} · {event.actor} ·{' '}
                                {event.created_at}
                              </span>
                            </div>
                          )}
                        </For>
                      </div>
                    </div>
                  </Show>
                </>
              )}
            </Show>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
