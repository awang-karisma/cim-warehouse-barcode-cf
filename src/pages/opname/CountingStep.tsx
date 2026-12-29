import {
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  For,
  Show,
  type Component,
} from 'solid-js';
import * as v from 'valibot';
import { NonNegativeStockQuantitySchema, validationMessage } from '~/lib/input-validation';
import { DataTable } from '~/components/DataTable';
import {
  IconAlertTriangle,
  IconBarcode,
  IconCamera,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconEye,
  IconEyeOff,
  IconHistory,
  IconLock,
  IconPencil,
  IconPrinter,
  IconSearch,
  IconX,
} from '~/components/icons';
import { CameraScanDialog } from '~/components/scanner/CameraScanDialog';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '~/components/ui/alert-dialog';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card';
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
import { useI18n } from '~/i18n';
import { formatExpirationInput, parseExpirationInput } from '~/lib/expiration-date-input';
import { isoToExpirationDigits, parseGs1 } from '~/lib/gs1';
import { SCAN_BURST_MAX_GAP_MS, createScanBurstTracker, matchBurstItemCode } from '~/lib/scan-burst';
import { stockCodeKey } from '~/lib/stock-quantity';
import type {
  StockCountLine,
  StockCountScanEvent,
  StockCountSessionDetail,
  StockCountSessionHeader,
} from '~/types';
import type { LastScan, LastScanSaveOutcome, LotExpirationChoice, LotExpirationConflict } from './last-scan-save';

export interface CountingStepProps {
  session: StockCountSessionDetail | StockCountSessionHeader;
  lines: StockCountLine[];
  canWrite: boolean;
  canTakeOver: boolean;
  canReview: boolean;
  canPrint: boolean;
  scanQueue: Array<{ code: string; qty: string }>;
  scanStopped: boolean;
  events: StockCountScanEvent[];
  /** Counts the scans; a camera batch also carries each code's Lot/ED, attached once it is counted. */
  onSubmitScans: (scans: Array<{ code: string; qty: string; lot?: string; expiration_date?: string | null }>) => boolean;
  onDiscardFailedScan: () => void;
  onSaveCount: (lineId: number, itemCode: string, qty: string) => Promise<boolean>;
  /** The most recent scan of this session, or null before the first one. */
  lastScan: LastScan | null;
  /** Attaches the card's Lot and ED to that scan, queued behind it. */
  onSaveLastScan: (seq: number, input: { lot: string; expiration_date: string | null; expiration_choice?: LotExpirationChoice }) => Promise<LastScanSaveOutcome>;
  onValidationError: (message: string) => void;
  onTakeover: () => Promise<void>;
  onToggleBlind: () => Promise<void>;
  onLoadEvents: () => Promise<void>;
  onBackToSessions: () => void;
  onGoToTracking: (lineId?: number) => void;
  onPrintLines: (lines: StockCountLine[], hiddenIds: ReadonlySet<number>) => void;
}

