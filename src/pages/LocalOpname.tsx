import { useNavigate } from '@solidjs/router';
import {
  affects,
  createMemo,
  createSignal,
  flush,
  For,
  Match,
  refresh,
  Show,
  Switch,
  type Component,
} from 'solid-js';
import { useAuth } from '~/auth';
import type { ExcelImportReview } from '~/components/ExcelColumnImporter';
import {
  IconCheck,
  IconUpload,
  IconX,
} from '~/components/icons';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '~/components/ui/alert-dialog';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { toast } from '~/components/ui/toast';
import { BARCODE_PAGE_GRANT } from '~/domain';
import { useI18n } from '~/i18n';
import {
  acquireStockSession,
  submitStockSession,
  verifyStockSession,
  returnStockSession,
  deleteStockSession,
  correctStockLine,
  getStockReconciliationSession,
  getStockSession,
  listStockEvents,
  listStockSessions,
  recordStockTracking,
  replaceStockExpirationEntries,
  replaceStockPendingIssues,
  replaceStockTrackingEntries,
  scanStockSession,
  setStockBlindMode,
  setStockExpirationRequired,
  setStockTracking,
  takeOverStockSession,
} from '~/lib/stock-functions';
import {
  formatStockQuantity,
  normalizeScanQuantity,
  parseStockQuantity,
} from '~/lib/stock-quantity';
import { calculateStockReconciliation } from '~/lib/stock-reconciliation';
import { ApiError, unwrapWarehouseResult } from '~/lib/warehouse-result';
import type {
  StockCountImportResponse,
  StockCountLine,
  StockCountScanEvent,
  StockCountSessionDetail,
  StockCountSessionHeader,
  TrackingType,
} from '~/types';
import { ROUTES } from '~/routes';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';
import { CountingStep } from './opname/CountingStep';
import {
  getLineReadiness,
  clearToken,
  readToken,
  saveToken,
} from './opname/opname-utils';
import { SessionStep } from './opname/SessionStep';
import { TrackingStep } from './opname/TrackingStep';
import { ReferenceReview } from './opname/ReferenceReview';
import { ExportReadiness } from './opname/ExportReadiness';
import { PreviousResultsImport } from './opname/PreviousResultsImport';
import type { AllocationSuggestion, StockExportReadiness } from '~/lib/stock-export-readiness';
import { saveStockItemNotes } from '~/lib/stock-functions';
import { LOT_EXPIRATION_CONFLICT_MESSAGE, localizeStockMessage } from '~/lib/readiness-messages';
import {
  planLastScanSave,
  undoLastScanOp,
  type LastScan,
  type LastScanOp,
  type LastScanSaveOutcome,
  type LastScanSaveError,
  type LastScanTarget,
  type LotExpirationChoice,
} from './opname/last-scan-save';

type OpnameStep = 'sessions' | 'count' | 'tracking';

type QueuedScan = { kind: 'scan'; seq: number; code: string; qty: string };
type QueuedSave = { kind: 'save'; run: () => Promise<void>; cancel: () => void };
type ScanQueueEntry = QueuedScan | QueuedSave;
type LastScanSaveInput = { lot: string; expiration_date: string | null; expiration_choice?: LotExpirationChoice };

interface ScanRecord {
  sessionId: number;
  qty: string;
  lineId: number | null;
  status: LastScan['status'];
  /** What this scan's last successful save attached, so a correction can move it. */
  target: LastScanTarget | null;
  pendingSaves: number;
}

const EMPTY_REFERENCE_ISSUES: ReadonlySet<string> = new Set();

/** The message shown beside the Last Scan card for each refused save. */
const lastScanErrorKeys = {
  trackingChanged: 'localCount.lastScanTrackingChanged',
  lotExpirationConflict: 'localCount.lastScanLotExpirationConflict',
  invalidQuantity: 'localCount.requestFailed',
  lotRequired: 'localCount.lastScanLotRequired',
  serialQuantity: 'localCount.lastScanSerialQuantity',
  serialExists: 'localCount.lastScanSerialExists',
} as const satisfies Record<LastScanSaveError, string>;

export const LocalOpname: Component = () => {
  const { t } = useI18n();
  const auth = useAuth();
  return (
    <Show
      when={auth.hasAnyPermission('opname:read', 'opname:read-all')}
      fallback={
        <Alert variant="destructive">
          <AlertTitle>{t('labelPrinting.accessDeniedTitle')}</AlertTitle>
          <AlertDescription>{t('localCount.accessDenied')}</AlertDescription>
        </Alert>
      }
    >
      <LocalOpnameWorkspace />
    </Show>
  );
};