export const CountingStep: Component<CountingStepProps> = (props) => {
  const { t } = useI18n();
  // Tailwind's default md breakpoint is 48rem.
  const mobileQuery = typeof window === 'undefined' ? undefined : window.matchMedia('(width < 48rem)');
  const [isMobile, setIsMobile] = createSignal(mobileQuery?.matches ?? false);
  if (mobileQuery) {
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    mobileQuery.addEventListener('change', onChange);
    onCleanup(() => mobileQuery.removeEventListener('change', onChange));
  }

  const [scan, setScan] = createSignal('');
  const [scanQty, setScanQty] = createSignal('1');
  const [cameraOpen, setCameraOpen] = createSignal(false);
  const [filter, setFilter] = createSignal('');
  const [countTab, setCountTab] = createSignal<'all' | 'uncounted' | 'counted'>(
    'all',
  );
  const [editingLineId, setEditingLineId] = createSignal<number | null>(null);
  const [editingQty, setEditingQty] = createSignal('');
  const [savingLineId, setSavingLineId] = createSignal<number | null>(null);
  const [showHistory, setShowHistory] = createSignal(false);
  const [selectedIds, setSelectedIds] = createSignal<Set<number>>(new Set());
  const [lot, setLot] = createSignal('');
  const [expiry, setExpiry] = createSignal('');
  const [cardStatus, setCardStatus] = createSignal<
    { kind: 'saving' | 'saved' } | { kind: 'error'; text: string } | null
  >(null);
  let cardSaveToken = 0;
  /** Set when a scanner burst in Lot/ED discarded unsaved text; cleared by the next edit, save or scan-bar scan. */
  const [lotNotSaved, setLotNotSaved] = createSignal(false);
  const scanBurst = createScanBurstTracker();
  /** The open "Lot already has a different ED" popup, with the save it answers. */
  const [lotConflict, setLotConflict] = createSignal<{
    seq: number;
    code: string;
    itemCode: string;
    itemName: string;
    unit: string;
    lot: string;
    expirationDate: string | null;
    conflict: LotExpirationConflict;
  } | null>(null);
  /** Set when scanner input arrived while the popup was open. */
  const [conflictInputBlocked, setConflictInputBlocked] = createSignal(false);
  /** Timestamp of the last key the popup swallowed, so a scanner's closing Enter is swallowed too. */
  let conflictBlockedKeyAt = Number.NEGATIVE_INFINITY;
  /** Where focus goes when the popup closes: scan input after Keep/Replace, Lot after Cancel. */
  let conflictCloseFocus: 'scan' | 'lot' = 'lot';
  let conflictKeepRef: HTMLButtonElement | undefined;
  let conflictReplaceRef: HTMLButtonElement | undefined;
  let conflictCancelRef: HTMLButtonElement | undefined;
  let qtyInputRef: HTMLInputElement | undefined;
  let scanInputRef: HTMLInputElement | undefined;
  let lotInputRef: HTMLInputElement | undefined;
  let expiryInputRef: HTMLInputElement | undefined;

  // Every new scan starts a fresh card: no Lot/ED carries over, except the
  // Lot/ED a camera batch already queued for that scan. The memos keep the
  // effect from re-running when the same scan only settles.
  const lastScanSeq = createMemo(() => props.lastScan?.seq ?? null);
  const lastScanInitialLot = createMemo(() => props.lastScan?.initialLot ?? '');
  const lastScanInitialExpiry = createMemo(() => props.lastScan?.initialExpirationDate ?? null);
  createEffect(
    () => [lastScanSeq(), lastScanInitialLot(), lastScanInitialExpiry()] as const,
    ([, initialLot, initialExpiry]) => {
      cardSaveToken += 1;
      setLot(initialLot);
      setExpiry(initialExpiry ? formatExpirationInput(isoToExpirationDigits(initialExpiry)) : '');
      setCardStatus(null);
      setLotConflict(null);
    },
  );

  const cardLine = createMemo(() => {
    const last = props.lastScan;
    if (!last) return undefined;
    if (last.lineId !== null) return props.lines.find((line) => line.id === last.lineId);
    return props.lines.find((line) => stockCodeKey(line.item_code) === stockCodeKey(last.code));
  });
  const cardEnabled = () => props.lastScan !== null;

  /** Tab and Shift+Tab cycle only qty → scan → Lot → ED (qty ↔ scan before the first scan). */
  const moveInScanLoop = (from: HTMLInputElement, step: 1 | -1) => {
    const loop = (cardEnabled() ? [qtyInputRef, scanInputRef, lotInputRef, expiryInputRef] : [qtyInputRef, scanInputRef])
      .filter((el): el is HTMLInputElement => !!el && !el.disabled);
    const index = loop.indexOf(from);
    loop[(index + step + loop.length) % loop.length]?.focus();
  };
  const handleLoopTab = (e: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    if (e.key !== 'Tab') return false;
    e.preventDefault();
    moveInScanLoop(e.currentTarget, e.shiftKey ? -1 : 1);
    return true;
  };

  const saveLastScanCard = async () => {
    const last = props.lastScan;
    if (!last) return;
    const parsed = parseExpirationInput(expiry());
    if (!parsed.ok) {
      setCardStatus({ kind: 'error', text: t('localCount.lastScanInvalidDate') });
      return;
    }
    await submitCardSave(last.seq, last.code, { lot: lot().trim(), expiration_date: parsed.date });
  };

  /** Queues a card save; a Lot ED conflict opens the popup instead of a message. */
  const submitCardSave = async (seq: number, code: string, input: { lot: string; expiration_date: string | null; expiration_choice?: LotExpirationChoice }) => {
    scanInputRef?.focus();
    setLotNotSaved(false);
    const token = ++cardSaveToken;
    setCardStatus({ kind: 'saving' });
    const outcome = await props.onSaveLastScan(seq, input);
    if (token !== cardSaveToken) {
      // The card has moved on to a newer scan; report a failure elsewhere.
      if (!outcome.ok) props.onValidationError(t('localCount.lastScanSaveFailed', { code, message: outcome.message }));
      return;
    }
    if (!outcome.ok && outcome.conflict) {
      const line = cardLine();
      setCardStatus(null);
      setConflictInputBlocked(false);
      conflictBlockedKeyAt = Number.NEGATIVE_INFINITY;
      conflictCloseFocus = 'lot';
      setLotConflict({
        seq, code, itemCode: line?.item_code ?? code, itemName: line?.item_name ?? '', unit: line?.unit ?? '',
        lot: input.lot, expirationDate: input.expiration_date, conflict: outcome.conflict,
      });
      return;
    }
    setCardStatus(outcome.ok ? { kind: 'saved' } : { kind: 'error', text: outcome.message });
  };

  /** Keep existing or Replace ED: save again through the queue with the operator's choice. */
  const resolveLotConflict = (choice: LotExpirationChoice) => {
    const open = lotConflict();
    if (!open) return;
    conflictCloseFocus = 'scan';
    setLotConflict(null);
    void submitCardSave(open.seq, open.code, { lot: open.lot, expiration_date: open.expirationDate, expiration_choice: choice });
  };

  /** Cancel: nothing is saved, the typed values stay in the card and focus returns to Lot. */
  const cancelLotConflict = () => {
    if (!lotConflict()) return;
    conflictCloseFocus = 'lot';
    setLotConflict(null);
    setCardStatus({ kind: 'error', text: t('localCount.lastScanConflictCancelled') });
  };

  /**
   * Every key inside the popup lands here. Characters are scanner input (or
   * typing) and are swallowed with a visible error, as is the Enter that ends
   * a scanner burst; nothing reaches the scan input, the card or the queue.
   */
  const handleConflictKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Tab') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelLotConflict();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (e.timeStamp - conflictBlockedKeyAt <= SCAN_BURST_MAX_GAP_MS) {
        conflictBlockedKeyAt = e.timeStamp;
        return;
      }
      if (e.target === conflictReplaceRef) resolveLotConflict('replace');
      else if (e.target === conflictCancelRef) cancelLotConflict();
      else resolveLotConflict('keep');
      return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      conflictBlockedKeyAt = e.timeStamp;
      setConflictInputBlocked(true);
    }
  };

  /** Guards the scan bar and card while the popup is open, in case a key gets past its focus trap. */
  const blockedByConflict = (e?: KeyboardEvent) => {
    if (!lotConflict()) return false;
    e?.preventDefault();
    setConflictInputBlocked(true);
    return true;
  };

  const formatIsoDate = (iso: string | null) => (iso ? formatExpirationInput(isoToExpirationDigits(iso)) : t('localCount.lotConflictNoEd'));

  /** A scanner-speed burst of an item code typed into Lot/ED is a new scan; the unsaved Lot/ED is dropped. */
  const handleScanBurst = (e: KeyboardEvent) => {
    const text = scanBurst.key(e.key, e.timeStamp);
    if (text === null || matchBurstItemCode(text, props.lines.map((line) => line.item_code)) === null) return false;
    e.preventDefault();
    setLot('');
    setExpiry('');
    submitScanCode(text);
    setLotNotSaved(true);
    return true;
  };

  /**
   * A GS1 code read into the scan bar or the Lot field fills the card's Lot
   * (AI 10, else AI 21) and ED (AI 17) and focuses ED, so Enter there saves.
   * Returns false when `text` is not GS1.
   */
  const fillCardFromGs1 = (text: string) => {
    const gs1 = parseGs1(text);
    if (!gs1) return false;
    if (!props.lastScan) {
      setCardStatus({ kind: 'error', text: t('localCount.gs1ScanItemFirst') });
      return true;
    }
    if (!gs1.lot && !gs1.expirationDate) {
      setCardStatus({ kind: 'error', text: t('localCount.gs1NoTrackingData') });
      return true;
    }
    setLot(gs1.lot ?? '');
    setExpiry(gs1.expirationDate ? formatExpirationInput(isoToExpirationDigits(gs1.expirationDate)) : '');
    setCardStatus(null);
    expiryInputRef?.focus();
    return true;
  };

  /** All Lot field keys go through here: scanner bursts first, then GS1 on Enter. */
  const handleLotKeyDown = (e: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    if (blockedByConflict(e)) return;
    if (handleScanBurst(e)) return;
    if (handleLoopTab(e)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (fillCardFromGs1(e.currentTarget.value)) return;
      expiryInputRef?.focus();
    }
  };

  const handleExpiryKeyDown = (e: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    if (blockedByConflict(e)) return;
    if (handleScanBurst(e)) return;
    if (handleLoopTab(e)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      void saveLastScanCard();
    }
  };

  const trackingTypeLabel = (trackingType: StockCountLine['tracking_type']) =>
    trackingType === 'lot' ? 'Lot' : trackingType === 'serial' ? 'Serial' : trackingType === 'none' ? t('localCount.none') : t('localCount.unknown');

  const canMutate = () =>
    props.session.status === 'active' &&
    props.session.is_lock_owner &&
    props.canWrite;

  const countStats = createMemo(() => {
    let counted = 0;
    let uncounted = 0;
    for (const line of props.lines) {
      if (line.counted_qty !== null) counted += 1;
      else uncounted += 1;
    }
    return { total: props.lines.length, counted, uncounted };
  });

  const filteredLines = createMemo(() => {
    const q = filter().trim().toUpperCase();
    const tab = countTab();
    return props.lines.filter((line) => {
      if (tab === 'uncounted' && line.counted_qty !== null) return false;
      if (tab === 'counted' && line.counted_qty === null) return false;
      if (!q) return true;
      return `${line.item_code} ${line.item_name}`.toUpperCase().includes(q);
    });
  });

  createEffect(
    () => props.session.id,
    () => {
      setSelectedIds(new Set<number>());
    },
  );

  const selectedLines = createMemo(() => {
    const ids = selectedIds();
    return props.lines.filter((line) => ids.has(line.id));
  });
  const hiddenSelectedIds = createMemo(() => {
    const visible = new Set(filteredLines().map((line) => line.id));
    return new Set(selectedLines().filter((line) => !visible.has(line.id)).map((line) => line.id));
  });

  const isAllFilteredSelected = createMemo(() => {
    const visible = filteredLines();
    const ids = selectedIds();
    return visible.length > 0 && visible.every((line) => ids.has(line.id));
  });

  const toggleLineSelection = (lineId: number, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(lineId);
      else next.delete(lineId);
      return next;
    });
  };

  const toggleSelectAllFiltered = (checked: boolean) => {
    const visible = filteredLines();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const line of visible) {
        if (checked) next.add(line.id);
        else next.delete(line.id);
      }
      return next;
    });
  };

  const submitScanCode = (code: string) => {
    if (blockedByConflict()) return;
    const ok = props.onSubmitScans([{ code, qty: scanQty() }]);
    if (ok) {
      setScan('');
      setScanQty('1');
      scanInputRef?.focus();
    } else {
      qtyInputRef?.focus();
      qtyInputRef?.select();
    }
  };
  const submitScanBar = () => {
    if (blockedByConflict()) return;
    setLotNotSaved(false);
    if (fillCardFromGs1(scan())) {
      setScan('');
      if (!props.lastScan) scanInputRef?.focus();
      return;
    }
    submitScanCode(scan());
  };

  const startEditingLine = (line: StockCountLine) => {
    setEditingLineId(line.id);
    setEditingQty(line.counted_qty ?? '0');
  };

  const cancelEditingLine = () => {
    setEditingLineId(null);
    setEditingQty('');
  };

  const commitEditingLine = async (line: StockCountLine) => {
    if (savingLineId() === line.id) return;
    const validationError = validationMessage(v.safeParse(NonNegativeStockQuantitySchema, editingQty()));
    if (validationError) {
      props.onValidationError(validationError);
      return;
    }
    setSavingLineId(line.id);
    try {
      const ok = await props.onSaveCount(line.id, line.item_code, editingQty());
      if (ok) {
        setEditingLineId(null);
      }
    } finally {
      setSavingLineId(null);
    }
  };
  const editingQtyValid = () => !validationMessage(v.safeParse(NonNegativeStockQuantitySchema, editingQty()));

  const toggleHistoryPanel = async () => {
    if (!showHistory()) {
      await props.onLoadEvents();
      setShowHistory(true);
    } else {
      setShowHistory(false);
    }
  };

  const trackingBadgeVariant = (trackingType: StockCountLine['tracking_type']) => {
    if (trackingType === 'lot' || trackingType === 'serial') return 'default';
    if (trackingType === 'none') return 'secondary';
    return 'outline';
  };

  return (
    <div class="space-y-4">
      {/* Inline Actionable Notice: Read-Only Lock */}
      <Show when={props.session.status === 'active' && !props.session.is_lock_owner}>
        <div
          id="opname-lock-notice"
          role="alert"
          class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-100"
        >
          <span class="flex items-center gap-2">
            <IconAlertTriangle class="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              {props.session.locked_by ? t('localCount.readOnlyNotice', { user: props.session.locked_by }) : t('localCount.lockReleased')}
            </span>
          </span>
          <Show when={props.canTakeOver}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="h-8 gap-1.5 border-amber-500/50 bg-background text-xs text-foreground hover:bg-amber-100 dark:hover:bg-amber-900/50"
              onClick={() => void props.onTakeover()}
            >
              <IconLock class="size-3.5" />
              <span>{props.session.locked_by ? t('localCount.takeover') : t('localCount.acquireLock')}</span>
            </Button>
          </Show>
        </div>
      </Show>

      {/* Scan & Quick Actions Card */}
      <Card id="opname-count-card">
        <CardHeader class="flex flex-wrap flex-row items-center justify-between gap-2 p-4 pb-3">
          <CardTitle class="text-sm font-semibold">
            {t('localCount.step2Title')}
          </CardTitle>
          <div class="flex flex-wrap items-center gap-2">
            <Show when={canMutate() && props.canReview}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-8 gap-1.5 text-xs"
                onClick={() => void props.onToggleBlind()}
              >
                <Show
                  when={props.session.blind_mode}
                  fallback={<IconEyeOff class="size-3.5" />}
                >
                  <IconEye class="size-3.5" />
                </Show>
                <span>
                  {props.session.blind_mode
                    ? t('localCount.showExpected')
                    : t('localCount.hideExpected')}
                </span>
              </Button>
            </Show>
            <Button
              type="button"
              variant={showHistory() ? 'secondary' : 'outline'}
              size="sm"
              class="h-8 gap-1.5 text-xs"
              onClick={() => void toggleHistoryPanel()}
            >
              <IconHistory class="size-3.5" />
              <span>
                {showHistory()
                  ? t('localCount.hideHistory')
                  : t('localCount.history')}
              </span>
            </Button>
            <Show when={props.canPrint}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-8 gap-1.5 text-xs tabular-nums"
                disabled={selectedLines().length === 0 && filteredLines().length === 0}
                onClick={() =>
                  props.onPrintLines(
                    selectedLines().length > 0
                      ? selectedLines()
                      : filteredLines(),
                    hiddenSelectedIds(),
                  )
                }
              >
                <IconPrinter class="size-3.5" />
                <span>
                  {selectedLines().length > 0
                    ? t('localCount.printSelectedItems', {
                        count: selectedLines().length,
                      })
                    : t('localCount.printItems')}
                </span>
                <Show when={hiddenSelectedIds().size > 0}>
                  <span class="text-muted-foreground">{t('localCount.printHiddenCount', { count: hiddenSelectedIds().size })}</span>
                </Show>
              </Button>
            </Show>
          </div>
        </CardHeader>

        <CardContent class="p-4 pt-0 space-y-3">
          <div id="opname-scan-bar" class="sticky top-0 z-20 -mx-4 space-y-2 border-b bg-card px-4 py-2 shadow-sm">
            {/* Barcode Scan Bar */}
            <Show when={canMutate()}>
              <div class="space-y-2">
              <div class="flex items-center gap-2">
                <div class="flex min-w-0 flex-1 items-center gap-2">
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
                      if (blockedByConflict(e)) return;
                      if (handleLoopTab(e)) return;
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (!scanQty().trim()) setScanQty('1');
                        scanInputRef?.focus();
                      }
                    }}
                    class="h-10 w-16 shrink-0 rounded-md border border-input bg-background px-2 text-center text-sm font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:w-20"
                  />
                  <div class="relative flex min-w-0 flex-1 items-center">
                    <IconBarcode class="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
                    <input
                      ref={scanInputRef}
                      class="h-10 sm:h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      autofocus
                      disabled={props.scanStopped}
                      value={scan()}
                      onInput={(e) => setScan(e.currentTarget.value)}
                      onKeyDown={(e) => {
                        if (blockedByConflict(e)) return;
                        if (handleLoopTab(e)) return;
                        if (e.key === '*' && !scan().trim()) {
                          e.preventDefault();
                          qtyInputRef?.focus();
                          qtyInputRef?.select();
                        } else if (e.key === 'Enter') {
                          submitScanBar();
                        }
                      }}
                      placeholder={t('localCount.scan')}
                    />
                  </div>
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    class="h-10 w-10 sm:h-9 sm:w-9 shrink-0"
                    disabled={props.scanStopped}
                    title={t('localCount.cameraScan')}
                    aria-label={t('localCount.cameraScan')}
                    onClick={() => setCameraOpen(true)}
                  >
                    <IconCamera class="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    class="h-10 shrink-0 px-2 text-xs sm:h-9 sm:px-3"
                    disabled={props.scanStopped || !scan().trim()}
                    onClick={submitScanBar}
                  >
                    {t('localCount.count')}
                  </Button>
                </div>
              </div>
              {/* Last Scan card: always reserved so the layout never moves */}
              <section
                id="opname-last-scan"
                aria-label={t('localCount.lastScanTitle')}
                class="min-h-[7.5rem] space-y-2 rounded-md border bg-background p-2.5"
              >
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <Show
                    when={props.lastScan}
                    fallback={<p class="text-xs text-muted-foreground">{t('localCount.lastScanEmpty')}</p>}
                  >
                    {(last) => (
                      <div class="min-w-0 space-y-0.5">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t('localCount.lastScanTitle')}</span>
                          <span data-testid="last-scan-code" class="font-mono text-xs font-semibold break-all">{cardLine()?.item_code ?? last().code}</span>
                          <Show when={cardLine()}>
                            {(line) => (
                              <>
                                <Badge variant={trackingBadgeVariant(line().tracking_type)} class="text-[11px]">{trackingTypeLabel(line().tracking_type)}</Badge>
                                <Show when={line().expiration_required}>
                                  <Badge variant="outline" class="text-[11px]">{t('localCount.lastScanEdRequired')}</Badge>
                                </Show>
                              </>
                            )}
                          </Show>
                        </div>
                        <div class="truncate text-xs">{cardLine()?.item_name ?? ''}</div>
                        <div class="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                          <span>{t('localCount.lastScanQty')}: <strong data-testid="last-scan-qty" class="font-mono text-foreground">+{last().qty}</strong></span>
                          <Show when={cardLine()}>
                            {(line) => (
                              <span data-testid="last-scan-running">{t('localCount.lastScanCounted')}: <strong class="font-mono text-foreground">{line().counted_qty ?? '—'} {line().unit}</strong></span>
                            )}
                          </Show>
                        </div>
                      </div>
                    )}
                  </Show>
                  <Show when={cardLine()}>
                    {(line) => (
                      <Button type="button" variant="ghost" size="sm" class="h-7 gap-1 text-xs" onClick={() => props.onGoToTracking(line().id)}>
                        <span>{t('localCount.step3Title')}</span>
                        <IconChevronRight class="size-3.5" />
                      </Button>
                    )}
                  </Show>
                </div>
                <div class="flex flex-wrap items-end gap-2">
                  <label class="min-w-0 flex-1 space-y-1 text-xs">
                    <span class="text-muted-foreground">{t('localCount.lastScanLot')}</span>
                    <input
                      ref={lotInputRef}
                      id="opname-last-scan-lot"
                      aria-label={t('localCount.lastScanLot')}
                      class="h-9 w-full rounded-md border border-input bg-background px-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                      autocomplete="off"
                      disabled={!cardEnabled()}
                      value={lot()}
                      onFocus={() => scanBurst.reset()}
                      onInput={(e) => {
                        setLotNotSaved(false);
                        setLot(e.currentTarget.value);
                      }}
                      onKeyDown={handleLotKeyDown}
                    />
                  </label>
                  <label class="w-36 shrink-0 space-y-1 text-xs">
                    <span class="text-muted-foreground">{t('localCount.lastScanExpiration')}</span>
                    <input
                      ref={expiryInputRef}
                      id="opname-last-scan-ed"
                      aria-label={t('localCount.lastScanExpiration')}
                      type="text"
                      inputmode="numeric"
                      autocomplete="off"
                      placeholder="dd/mm/yyyy"
                      class="h-9 w-full rounded-md border border-input bg-background px-2 font-mono text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={!cardEnabled()}
                      value={expiry()}
                      onFocus={() => scanBurst.reset()}
                      onInput={(e) => {
                        setLotNotSaved(false);
                        const masked = formatExpirationInput(e.currentTarget.value);
                        e.currentTarget.value = masked;
                        setExpiry(masked);
                      }}
                      onKeyDown={handleExpiryKeyDown}
                    />
                  </label>
                </div>
                <p
                  role={cardStatus()?.kind === 'error' ? 'alert' : 'status'}
                  class={['min-h-4 text-xs', cardStatus()?.kind === 'error' ? 'text-red-700 dark:text-red-300' : 'text-muted-foreground']}
                >
                  {(() => {
                    const status = cardStatus();
                    if (!status && lotNotSaved()) return t('localCount.lastScanLotNotSaved');
                    if (!status) return cardEnabled() ? t('localCount.lastScanHelp') : '';
                    if (status.kind === 'error') return status.text;
                    return status.kind === 'saving' ? t('localCount.lastScanSaving') : t('localCount.lastScanSaved');
                  })()}
                </p>
              </section>

              <Show when={props.scanQueue.length > 0}>
                <p class="truncate text-xs text-muted-foreground font-mono tabular-nums">
                  {t('localCount.queued')}:{' '}
                  {props.scanQueue
                    .map((item) =>
                      item.qty === '1'
                        ? item.code
                        : `${item.qty}×${item.code}`,
                    )
                    .join(', ')}
                </p>
              </Show>

              {/* Inline Actionable Blocker for Stopped Scan Queue */}
              <Show when={props.scanStopped}>
                <div
                  role="alert"
                  class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-500/40 bg-red-50 px-3 py-2 text-xs text-red-950 dark:border-red-500/40 dark:bg-red-950/70 dark:text-red-100"
                >
                  <span class="flex items-center gap-1.5">
                    <IconAlertTriangle class="size-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span>{t('localCount.checkFailed')}</span>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-7 border-red-500/40 bg-background text-xs text-foreground hover:bg-red-100 dark:hover:bg-red-900/50"
                    onClick={props.onDiscardFailedScan}
                  >
                    {t('localCount.discard')}
                  </Button>
                </div>
              </Show>
              </div>
            </Show>
            <div class="relative flex flex-1 sm:max-w-xs items-center">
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
          </div>

          {/* Toggleable Recent Scan History */}
          <Show when={showHistory()}>
            <div id="opname-scan-history" class="rounded-lg border bg-muted/20 p-3 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t('localCount.recent')}
                </h3>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  class="h-7 text-xs"
                  onClick={() => void props.onLoadEvents()}
                >
                  {t('common.refresh')}
                </Button>
              </div>
              <Show
                when={props.events.length > 0}
                fallback={
                  <p class="py-3 text-center text-xs text-muted-foreground">
                    {t('localCount.noScanEvents')}
                  </p>
                }
              >
                <div class="max-h-56 overflow-y-auto divide-y">
                  <For each={props.events}>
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
              </Show>
            </div>
          </Show>

          {/* Count Status Pills */}
          <div class="inline-flex rounded-lg border bg-muted/50 p-1">
              <button
                type="button"
                onClick={() => setCountTab('all')}
                class={[
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-all tabular-nums',
                  countTab() === 'all'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                ]}
              >
                {t('localCount.lineFilterAll', { count: countStats().total })}
              </button>
              <button
                type="button"
                onClick={() => setCountTab('uncounted')}
                class={[
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-all tabular-nums',
                  countTab() === 'uncounted'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                ]}
              >
                {t('localCount.lineFilterUncounted', {
                  count: countStats().uncounted,
                })}
              </button>
              <button
                type="button"
                onClick={() => setCountTab('counted')}
                class={[
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-all tabular-nums',
                  countTab() === 'counted'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                ]}
              >
                {t('localCount.lineFilterCounted', {
                  count: countStats().counted,
                })}
              </button>
          </div>

          {/* Lines List */}
          <Show
            when={filteredLines().length > 0}
            fallback={
              <p class="py-8 text-center text-xs text-muted-foreground">
                {t('localCount.noMatchingLines')}
              </p>
            }
          >
            <Show
              when={!isMobile()}
              fallback={
            <div class="space-y-2.5">
              <Show when={props.canPrint}>
                <label class="flex items-center gap-2 px-1 py-1 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAllFilteredSelected()}
                    onChange={(e) =>
                      toggleSelectAllFiltered(e.currentTarget.checked)
                    }
                    aria-label={t('localCount.selectAllItems')}
                    class="rounded border-border text-primary cursor-pointer"
                  />
                  <span>{t('localCount.selectAllItems')}</span>
                </label>
              </Show>
              <For each={filteredLines()} keyed={(line) => line.id}>
                {(line) => {
                  const isEditing = () => editingLineId() === line().id;
                  return (
                    <div class="rounded-lg border bg-card p-3 space-y-2.5">
                      <div class="flex items-start justify-between gap-2">
                        <div class="flex items-start gap-2.5 min-w-0">
                          <Show when={props.canPrint}>
                            <input
                              type="checkbox"
                              checked={selectedIds().has(line().id)}
                              onChange={(e) =>
                                toggleLineSelection(
                                  line().id,
                                  e.currentTarget.checked,
                                )
                              }
                              aria-label={t('localCount.selectItem', {
                                code: line().item_code,
                              })}
                              class="mt-0.5 rounded border-border text-primary cursor-pointer shrink-0"
                            />
                          </Show>
                          <div class="min-w-0 space-y-0.5">
                            <div class="font-mono text-xs font-semibold text-foreground break-all">
                              {line().item_code}
                            </div>
                            <div class="text-xs text-foreground break-words">
                              {line().item_name}
                            </div>
                          </div>
                        </div>
                        <Badge
                          variant={trackingBadgeVariant(line().tracking_type)}
                          class="text-[11px] shrink-0"
                        >
                          {line().tracking_type}
                        </Badge>
                      </div>

                      <div class="flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                        <span>{t('localCount.colPhysical')}</span>
                        <div class="flex items-center justify-end gap-1">
                          <Show when={isEditing()} fallback={
                            <>
                              <strong class="text-foreground font-mono">{line().counted_qty ?? '—'} {line().unit}</strong>
                              <Show when={canMutate()}>
                                <Button type="button" variant="ghost" size="sm" class="h-8 w-8 p-0" aria-label={t('localCount.editCount')} title={t('localCount.editCount')} onClick={() => startEditingLine(line())}>
                                  <IconPencil class="size-3.5" />
                                </Button>
                              </Show>
                            </>
                          }>
                            <input type="text" inputmode="decimal" autofocus aria-label={t('localCount.colPhysical')} class="h-8 w-24 rounded-md border border-input bg-background px-2 text-right text-xs font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={editingQty()} onInput={(e) => setEditingQty(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') void commitEditingLine(line()); else if (e.key === 'Escape') cancelEditingLine(); }} />
                            <Button type="button" size="sm" class="h-8 w-8 p-0" aria-label={t('common.save')} disabled={savingLineId() === line().id || !editingQtyValid()} onClick={() => void commitEditingLine(line())}><IconCheck class="size-3.5" /></Button>
                            <Button type="button" variant="ghost" size="sm" class="h-8 w-8 p-0" aria-label={t('common.cancel')} onClick={cancelEditingLine}><IconX class="size-3.5" /></Button>
                          </Show>
                        </div>
                      </div>
                      <Show when={line().expected_qty !== null}>
                        <div class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                          <span>{t('localCount.colExpected')}: {line().expected_qty}</span>
                          <span>{t('localCount.colVariance')}: {line().variance ?? '—'}</span>
                        </div>
                      </Show>

                      <div class="flex items-center justify-end pt-1 border-t">
                        <Button type="button" variant="ghost" size="sm" class="h-8 gap-1 text-xs" onClick={() => props.onGoToTracking(line().id)}>
                          <span>{t('localCount.step3Title')}</span>
                          <IconChevronRight class="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
              }
            >

            {/* Desktop DataTable (>= md) */}
            <div>
              <DataTable>
                <TableHeader>
                  <TableRow>
                    <Show when={props.canPrint}>
                      <TableHead class="w-10 text-center">
                        <input
                          type="checkbox"
                          checked={isAllFilteredSelected()}
                          onChange={(e) =>
                            toggleSelectAllFiltered(e.currentTarget.checked)
                          }
                          aria-label={t('localCount.selectAllItems')}
                          class="rounded border-border text-primary cursor-pointer"
                        />
                      </TableHead>
                    </Show>
                    <TableHead class="w-36">{t('localCount.colCode')}</TableHead>
                    <TableHead>{t('localCount.colName')}</TableHead>
                    <TableHead class="w-48 text-right">
                      {t('localCount.colPhysical')}
                    </TableHead>
                    <TableHead class="text-right">
                      {t('localCount.colExpected')}
                    </TableHead>
                    <TableHead class="text-right">
                      {t('localCount.colVariance')}
                    </TableHead>
                    <TableHead>{t('localCount.colTracking')}</TableHead>
                    <TableHead class="text-right">
                      {t('common.action')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <For each={filteredLines()} keyed={(line) => line.id}>
                    {(line) => {
                      const isEditing = () => editingLineId() === line().id;
                      return (
                        <TableRow>
                          <Show when={props.canPrint}>
                            <TableCell class="text-center">
                              <input
                                type="checkbox"
                                checked={selectedIds().has(line().id)}
                                onChange={(e) =>
                                  toggleLineSelection(
                                    line().id,
                                    e.currentTarget.checked,
                                  )
                                }
                                aria-label={t('localCount.selectItem', {
                                  code: line().item_code,
                                })}
                                class="rounded border-border text-primary cursor-pointer"
                              />
                            </TableCell>
                          </Show>
                          <TableCell class="font-mono text-xs font-semibold">
                            {line().item_code}
                          </TableCell>
                          <TableCell class="text-xs">
                            {line().item_name}
                          </TableCell>
                          <TableCell class="text-right font-mono text-xs tabular-nums">
                            <Show
                              when={isEditing()}
                              fallback={
                                <div class="inline-flex h-8 items-center justify-end gap-1">
                                  <span class={line().counted_qty === null ? 'text-muted-foreground' : 'font-semibold text-foreground'}>{line().counted_qty ?? '—'} {line().unit}</span>
                                  <Show when={canMutate()}>
                                    <Button type="button" variant="ghost" size="sm" class="h-8 w-8 p-0" aria-label={t('localCount.editCount')} title={t('localCount.editCount')} onClick={() => startEditingLine(line())}><IconPencil class="size-3.5" /></Button>
                                  </Show>
                                </div>
                              }
                            >
                              <div class="inline-flex items-center justify-end gap-1.5">
                                <input
                                  type="text"
                                  inputmode="decimal"
                                  aria-label={t('localCount.colPhysical')}
                                  autofocus
                                  class="h-8 w-24 rounded-md border border-input bg-background px-2 text-right text-xs font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  value={editingQty()}
                                  onInput={(e) =>
                                    setEditingQty(e.currentTarget.value)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      void commitEditingLine(line());
                                    } else if (e.key === 'Escape') {
                                      cancelEditingLine();
                                    }
                                  }}
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  class="h-8 px-2 text-xs"
                                  aria-label={t('common.save')}
                                  disabled={savingLineId() === line().id || !editingQtyValid()}
                                  onClick={() => void commitEditingLine(line())}
                                >
                                  <IconCheck class="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  class="h-8 px-2 text-xs"
                                  aria-label={t('common.cancel')}
                                  onClick={cancelEditingLine}
                                >
                                  <IconX class="size-3.5" />
                                </Button>
                              </div>
                            </Show>
                          </TableCell>
                          <TableCell class="text-right font-mono text-xs tabular-nums text-muted-foreground">
                            {line().expected_qty ?? '—'}
                          </TableCell>
                          <TableCell class="text-right font-mono text-xs tabular-nums text-muted-foreground">
                            {line().variance ?? '—'}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={trackingBadgeVariant(
                                line().tracking_type,
                              )}
                              class="text-[11px]"
                            >
                              {line().tracking_type}
                            </Badge>
                          </TableCell>
                          <TableCell class="text-right">
                            <div class="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                class="h-8 gap-1 text-xs"
                                onClick={() => props.onGoToTracking(line().id)}
                              >
                                <span>{t('localCount.step3Title')}</span>
                                <IconChevronRight class="size-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    }}
                  </For>
                </TableBody>
              </DataTable>
            </div>
            </Show>
          </Show>
        </CardContent>
      </Card>

      {/* Step Footer Navigation */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-9 gap-1.5 text-xs"
          onClick={props.onBackToSessions}
        >
          <IconChevronLeft class="size-4" />
          <span>{t('localCount.stepChangeSession')}</span>
        </Button>

        <Button
          type="button"
          size="sm"
          class="h-9 gap-1.5 text-xs"
          onClick={() => props.onGoToTracking()}
        >
          <span>{t('localCount.stepContinueToTracking')}</span>
          <IconChevronRight class="size-4" />
        </Button>
      </div>

      <Show when={cameraOpen() && props.session.id} keyed>
        {(sessionId) => (
          <CameraScanDialog
            onClose={() => setCameraOpen(false)}
            onFinish={(scans) => sessionId === props.session.id && canMutate() && props.onSubmitScans(scans)}
          />
        )}
      </Show>

      {/* A Lot that already has a different ED: ask before saving. */}
      <AlertDialog open={lotConflict() !== null} onOpenChange={(open) => { if (!open) cancelLotConflict(); }}>
        <AlertDialogContent
          id="opname-lot-conflict"
          class="max-h-[calc(100dvh-2rem)] overflow-y-auto"
          onKeyDown={handleConflictKeyDown}
          onOpenAutoFocus={(e: Event) => {
            e.preventDefault();
            conflictKeepRef?.focus();
          }}
          onCloseAutoFocus={(e: Event) => {
            e.preventDefault();
            (conflictCloseFocus === 'scan' ? scanInputRef : lotInputRef)?.focus();
          }}
        >
          <Show when={lotConflict()}>
            {(open) => (
              <>
                <AlertDialogTitle>{t('localCount.lotConflictTitle')}</AlertDialogTitle>
                <AlertDialogDescription>{t('localCount.lotConflictDescription')}</AlertDialogDescription>
                <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
                  <dt class="text-muted-foreground">{t('localCount.lotConflictItem')}</dt>
                  <dd class="min-w-0">
                    <span data-testid="lot-conflict-item-code" class="font-mono font-semibold break-all">{open().itemCode}</span>
                    <span data-testid="lot-conflict-item-name" class="ml-2">{open().itemName}</span>
                  </dd>
                  <dt class="text-muted-foreground">{t('localCount.lotConflictLot')}</dt>
                  <dd data-testid="lot-conflict-lot" class="font-mono break-all">{open().conflict.identifier}</dd>
                  <dt class="text-muted-foreground">{t('localCount.lotConflictExisting')}</dt>
                  <dd>
                    <span data-testid="lot-conflict-existing" class="font-mono tabular-nums">{formatIsoDate(open().conflict.existing_expiration_date)}</span>
                    <span data-testid="lot-conflict-units" class="ml-2 text-muted-foreground tabular-nums">
                      {t('localCount.lotConflictExistingUnits', { qty: open().conflict.existing_quantity, unit: open().unit })}
                    </span>
                  </dd>
                  <dt class="text-muted-foreground">{t('localCount.lotConflictNew')}</dt>
                  <dd data-testid="lot-conflict-new" class="font-mono font-semibold tabular-nums">{formatIsoDate(open().conflict.expiration_date)}</dd>
                </dl>
                <p class="text-xs text-muted-foreground">
                  {t('localCount.lotConflictReplaceHelp', { qty: open().conflict.existing_quantity, unit: open().unit })} {t('localCount.lotConflictKeys')}
                </p>
                <p role="alert" class="min-h-4 text-xs font-medium text-red-700 dark:text-red-300">
                  {conflictInputBlocked() ? t('localCount.lotConflictScannerBlocked') : ''}
                </p>
                <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <Button ref={conflictCancelRef} type="button" variant="outline" size="sm" onClick={cancelLotConflict}>
                    {t('common.cancel')}
                  </Button>
                  <Button ref={conflictReplaceRef} type="button" variant="outline" size="sm" onClick={() => resolveLotConflict('replace')}>
                    {t('localCount.lotConflictReplace')}
                  </Button>
                  <Button ref={conflictKeepRef} type="button" size="sm" onClick={() => resolveLotConflict('keep')}>
                    {t('localCount.lotConflictKeep')}
                  </Button>
                </div>
              </>
            )}
          </Show>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