const LocalOpnameWorkspace: Component = () => {
  const auth = useAuth();
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const canTakeOver = createMemo(() =>
    auth.hasPermission('opname:write') && auth.hasPermission('opname:override-lock'),
  );
  const canDeleteSession = (session: StockCountSessionHeader) => {
    const email = auth.user()?.email;
    return auth.hasPermission('opname:delete-all') ||
      (!!email && session.created_by.toLowerCase() === email.toLowerCase());
  };
  const ws = useBarcodeWorkspace();

  const [page, setPage] = createSignal(1);
  const sessionsData = createMemo(async () =>
    unwrapWarehouseResult(await listStockSessions(page())),
  );

  const [step, setStep] = createSignal<OpnameStep>('sessions');
  const [active, setActive] = createSignal<
    StockCountSessionDetail | StockCountSessionHeader | undefined
  >(undefined);
  const [selectedTrackingLineId, setSelectedTrackingLineId] = createSignal<
    number | null
  >(null);

  const [showImport, setShowImport] = createSignal(false);
  const [referenceIssues, setReferenceIssues] = createSignal<{ sessionId: number; codes: ReadonlySet<string> }>();
  const [readiness, setReadiness] = createSignal<StockExportReadiness>();
  const [itemTarget, setItemTarget] = createSignal<HTMLElement>();
  const [lifecycleBusy, setLifecycleBusy] = createSignal(false);
  let lifecycleInFlight = false;
  let navigationRequest = 0;
  const [isImporting, setIsImporting] = createSignal(false);
  const [deleteTarget, setDeleteTarget] = createSignal<{
    id: number;
    status: StockCountSessionHeader['status'];
    warehouse: string;
  }>();
  const [deleteStage, setDeleteStage] = createSignal<'unfinished' | 'confirm'>(
    'confirm',
  );
  const [deleting, setDeleting] = createSignal(false);
  const [scanInFlight, setScanInFlight] = createSignal(false);
  const [trackingInFlight, setTrackingInFlight] = createSignal(false);
  let deleteInFlight = false;
  let deleteCancelButton: HTMLButtonElement | undefined;

  const [events, setEvents] = createSignal<StockCountScanEvent[]>([]);
  // One FIFO for scans and the Last Scan saves queued behind them.
  const [scanQueue, setScanQueue] = createSignal<ScanQueueEntry[]>([]);
  const queuedScans = createMemo(() => scanQueue().filter((entry): entry is QueuedScan => entry.kind === 'scan'));
  const [scanStopped, setScanStopped] = createSignal(false);
  const [lastScan, setLastScan] = createSignal<LastScan | null>(null);
  /** Scans whose Last Scan card may still save: the current one and any with saves queued. */
  const scanRecords = new Map<number, ScanRecord>();
  let scanSeq = 0;
  let processingScans = false;
  let lastWarnedSessionId: number | null = null;

  const refetchSessions = () => {
    affects(sessionsData);
    refresh(sessionsData);
  };

  const clearDeletedSession = (id: number) => {
    clearToken(id);
    if (active()?.id !== id) return;
    setActive(undefined);
    setEvents([]);
    clearScanQueue();
    setScanStopped(false);
    setSelectedTrackingLineId(null);
    setStep('sessions');
    if (lastWarnedSessionId === id) lastWarnedSessionId = null;
  };

  const beginDelete = (
    session: StockCountSessionHeader | StockCountSessionDetail,
  ) => {
    if (processingScans || deleteInFlight) return;
    setDeleteTarget({
      id: session.id,
      status: session.status,
      warehouse: session.warehouse_name,
    });
    setDeleteStage(session.status === 'active' || session.status === 'submitted' ? 'unfinished' : 'confirm');
  };

  const handleDelete = async () => {
    const target = deleteTarget();
    if (!target || deleteInFlight || processingScans) return;
    deleteInFlight = true;
    setDeleting(true);
    try {
      const result = await deleteStockSession(target.id, target.status);
      if (!result.ok) {
        if (result.status === 404 || result.status === 409) {
          setDeleteTarget(undefined);
          refetchSessions();
          if (result.status === 404) {
            clearDeletedSession(target.id);
          } else if (active()?.id === target.id) {
            const current = await getStockSession(
              target.id,
              readToken(target.id),
            );
            if (current.ok && active()?.id === target.id) {
              setActive(current.data);
            } else if (!current.ok && current.status === 404) {
              clearDeletedSession(target.id);
            }
          }
        }
        throw new ApiError(
          result.status,
          result.status === 409
            ? t('localCount.deleteStatusChanged')
            : result.message,
        );
      }
      setDeleteTarget(undefined);
      clearDeletedSession(target.id);
      refetchSessions();
      toast.success(
        t('localCount.sessionDeletedToast'),
        t('localCount.toastSuccessTitle'),
      );
    } catch (error) {
      notifyError(error);
    } finally {
      deleteInFlight = false;
      setDeleting(false);
    }
  };

  const activeLines = createMemo((): StockCountLine[] => {
    const s = active();
    if (!s || !('lines' in s)) return [];
    return s.lines;
  });

  const lineMetrics = createMemo(() => {
    const lines = activeLines();
    let counted = 0;
    let ready = 0;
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
      if (!getLineReadiness(line).needsAttention) {
        ready += 1;
      }
    }
    return {
      total: lines.length,
      counted,
      ready,
      physicalTotal: formatStockQuantity(physicalMicros),
    };
  });

  const notifyError = (error: unknown, title?: string) => {
    const msg =
      error instanceof Error ? localizeStockMessage(error.message, locale()) : t('localCount.requestFailed');
    toast.error(msg, title ?? t('localCount.toastErrorTitle'));
  };

  const loadSession = async (
    id: number,
    options?: { targetStep?: OpnameStep; skipToast?: boolean },
  ) => {
    if ((scanQueue().length > 0 || trackingInFlight()) && active()?.id !== id) {
      toast.warning(
        t('localCount.resolveQueue'),
        t('localCount.toastWarningTitle'),
      );
      return;
    }
    if (active()?.id !== id) setReferenceIssues(undefined);
    const request = ++navigationRequest;
    let detail = unwrapWarehouseResult(
      await (options?.targetStep === 'tracking' ? getStockReconciliationSession : getStockSession)(id, readToken(id)),
    );
    const targetStep = options?.targetStep ?? (detail.status === 'active' ? 'count' : 'tracking');
    if (!options?.targetStep && targetStep === 'tracking') detail = unwrapWarehouseResult(await getStockReconciliationSession(id, readToken(id)));
    if (request !== navigationRequest) return;
    setActive(detail);
    setEvents([]);
    setSelectedTrackingLineId(null);
    setStep(targetStep);

    if (!options?.skipToast) {
      if (detail.status === 'active' && !detail.is_lock_owner && detail.locked_by) {
        toast.warning(
          t('localCount.readOnlyNotice', { user: detail.locked_by }),
          t('localCount.toastWarningTitle'),
        );
      } else if (
        detail.status === 'active' &&
        lastWarnedSessionId !== detail.id
      ) {
        lastWarnedSessionId = detail.id;
        toast.warning(
          t('localCount.warning'),
          t('localCount.toastWarningTitle'),
          7000,
        );
      }
    }
  };

  const refreshReconciliation = async () => {
    const session = active();
    const id = session?.id;
    if (!id) return;
    const request = navigationRequest;
    const revision = session.revision;
    const blindMode = session.blind_mode;
    const targetStep = step();
    const reviewPermission = auth.hasPermission('opname:review');
    const selfApprovePermission = auth.hasPermission('opname:self-approve');
    const detail = unwrapWarehouseResult(await getStockReconciliationSession(id, readToken(id)));
    const current = active();
    if (request === navigationRequest && current?.id === id && current.revision === revision && current.blind_mode === blindMode && step() === targetStep && auth.hasPermission('opname:review') === reviewPermission && auth.hasPermission('opname:self-approve') === selfApprovePermission) setActive(detail);
  };

  const handleSelectSession = async (id: number) => {
    if (isImporting()) return;
    try {
      await loadSession(id);
    } catch (error) {
      notifyError(error);
    }
  };

  const handleConflict = async (sessionId: number, resStatus: number) => {
    if (resStatus === 409) {
      await loadSession(sessionId, {
        targetStep: step(),
        skipToast: true,
      });
    }
  };

  const updateActiveLine = (sessionId: number, updated: StockCountLine) => {
    setActive((current) => {
      if (!current || current.id !== sessionId || !('lines' in current)) {
        return current;
      }
      return {
        ...current,
        lines: current.lines.map((item) => {
          if (item.id !== updated.id) return item;
          if (step() !== 'tracking' || item.expected_qty === null || updated.expected_qty !== null) return updated;
          const dispatch = updated.pending_issues.reduce((sum, issue) => issue.direction === 'receipt' ? sum : sum + parseStockQuantity(issue.quantity), 0n);
          const receipt = updated.pending_issues.reduce((sum, issue) => issue.direction === 'receipt' ? sum + parseStockQuantity(issue.quantity) : sum, 0n);
          return { ...updated, expected_qty: item.expected_qty, ...calculateStockReconciliation(parseStockQuantity(item.expected_qty), updated.counted_qty === null ? null : parseStockQuantity(updated.counted_qty), dispatch, receipt) };
        }),
      };
    });
  };

  const handleTakeover = async () => {
    try {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const res = session.locked_by ? await takeOverStockSession(session.id) : await acquireStockSession(session.id);
      if (!res.ok) {
        await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      saveToken(res.data.session.id, res.data.lock_token);
      setActive(res.data.session);
      if (step() === 'tracking') await loadSession(session.id, { targetStep: 'tracking', skipToast: true });
      toast.success(
        t('localCount.sessionTakeoverToast'),
        t('localCount.toastSuccessTitle'),
      );
    } catch (error) {
      notifyError(error);
    }
  };

  const handleReturn = async (edit: boolean, reason?: string, exportAcknowledgement?: number) => {
    const session = active();
    if (!session || !session.can_review || lifecycleInFlight) return false;
    const request = navigationRequest;
    lifecycleInFlight = true;
    setLifecycleBusy(true);
    try {
      const res = await returnStockSession(session.id, session.revision, edit, reason ?? '', ...(exportAcknowledgement === undefined ? [] : [exportAcknowledgement]));
      if (!res.ok) {
        if (request === navigationRequest && active()?.id === session.id) await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      clearToken(session.id);
      if (res.data.lock_token) saveToken(session.id, res.data.lock_token);
      refetchSessions();
      if (request !== navigationRequest || active()?.id !== session.id) return true;
      setActive(res.data.session);
      if (edit) setStep('count');
      else await loadSession(session.id, { targetStep: 'tracking', skipToast: true });
      return true;
    } catch (error) { notifyError(error); return false; }
    finally { lifecycleInFlight = false; setLifecycleBusy(false); }
  };

  const handleVerify = async () => {
    const session = active();
    if (!session || !session.can_review || session.status !== 'submitted' || lifecycleInFlight) return;
    const request = navigationRequest;
    lifecycleInFlight = true;
    setLifecycleBusy(true);
    try {
      const res = await verifyStockSession(session.id, session.revision);
      if (!res.ok) {
        if (request === navigationRequest && active()?.id === session.id) await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      refetchSessions();
      if (request !== navigationRequest || active()?.id !== session.id) return;
      setActive(res.data);
      await loadSession(session.id, { targetStep: 'tracking', skipToast: true });
    } catch (error) { notifyError(error); }
    finally { lifecycleInFlight = false; setLifecycleBusy(false); }
  };

  const handleToggleBlind = async () => {
    try {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const nextBlind = !session.blind_mode;
      const res = await setStockBlindMode(
        session.id,
        readToken(session.id),
        nextBlind,
      );
      if (!res.ok) {
        await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      setActive(res.data);
      if (nextBlind) {
        toast.warning(
          t('localCount.blindModeOnToast'),
          t('localCount.toastWarningTitle'),
        );
      } else {
        toast.info(t('localCount.blindModeOffToast'));
      }
    } catch (error) {
      notifyError(error);
    }
  };

  const handleLoadEvents = async () => {
    try {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const data = unwrapWarehouseResult(
        await listStockEvents(session.id, 100),
      );
      setEvents(data.items);
    } catch (error) {
      notifyError(error);
    }
  };


  const handleImportSnapshot = async (payload: {
    warehouse: string;
    snapshotAt: string;
    review: ExcelImportReview;
  }) => {
    if (isImporting()) throw new Error('Import already in progress');
    if (scanQueue().length > 0 || trackingInFlight()) {
      toast.warning(
        t('localCount.resolveQueue'),
        t('localCount.toastWarningTitle'),
      );
      throw new Error(t('localCount.resolveQueue'));
    }
    const warehouseName = payload.warehouse.trim();
    if (!warehouseName) {
      toast.warning(
        t('localCount.required'),
        t('localCount.toastWarningTitle'),
      );
      throw new Error(t('localCount.required'));
    }
    const localSnapshot = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2}))?$/.exec(payload.snapshotAt.trim());
    const parsedSnapshot = localSnapshot ? new Date(`${localSnapshot[1]}:${localSnapshot[2] ?? '00'}Z`) : new Date(Number.NaN);
    if (!localSnapshot || Number.isNaN(parsedSnapshot.getTime())) {
      toast.error(
        t('localCount.requestFailed'),
        t('localCount.toastErrorTitle'),
      );
      throw new Error(t('localCount.requestFailed'));
    }

    setIsImporting(true);
    try {
      const { rows, companyName } = await payload.review.commitStock();
      const metadata = {
        warehouse_name: warehouseName,
        snapshot_at: parsedSnapshot.toISOString(),
        source_filename: payload.review.fileName,
        ...(companyName ? { company_name: companyName } : {}),
      };
      const ndjson = new Blob([`${JSON.stringify(metadata)}\n`, rows], {
        type: 'application/x-ndjson',
      });

      const response = await fetch('/_warehouse/stock-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-ndjson' },
        body: ndjson,
      });
      const body = (await response.json()) as
        | StockCountImportResponse
        | { error?: string };
      if (!response.ok || !('session' in body)) {
        throw new Error('error' in body && body.error ? body.error : t('localCount.requestFailed'));
      }

      saveToken(body.session.id, body.lock_token);
      setActive(body.session);
      setShowImport(false);
      refetchSessions();
      lastWarnedSessionId = body.session.id;
      toast.success(
        t('localCount.imported'),
        t('localCount.toastSuccessTitle'),
      );
      toast.warning(
        t('localCount.warning'),
        t('localCount.toastWarningTitle'),
        7000,
      );
      await loadSession(body.session.id, {
        targetStep: 'count',
        skipToast: true,
      });
    } catch (error) {
      notifyError(error);
      throw error;
    } finally {
      setIsImporting(false);
    }
  };

  const processScans = async (sessionID: number) => {
    if (processingScans || scanStopped() || deleteInFlight) return;
    setScanInFlight(true);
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
          toast.warning(
            t('localCount.leaseLost'),
            t('localCount.toastWarningTitle'),
          );
          flush();
          break;
        }
        const item = scanQueue()[0];
        if (item.kind === 'save') {
          await item.run();
          setScanQueue((queue) => queue.slice(1));
          flush();
          continue;
        }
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
          settleScan(item.seq, 'counted', body.id);
          setScanQueue((queue) => queue.slice(1));
          toast.success(
            `${body.item_code}: ${body.counted_qty} ${body.unit}`,
            t('localCount.toastSuccessTitle'),
            2500,
          );
          flush();
        } catch (error) {
          settleScan(item.seq, 'failed', null);
          setScanStopped(true);
          toast.error(
            `${item.code}: ${
              error instanceof Error
                ? error.message
                : t('localCount.requestFailed')
            }. ${t('localCount.checkFailed')}`,
            t('localCount.scanStopped'),
          );
          flush();
          break;
        }
      }
    } finally {
      processingScans = false;
      setScanInFlight(false);
    }
  };

  const handleSubmitScans = (scans: Array<{ code: string; qty: string; lot?: string; expiration_date?: string | null }>): boolean => {
    const session = active();
    if (!session || !session.is_lock_owner || session.status !== 'active' || !scans.length ||
        scanStopped() || deleteInFlight || trackingInFlight() || lifecycleInFlight) return false;
    const batch: QueuedScan[] = [];
    for (const scan of scans) {
      const code = scan.code.trim();
      const qty = normalizeScanQuantity(scan.qty);
      if (!code || !qty) {
        toast.error(t('localCount.requestFailed'), t('localCount.toastErrorTitle'));
        return false;
      }
      batch.push({ kind: 'scan', seq: ++scanSeq, code, qty });
    }
    const last = batch[batch.length - 1];
    for (const [seq, record] of scanRecords) if (record.pendingSaves === 0) scanRecords.delete(seq);
    const newRecord = (scan: QueuedScan): ScanRecord => ({ sessionId: session.id, qty: scan.qty, lineId: null, status: 'queued', target: null, pendingSaves: 0 });
    // A camera batch carries a Lot/ED per code: each such code gets a record so its attach can be queued.
    const attaches: Array<{ seq: number; code: string; input: { lot: string; expiration_date: string | null } }> = [];
    batch.forEach((scan, index) => {
      const lot = scans[index].lot?.trim() ?? '';
      const expirationDate = scans[index].expiration_date ?? null;
      if (!lot && !expirationDate) return;
      scanRecords.set(scan.seq, newRecord(scan));
      attaches.push({ seq: scan.seq, code: scan.code, input: { lot, expiration_date: expirationDate } });
    });
    if (!scanRecords.has(last.seq)) scanRecords.set(last.seq, newRecord(last));
    const lastAttach = attaches.find((attach) => attach.seq === last.seq);
    setLastScan({
      sessionId: session.id, seq: last.seq, code: last.code, qty: last.qty, lineId: null, status: 'queued',
      ...(lastAttach ? { initialLot: lastAttach.input.lot, initialExpirationDate: lastAttach.input.expiration_date } : {}),
    });
    setScanQueue((queue) => [...queue, ...batch]);
    flush();
    // Queued after the whole batch, so every code is counted before any Lot/ED is attached.
    const outcomes = attaches.map((attach) => handleSaveLastScan(attach.seq, attach.input).then((outcome) => ({ code: attach.code, outcome })));
    void processScans(session.id);
    if (outcomes.length) void Promise.all(outcomes).then(reportCameraAttaches);
    return true;
  };

  /** Lists each camera code whose Lot/ED was not attached; the codes stay counted either way. */
  const reportCameraAttaches = (results: Array<{ code: string; outcome: LastScanSaveOutcome }>) => {
    const failed = results.flatMap((result) => (result.outcome.ok ? [] : [`${result.code}: ${result.outcome.message}`]));
    if (!failed.length) {
      toast.success(t('localCount.cameraAttachSaved', { count: results.length }), t('localCount.toastSuccessTitle'));
      return;
    }
    toast.error(failed.join('\n'), t('localCount.cameraAttachFailed', { count: failed.length }), 20000);
  };

  const handleDiscardFailedScan = () => {
    const session = active();
    if (!session) return;
    setScanQueue((queue) => queue.slice(1));
    setScanStopped(false);
    flush();
    void processScans(session.id);
  };

  const handleSaveCount = async (
    lineId: number,
    itemCode: string,
    qty: string,
  ): Promise<boolean> => {
    if (trackingInFlight() || scanQueue().length > 0) { toast.warning(t('localCount.resolveQueue')); return false; }
    try {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const res = await correctStockLine(
        session.id,
        lineId,
        readToken(session.id),
        qty,
      );
      if (!res.ok) {
        await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      updateActiveLine(session.id, res.data);
      toast.success(
        `${itemCode}: ${t('localCount.saved')}`,
        t('localCount.toastSuccessTitle'),
      );
      return true;
    } catch (error) {
      notifyError(error);
      return false;
    }
  };

  const settleScan = (seq: number, status: 'counted' | 'failed', lineId: number | null) => {
    const record = scanRecords.get(seq);
    if (record) { record.status = status; record.lineId = lineId; }
    setLastScan((current) => (current?.seq === seq ? { ...current, status, lineId } : current));
  };

  /** Drops queued scans and settles the Last Scan saves waiting behind them. */
  const clearScanQueue = () => {
    for (const entry of scanQueue()) if (entry.kind === 'save') entry.cancel();
    setScanQueue([]);
    setLastScan(null);
  };

  const runLastScanOp = (sessionId: number, lineId: number, op: LastScanOp) => {
    const token = readToken(sessionId);
    if (op.kind === 'record') return recordStockTracking(sessionId, lineId, token, op.entry);
    if (op.kind === 'tracking') return replaceStockTrackingEntries(sessionId, lineId, token, op.entries, op.expected);
    return replaceStockExpirationEntries(sessionId, lineId, token, op.entries, op.expected);
  };

  /** Runs one Last Scan save when the queue reaches it, after its scan was counted. */
  const runLastScanSave = async (record: ScanRecord, input: LastScanSaveInput, retried = false): Promise<LastScanSaveOutcome> => {
    const line = record.status === 'counted' ? activeLines().find((item) => item.id === record.lineId) : undefined;
    if (active()?.id !== record.sessionId || !line) return { ok: false, message: t('localCount.lastScanNotCounted') };
    const plan = planLastScanSave({ line, qty: record.qty, previous: record.target, lot: input.lot, expirationDate: input.expiration_date, expirationChoice: input.expiration_choice });
    if (!plan.ok) {
      const message = t(lastScanErrorKeys[plan.error]);
      return plan.error === 'lotExpirationConflict' ? { ok: false, message, conflict: plan.conflict } : { ok: false, message };
    }
    const undo: LastScanOp[] = [];
    try {
      for (const op of plan.ops) {
        const res = await runLastScanOp(record.sessionId, line.id, op);
        if (!res.ok) {
          await handleConflict(record.sessionId, res.status);
          // The server knew of a different ED on this Lot: plan again from the
          // reloaded line, which turns it into the conflict popup.
          if (!retried && undo.length === 0 && res.message === LOT_EXPIRATION_CONFLICT_MESSAGE) return runLastScanSave(record, input, true);
          throw new ApiError(res.status, res.message);
        }
        updateActiveLine(record.sessionId, res.data);
        const inverse = undoLastScanOp(op);
        if (inverse) undo.unshift(inverse);
      }
    } catch (error) {
      // Best effort: put the units back where the previous save left them.
      for (const op of undo) {
        const res = await runLastScanOp(record.sessionId, line.id, op).catch(() => null);
        if (res?.ok) updateActiveLine(record.sessionId, res.data);
      }
      return { ok: false, message: error instanceof Error ? localizeStockMessage(error.message, locale()) : t('localCount.requestFailed') };
    }
    record.target = plan.target;
    return { ok: true };
  };

  /** Queues a save of the Last Scan card behind its scan, so it never runs before the count. */
  const handleSaveLastScan = (seq: number, input: LastScanSaveInput): Promise<LastScanSaveOutcome> => {
    const session = active();
    const record = scanRecords.get(seq);
    if (!session || !record || record.sessionId !== session.id || deleteInFlight || lifecycleInFlight) {
      return Promise.resolve({ ok: false, message: t('localCount.lastScanNotCounted') });
    }
    let resolve!: (outcome: LastScanSaveOutcome) => void;
    const outcome = new Promise<LastScanSaveOutcome>((done) => { resolve = done; });
    record.pendingSaves += 1;
    const settle = (result: LastScanSaveOutcome) => { record.pendingSaves -= 1; resolve(result); };
    setScanQueue((queue) => [...queue, {
      kind: 'save',
      run: async () => settle(await runLastScanSave(record, input).catch(() => ({ ok: false as const, message: t('localCount.requestFailed') }))),
      cancel: () => settle({ ok: false, message: t('localCount.lastScanNotCounted') }),
    }]);
    flush();
    void processScans(session.id);
    return outcome;
  };

  const handleExpirationRequired = async (line: StockCountLine, required: boolean) => {
    const session = active();
    if (!session) return;
    if (trackingInFlight() || scanQueue().length > 0) { toast.warning(t('localCount.resolveQueue')); return; }
    try {
      const res = await setStockExpirationRequired(session.id, line.id, readToken(session.id), required);
      if (!res.ok) { await handleConflict(session.id, res.status); throw new ApiError(res.status, res.message); }
      updateActiveLine(session.id, res.data);
    } catch (error) { notifyError(error); }
  };

  const handleSaveExpirationEntries = async (line: StockCountLine, entries: Array<{ expiration_date: string; quantity: string }>, expected: Array<{ expiration_date: string; quantity: string }>): Promise<boolean> => {
    if (trackingInFlight() || scanQueue().length > 0) { toast.warning(t('localCount.resolveQueue')); return false; }
    const session = active();
    if (!session) return false;
    setTrackingInFlight(true);
    try {
      const res = await replaceStockExpirationEntries(session.id, line.id, readToken(session.id), entries, expected);
      if (!res.ok) { await handleConflict(session.id, res.status); throw new ApiError(res.status, res.message); }
      updateActiveLine(session.id, res.data);
      return true;
    } catch (error) { notifyError(error); return false; }
    finally { setTrackingInFlight(false); }
  };

  const handleSaveTrackingType = async (
    line: StockCountLine,
    trackingType: Exclude<TrackingType, 'unknown'>,
  ) => {
    if (trackingInFlight() || scanQueue().length > 0) { toast.warning(t('localCount.resolveQueue')); return; }
    try {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const res = await setStockTracking(
        session.id,
        line.id,
        readToken(session.id),
        trackingType,
      );
      if (!res.ok) {
        await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      updateActiveLine(session.id, res.data);
      toast.success(
        `${line.item_code}: ${t('localCount.saved')}`,
        t('localCount.toastSuccessTitle'),
      );
    } catch (error) {
      notifyError(error);
    }
  };

  const handleSaveTrackingEntries = async (
    line: StockCountLine,
    entries: Array<{ identifier: string; quantity: string; expiration_date?: string | null }>,
    expectedEntries: Array<{ identifier: string; quantity: string; expiration_date?: string | null }>,
    derive?: { mode: 'derive'; expected_count: string | null },
  ): Promise<boolean> => {
    if (trackingInFlight() || scanQueue().length > 0) { toast.warning(t('localCount.resolveQueue')); return false; }
    try {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const res = await replaceStockTrackingEntries(
        session.id,
        line.id,
        readToken(session.id),
        entries,
        expectedEntries,
        ...(derive ? [derive] : []),
      );
      if (!res.ok) {
        await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      updateActiveLine(session.id, res.data);
      toast.success(
        `${line.item_code}: ${t('localCount.saved')}`,
        t('localCount.toastSuccessTitle'),
      );
      return true;
    } catch (error) {
      notifyError(error);
      return false;
    }
  };

  const handleSaveNotes = async (line: StockCountLine, notes: string) => {
    const session = active();
    if (!session?.snapshot_nonce || trackingInFlight()) return;
    try {
      unwrapWarehouseResult(await saveStockItemNotes(session.id, line.id, readToken(session.id), session.snapshot_nonce, notes));
      await refreshReconciliation();
      toast.success(t('localCount.saved'));
    } catch (error) { notifyError(error); }
  };

  const handleSavePendingIssues = async (
    line: StockCountLine,
    issues: Array<{ reference: string; quantity: string; recipient: string; notes?: string | null; expiration_date?: string | null; tracking_entries?: Array<{ identifier: string; quantity: string; expiration_date?: string | null }> }>,
  ): Promise<boolean> => {
    try {
      const session = active();
      if (!session) throw new Error(t('localCount.selectSession'));
      const res = await replaceStockPendingIssues(
        session.id,
        line.id,
        readToken(session.id),
        issues,
      );
      if (!res.ok) {
        await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      updateActiveLine(session.id, res.data);
      toast.success(
        `${line.item_code}: ${t('localCount.saved')}`,
        t('localCount.toastSuccessTitle'),
      );
      return true;
    } catch (error) {
      notifyError(error);
      return false;
    }
  };

  /** Records a Tracking Reference suggestion on its movement; this is the operator's confirmation. */
  const handleApplySuggestion = (line: StockCountLine, suggestion: AllocationSuggestion) => handleSavePendingIssues(line, line.pending_issues.map((issue) => ({
    reference: issue.reference, quantity: issue.quantity, recipient: issue.recipient ?? '', direction: issue.direction, arrival_date: issue.arrival_date,
    notes: issue.notes, expiration_date: issue.expiration_date,
    tracking_entries: issue.reference === suggestion.reference ? [...issue.tracking_entries, ...suggestion.entries] : issue.tracking_entries,
  })));

  const handleSubmit = async () => {
    const session = active();
    if (!session || session.status !== 'active' || !session.is_lock_owner || !auth.hasPermission('opname:write') || lifecycleInFlight) return;
    if (scanQueue().length > 0 || processingScans || scanInFlight() || trackingInFlight()) {
      toast.warning(t('localCount.resolveQueue'), t('localCount.toastWarningTitle'));
      return;
    }
    const request = navigationRequest;
    lifecycleInFlight = true;
    setLifecycleBusy(true);
    try {
      const res = await submitStockSession(session.id, readToken(session.id), session.revision);
      if (!res.ok) {
        if (request === navigationRequest && active()?.id === session.id) await handleConflict(session.id, res.status);
        throw new ApiError(res.status, res.message);
      }
      clearToken(session.id);
      refetchSessions();
      if (request !== navigationRequest || active()?.id !== session.id) return;
      setActive(res.data);
      await loadSession(session.id, { targetStep: 'tracking', skipToast: true });
    } catch (error) { notifyError(error); }
    finally { lifecycleInFlight = false; setLifecycleBusy(false); }
  };
  const navigateStep = async (target: OpnameStep) => {
    if (isImporting()) return;
    const current = active();
    if (target !== 'sessions' && !current) {
      toast.warning(t('localCount.stepSelectFirst'), t('localCount.toastWarningTitle'));
      return;
    }
    const request = ++navigationRequest;
    if (target !== 'sessions' && current && target !== step()) {
      if (scanQueue().length > 0 || trackingInFlight()) { toast.warning(t('localCount.resolveQueue')); return; }
      try {
        const detail = unwrapWarehouseResult(await (target === 'tracking' ? getStockReconciliationSession : getStockSession)(current.id, readToken(current.id)));
        if (request !== navigationRequest || active()?.id !== current.id || scanQueue().length > 0 || trackingInFlight()) return;
        setActive(detail);
      } catch (error) { notifyError(error); return; }
    }
    if (request === navigationRequest) setStep(target);
  };

  const goToTrackingForLine = (lineId?: number) => {
    if (!active()) {
      toast.warning(
        t('localCount.stepSelectFirst'),
        t('localCount.toastWarningTitle'),
      );
      return;
    }
    if (lineId !== undefined) {
      setSelectedTrackingLineId(lineId);
    }
    void navigateStep('tracking');
  };

  // The barcode queue is persistent; never wipe existing rows without asking.
  const [pendingPrint, setPendingPrint] = createSignal<{ lines: StockCountLine[]; hiddenIds: ReadonlySet<number> }>();
  const [printing, setPrinting] = createSignal(false);
  const sendLinesToQueue = async (linesToPrint: StockCountLine[], mode: 'append' | 'replace') => {
    const rows = linesToPrint.map((line) => ({
      itemNo: line.item_code, itemName: line.item_name, barcode: line.item_code,
      unit: line.unit || 'Pcs', quantity: 1, selected: true,
    }));
    setPrinting(true);
    try {
      await (mode === 'replace' ? ws.replaceItems(rows) : ws.appendItems(rows));
      setPendingPrint(undefined);
      navigate(`${ROUTES.barcode}?tab=preview`);
    } catch (error) { notifyError(error); } finally { setPrinting(false); }
  };
  const handlePrintLines = async (linesToPrint: StockCountLine[], hiddenIds: ReadonlySet<number>) => {
    if (linesToPrint.length === 0) return;
    if ((ws.queueSummary()?.rowCount ?? 0) > 0 || hiddenIds.size > 0) {
      setPendingPrint({ lines: linesToPrint, hiddenIds });
      return;
    }
    await sendLinesToQueue(linesToPrint, 'append');
  };

  const stepIndex = () => {
    if (step() === 'sessions') return 1;
    if (step() === 'count') return 2;
    return 3;
  };

  return (
    <div class="min-w-0 space-y-5">
      {/* Page Header */}
      <div class="flex flex-wrap items-start justify-between gap-3">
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
            disabled={isImporting()}
            onClick={() => {
              setShowImport((prev) => !prev);
              setStep('sessions');
            }}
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

      {/* 3-Step Workflow Stepper */}
      <nav
        aria-label={t('localCount.stepsNavLabel')}
        class="grid grid-cols-1 gap-1.5 rounded-lg border bg-muted/50 p-1.5 sm:grid-cols-3"
      >
        <button
          type="button"
          disabled={isImporting()}
          onClick={() => navigateStep('sessions')}
          aria-current={step() === 'sessions' ? 'step' : undefined}
          class={[
            'flex items-center gap-3 rounded-md px-3 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            step() === 'sessions'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          ]}
        >
          <span
            class={[
              'inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
              step() === 'sessions'
                ? 'border-primary bg-primary text-primary-foreground'
                : active()
                  ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-border bg-background text-muted-foreground',
            ]}
          >
            <Show when={active() && step() !== 'sessions'} fallback={'1'}>
              <IconCheck class="size-3.5" />
            </Show>
          </span>
          <span class="min-w-0">
            <span class="block text-xs font-semibold truncate">
              {t('localCount.step1Title')}
            </span>
            <span class="block text-[11px] opacity-80 truncate">
              {t('localCount.step1Desc')}
            </span>
          </span>
        </button>

        <button
          type="button"
          disabled={isImporting()}
          onClick={() => navigateStep('count')}
          aria-current={step() === 'count' ? 'step' : undefined}
          aria-disabled={!active() ? 'true' : undefined}
          class={[
            'flex items-center gap-3 rounded-md px-3 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            step() === 'count'
              ? 'bg-background text-foreground shadow-sm'
              : active()
                ? 'text-muted-foreground hover:text-foreground'
                : 'text-muted-foreground/50 cursor-not-allowed',
          ]}
        >
          <span
            class={[
              'inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
              step() === 'count'
                ? 'border-primary bg-primary text-primary-foreground'
                : active() && stepIndex() > 2
                  ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-border bg-background text-muted-foreground',
            ]}
          >
            <Show when={active() && stepIndex() > 2} fallback={'2'}>
              <IconCheck class="size-3.5" />
            </Show>
          </span>
          <span class="min-w-0">
            <span class="block text-xs font-semibold truncate">
              {t('localCount.step2Title')}
            </span>
            <span class="block text-[11px] opacity-80 truncate">
              {t('localCount.step2Desc')}
            </span>
          </span>
        </button>

        <button
          type="button"
          disabled={isImporting()}
          onClick={() => navigateStep('tracking')}
          aria-current={step() === 'tracking' ? 'step' : undefined}
          aria-disabled={!active() ? 'true' : undefined}
          class={[
            'flex items-center gap-3 rounded-md px-3 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            step() === 'tracking'
              ? 'bg-background text-foreground shadow-sm'
              : active()
                ? 'text-muted-foreground hover:text-foreground'
                : 'text-muted-foreground/50 cursor-not-allowed',
          ]}
        >
          <span
            class={[
              'inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
              step() === 'tracking'
                ? 'border-primary bg-primary text-primary-foreground'
                : active()?.status === 'completed'
                  ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-border bg-background text-muted-foreground',
            ]}
          >
            <Show
              when={active()?.status === 'completed' && step() !== 'tracking'}
              fallback={'3'}
            >
              <IconCheck class="size-3.5" />
            </Show>
          </span>
          <span class="min-w-0">
            <span class="block text-xs font-semibold truncate">
              {t('localCount.step3Title')}
            </span>
            <span class="block text-[11px] opacity-80 truncate">
              {t('localCount.step3Desc')}
            </span>
          </span>
        </button>
      </nav>

      {/* Active Session Strip */}
      <Show when={active()}>
        {(session) => (
          <div class="rounded-lg border bg-card p-3 sm:p-4 space-y-2.5">
            <div class="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-mono text-sm font-semibold text-foreground">
                  {session().warehouse_name}
                </span>
                <Badge
                  variant={
                    session().status === 'verified' || session().status === 'completed' ? 'success' : 'warning'
                  }
                >
                  {t(`localCount.lifecycle_${session().status}`)}
                </Badge>
                <Badge variant="outline" class="font-normal text-[11px]">
                  <Show when={session().locked_by} fallback={t('localCount.readOnly')}>
                    {t('localCount.lockedBy')} {session().locked_by} (
                    {session().is_lock_owner ? t('localCount.owner') : t('localCount.readOnly')})
                  </Show>
                </Badge>
                <span class="text-xs text-muted-foreground tabular-nums">
                  {t('localCount.revision')} {session().revision} ·{' '}
                  {session().source_filename}
                </span>
                <Show when={session().status === 'verified' && session().verified_by}>
                  <span class="text-xs text-muted-foreground">{t('localCount.verifiedMetadata', { user: session().verified_by ?? '', at: session().verified_at ?? '', revision: session().verified_revision ?? '' })}</span>
                </Show>
              </div>

              <div class="flex flex-wrap items-center gap-2 text-xs">
                <span class="inline-flex items-center rounded-md border bg-muted/50 px-2.5 py-1 font-medium text-foreground tabular-nums">
                  {t('localCount.countedLinesCount', {
                    counted: lineMetrics().counted,
                    total: lineMetrics().total,
                  })}
                </span>
                <span class="inline-flex items-center rounded-md border bg-muted/50 px-2.5 py-1 font-medium text-foreground tabular-nums">
                  {t('localCount.totalPhysical', {
                    qty: lineMetrics().physicalTotal,
                  })}
                </span>
                <span class="inline-flex items-center rounded-md border bg-muted/50 px-2.5 py-1 font-medium text-foreground tabular-nums">
                  {t('localCount.readyLinesCount', {
                    ready: lineMetrics().ready,
                    total: lineMetrics().total,
                  })}
                </span>

                <Show when={canDeleteSession(session())}>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    class="h-8 text-xs"
                    disabled={scanInFlight() || deleting()}
                    onClick={() => beginDelete(session())}
                  >
                    {t('localCount.deleteSession')}
                  </Button>
                </Show>
              </div>
            </div>
          </div>
        )}
      </Show>

      {/* Step Content */}
      <Switch>
        <Match when={step() === 'sessions'}>
          <SessionStep
            sessionsData={sessionsData}
            activeSessionId={active()?.id}
            page={page()}
            onPageChange={setPage}
            canWrite={auth.hasPermission('opname:write')}
            showImport={showImport()}
            onToggleImport={setShowImport}
            isImporting={isImporting()}
            onImportSnapshot={handleImportSnapshot}
            onSelectSession={(id) => void handleSelectSession(id)}
          />
        </Match>

        <Match when={step() === 'count' && active()}>
          {(session) => (
            <CountingStep
              session={session()}
              lines={activeLines()}
              canWrite={auth.hasPermission('opname:write')}
              canTakeOver={session().locked_by ? canTakeOver() : auth.hasPermission('opname:write')}
              canReview={auth.hasPermission('opname:review')}
              canPrint={auth.hasPermission(BARCODE_PAGE_GRANT)}
              scanQueue={queuedScans()}
              scanStopped={scanStopped()}
              lastScan={lastScan()?.sessionId === session().id ? lastScan() : null}
              onSaveLastScan={handleSaveLastScan}
              events={events()}
              onSubmitScans={handleSubmitScans}
              onDiscardFailedScan={handleDiscardFailedScan}
              onSaveCount={handleSaveCount}
              onValidationError={(msg) => toast.error(msg, t('localCount.toastErrorTitle'))}
              onTakeover={handleTakeover}
              onToggleBlind={handleToggleBlind}
              onLoadEvents={handleLoadEvents}
              onBackToSessions={() => navigateStep('sessions')}
              onGoToTracking={goToTrackingForLine}
              onPrintLines={handlePrintLines}
            />
          )}
        </Match>

        <Match when={step() === 'tracking' && active()}>
          {(session) => (
            <div class="space-y-4">
              <Show when={session().status === 'active' && session().is_lock_owner && auth.hasPermission('opname:write')}>
                <PreviousResultsImport session={{ ...session(), lines: activeLines() }} token={readToken(session().id)} onRefresh={refreshReconciliation} disabled={trackingInFlight() || lifecycleBusy() || scanQueue().length > 0} />
              </Show>
              <Show when={auth.hasAnyPermission('opname:review', 'opname:self-approve')}><ReferenceReview sessionId={session().id} onIssues={(id, codes) => { if (active()?.id === id) setReferenceIssues({ sessionId: id, codes }); }} /></Show>
              <Show when={auth.hasAnyPermission('opname:review', 'opname:self-approve', 'opname:export', 'opname:replace')}><ExportReadiness session={session()} lines={activeLines()} canWrite={auth.hasPermission('opname:write')} canExport={auth.hasPermission('opname:export')} canReplace={auth.hasPermission('opname:replace')} canReadReadiness={auth.hasAnyPermission('opname:review', 'opname:self-approve', 'opname:export')} onRefresh={refreshReconciliation} selectedLineId={selectedTrackingLineId()} onData={setReadiness} itemTarget={itemTarget()} onApplySuggestion={handleApplySuggestion} /></Show>
            <TrackingStep
              readiness={readiness()}
              onItemTarget={setItemTarget}
              onSaveNotes={handleSaveNotes}
              session={session()}
              lines={activeLines()}
              selectedLineId={selectedTrackingLineId()}
              onSelectLine={setSelectedTrackingLineId}
              canWrite={auth.hasPermission('opname:write')}
              canTakeOver={session().locked_by ? canTakeOver() : auth.hasPermission('opname:write')}
              canReview={!!session().can_review}
              canExport={auth.hasPermission('opname:export')}
              submitBlocked={scanQueue().length > 0 || scanInFlight() || trackingInFlight() || lifecycleBusy()}
              lifecycleBusy={lifecycleBusy()}
              referenceIssueCodes={referenceIssues()?.sessionId === session().id ? referenceIssues()!.codes : EMPTY_REFERENCE_ISSUES}
              onSaveTrackingType={handleSaveTrackingType}
              onSaveTrackingEntries={handleSaveTrackingEntries}
              onSaveExpirationEntries={handleSaveExpirationEntries}
              onSaveExpirationRequired={handleExpirationRequired}
              onSavePendingIssues={handleSavePendingIssues}
              onTakeover={handleTakeover}
              onSubmit={handleSubmit}
              onVerify={handleVerify}
              onReturn={handleReturn}
              onBackToCounting={() => navigateStep('count')}
              onValidationError={(msg) =>
                toast.error(msg, t('localCount.toastErrorTitle'))
              }
            />
            </div>
          )}
        </Match>
      </Switch>

      <AlertDialog
        open={!!deleteTarget()}
        onOpenChange={(open) => {
          if (!open && !deleteInFlight) setDeleteTarget(undefined);
        }}
      >
        <AlertDialogContent class="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <AlertDialogTitle>
            {deleteStage() === 'unfinished'
              ? t('localCount.deleteUnfinishedTitle')
              : t('localCount.deleteConfirmTitle')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {deleteStage() === 'unfinished'
              ? t('localCount.deleteUnfinishedDescription', {
                  warehouse: deleteTarget()?.warehouse ?? '',
                })
              : t('localCount.deleteConfirmDescription', {
                  warehouse: deleteTarget()?.warehouse ?? '',
                })}
          </AlertDialogDescription>
          <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              ref={deleteCancelButton}
              type="button"
              variant="outline"
              size="sm"
              disabled={deleting()}
              onClick={() => setDeleteTarget(undefined)}
            >
              {t('common.cancel')}
            </Button>
            <Show
              when={deleteStage() === 'unfinished'}
              fallback={
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleting() || scanInFlight()}
                  onClick={() => void handleDelete()}
                >
                  {deleting() ? t('common.loading') : t('localCount.deleteSession')}
                </Button>
              }
            >
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setDeleteStage('confirm');
                  deleteCancelButton?.focus();
                }}
              >
                {t('localCount.deleteContinue')}
              </Button>
            </Show>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!pendingPrint()} onOpenChange={(open) => { if (!open && !printing()) setPendingPrint(undefined); }}>
        <AlertDialogContent class="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <AlertDialogTitle>{t('localCount.printReviewTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('localCount.printReviewDescription', { queued: ws.queueSummary()?.rowCount ?? 0 })}
          </AlertDialogDescription>
          <Show when={pendingPrint()}>{(review) => (
            <ul class="mt-3 max-h-48 min-w-0 overflow-y-auto divide-y divide-border border-y border-border text-sm" aria-label={t('localCount.printReviewTitle')}>
              <For each={review().lines}>{(line) => (
                <li class="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-2">
                  <span class="break-all font-mono text-xs font-semibold">{line.item_code}</span>
                  <span class="min-w-0 break-words">{line.item_name}</span>
                  <Show when={review().hiddenIds.has(line.id)}>
                    <span class="text-xs text-muted-foreground">{t('localCount.printOutsideFilter')}</span>
                  </Show>
                </li>
              )}</For>
            </ul>
          )}</Show>
          <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" size="sm" disabled={printing()} onClick={() => setPendingPrint(undefined)}>{t('common.cancel')}</Button>
            <Show when={(ws.queueSummary()?.rowCount ?? 0) > 0}>
              <Button type="button" variant="outline" size="sm" disabled={printing()} onClick={() => { const review = pendingPrint(); if (review) void sendLinesToQueue(review.lines, 'replace'); }}>{t('localCount.printReplaceQueue')}</Button>
            </Show>
            <Button type="button" size="sm" disabled={printing()} onClick={() => { const review = pendingPrint(); if (review) void sendLinesToQueue(review.lines, 'append'); }}>{t('localCount.printAppendQueue')}</Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
