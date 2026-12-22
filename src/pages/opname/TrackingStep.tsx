import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Show,
  type Component,
} from 'solid-js';
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronLeft,
  IconDownload,
  IconLock,
  IconPackage,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconX,
} from '~/components/icons';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '~/components/ui/card';
import { useI18n } from '~/i18n';
import { formatStockQuantity, parseStockQuantity } from '~/lib/stock-quantity';
import type {
  StockCountLine,
  StockCountSessionDetail,
  StockCountSessionHeader,
  TrackingType,
} from '~/types';
import {
  getLineReadiness,
  parsePairLines,
  type LineReadinessStatus,
} from './opname-utils';

export interface TrackingStepProps {
  session: StockCountSessionDetail | StockCountSessionHeader;
  lines: StockCountLine[];
  selectedLineId: number | null;
  onSelectLine: (id: number | null) => void;
  canWrite: boolean;
  canTakeOver: boolean;
  canReview: boolean;
  canExport: boolean;
  isExporting: boolean;
  onSaveTrackingType: (
    line: StockCountLine,
    trackingType: Exclude<TrackingType, 'unknown'>,
  ) => Promise<void>;
  onSaveTrackingEntries: (
    line: StockCountLine,
    entries: Array<{ identifier: string; quantity: string }>,
  ) => Promise<boolean>;
  onSavePendingIssues: (
    line: StockCountLine,
    issues: Array<{ reference: string; quantity: string }>,
  ) => Promise<boolean>;
  onTakeover: () => Promise<void>;
  onComplete: () => Promise<void>;
  onReopen: () => Promise<void>;
  onDownloadExport: () => Promise<void>;
  onBackToCounting: () => void;
  onValidationError: (message: string) => void;
}

type DraftEntry = { identifier: string; quantity: string };
type DraftIssue = {
  reference: string;
  quantity: string;
  approved_by?: string;
  approved_at?: string;
};

const LineTrackingEditor: Component<{
  line: StockCountLine;
  session: StockCountSessionDetail | StockCountSessionHeader;
  canWrite: boolean;
  canReview: boolean;
  onSaveTrackingType: (
    line: StockCountLine,
    trackingType: Exclude<TrackingType, 'unknown'>,
  ) => Promise<void>;
  onSaveTrackingEntries: (
    line: StockCountLine,
    entries: Array<{ identifier: string; quantity: string }>,
  ) => Promise<boolean>;
  onSavePendingIssues: (
    line: StockCountLine,
    issues: Array<{ reference: string; quantity: string }>,
  ) => Promise<boolean>;
  onValidationError: (message: string) => void;
}> = (props) => {
  const { t } = useI18n();

  const [entryDrafts, setEntryDrafts] = createSignal<DraftEntry[]>([]);
  const [newEntryId, setNewEntryId] = createSignal('');
  const [newEntryQty, setNewEntryQty] = createSignal('1');
  const [entriesBulkMode, setEntriesBulkMode] = createSignal(false);
  const [entriesBulkText, setEntriesBulkText] = createSignal('');
  const [entriesDirty, setEntriesDirty] = createSignal(false);
  const [savingEntries, setSavingEntries] = createSignal(false);

  const [issueDrafts, setIssueDrafts] = createSignal<DraftIssue[]>([]);
  const [newIssueRef, setNewIssueRef] = createSignal('');
  const [newIssueQty, setNewIssueQty] = createSignal('1');
  const [issuesBulkMode, setIssuesBulkMode] = createSignal(false);
  const [issuesBulkText, setIssuesBulkText] = createSignal('');
  const [issuesDirty, setIssuesDirty] = createSignal(false);
  const [savingIssues, setSavingIssues] = createSignal(false);

  createEffect(
    () => props.line,
    (line) => {
      const nextEntries = (line.tracking_entries ?? []).map((e) => ({
        identifier: e.identifier,
        quantity: e.quantity,
      }));
      setEntryDrafts(nextEntries);
      setEntriesBulkText(
        nextEntries.map((e) => `${e.identifier},${e.quantity}`).join('\n'),
      );
      setEntriesDirty(false);
      setNewEntryId('');
      setNewEntryQty('1');

      const nextIssues = (line.pending_issues ?? []).map((e) => ({
        reference: e.reference,
        quantity: e.quantity,
        approved_by: e.approved_by,
        approved_at: e.approved_at,
      }));
      setIssueDrafts(nextIssues);
      setIssuesBulkText(
        nextIssues.map((e) => `${e.reference},${e.quantity}`).join('\n'),
      );
      setIssuesDirty(false);
      setNewIssueRef('');
      setNewIssueQty('1');
    },
  );

  const canEditLine = () =>
    props.session.status === 'active' &&
    props.session.is_lock_owner &&
    props.canWrite;

  const canEditPending = () =>
    props.session.status === 'active' &&
    props.session.is_lock_owner &&
    props.canReview &&
    props.line.counted_qty !== null &&
    (props.line.tracking_type === 'lot' ||
      props.line.tracking_type === 'serial');

  const readiness = createMemo(() => getLineReadiness(props.line));

  const draftAllocation = createMemo(() => {
    let assignedMicros = 0n;
    for (const entry of entryDrafts()) {
      try {
        assignedMicros += parseStockQuantity(entry.quantity);
      } catch {
        // ignore invalid draft entry
      }
    }
    let physicalMicros = 0n;
    let hasPhysical = false;
    if (props.line.counted_qty !== null) {
      try {
        physicalMicros = parseStockQuantity(props.line.counted_qty);
        hasPhysical = true;
      } catch {
        // ignore
      }
    }
    const diffMicros = hasPhysical ? physicalMicros - assignedMicros : 0n;
    return {
      assigned: formatStockQuantity(assignedMicros),
      physical: hasPhysical ? formatStockQuantity(physicalMicros) : '—',
      hasPhysical,
      matched: hasPhysical && diffMicros === 0n,
      remaining:
        diffMicros > 0n
          ? formatStockQuantity(diffMicros)
          : diffMicros < 0n
            ? formatStockQuantity(-diffMicros)
            : '0',
      overAllocated: diffMicros < 0n,
    };
  });

  const addDraftEntry = () => {
    const id = newEntryId().trim();
    const rawQty =
      props.line.tracking_type === 'serial' ? '1' : newEntryQty().trim() || '1';
    if (!id) {
      props.onValidationError(t('localCount.pairFormat'));
      return;
    }
    try {
      const parsed = parseStockQuantity(rawQty);
      if (parsed <= 0n) {
        props.onValidationError(t('localCount.requestFailed'));
        return;
      }
      const next = [
        ...entryDrafts(),
        { identifier: id, quantity: formatStockQuantity(parsed) },
      ];
      setEntryDrafts(next);
      setEntriesBulkText(
        next.map((e) => `${e.identifier},${e.quantity}`).join('\n'),
      );
      setEntriesDirty(true);
      setNewEntryId('');
      setNewEntryQty('1');
    } catch {
      props.onValidationError(t('localCount.requestFailed'));
    }
  };

  const removeDraftEntry = (index: number) => {
    const next = entryDrafts().filter((_, i) => i !== index);
    setEntryDrafts(next);
    setEntriesBulkText(
      next.map((e) => `${e.identifier},${e.quantity}`).join('\n'),
    );
    setEntriesDirty(true);
  };

  const commitTrackingEntries = async () => {
    if (savingEntries()) return;
    setSavingEntries(true);
    try {
      let payload: DraftEntry[];
      if (entriesBulkMode()) {
        const mapped = parsePairLines(
          entriesBulkText(),
          t('localCount.pairFormat'),
        ).map(([identifier, quantity]) => ({ identifier, quantity }));
        payload = mapped;
      } else {
        payload = entryDrafts();
      }
      const ok = await props.onSaveTrackingEntries(props.line, payload);
      if (ok) {
        setEntriesDirty(false);
      }
    } catch (err) {
      props.onValidationError(
        err instanceof Error ? err.message : t('localCount.requestFailed'),
      );
    } finally {
      setSavingEntries(false);
    }
  };

  const addDraftIssue = () => {
    const ref = newIssueRef().trim();
    const rawQty = newIssueQty().trim() || '1';
    if (!ref) {
      props.onValidationError(t('localCount.pairFormat'));
      return;
    }
    try {
      const parsed = parseStockQuantity(rawQty);
      if (parsed <= 0n) {
        props.onValidationError(t('localCount.requestFailed'));
        return;
      }
      const next = [
        ...issueDrafts(),
        { reference: ref, quantity: formatStockQuantity(parsed) },
      ];
      setIssueDrafts(next);
      setIssuesBulkText(
        next.map((e) => `${e.reference},${e.quantity}`).join('\n'),
      );
      setIssuesDirty(true);
      setNewIssueRef('');
      setNewIssueQty('1');
    } catch {
      props.onValidationError(t('localCount.requestFailed'));
    }
  };

  const removeDraftIssue = (index: number) => {
    const next = issueDrafts().filter((_, i) => i !== index);
    setIssueDrafts(next);
    setIssuesBulkText(
      next.map((e) => `${e.reference},${e.quantity}`).join('\n'),
    );
    setIssuesDirty(true);
  };

  const commitPendingIssues = async () => {
    if (savingIssues()) return;
    setSavingIssues(true);
    try {
      let payload: Array<{ reference: string; quantity: string }>;
      if (issuesBulkMode()) {
        payload = parsePairLines(
          issuesBulkText(),
          t('localCount.pairFormat'),
        ).map(([reference, quantity]) => ({ reference, quantity }));
      } else {
        payload = issueDrafts().map((e) => ({
          reference: e.reference,
          quantity: e.quantity,
        }));
      }
      const ok = await props.onSavePendingIssues(props.line, payload);
      if (ok) {
        setIssuesDirty(false);
      }
    } catch (err) {
      props.onValidationError(
        err instanceof Error ? err.message : t('localCount.requestFailed'),
      );
    } finally {
      setSavingIssues(false);
    }
  };

  const renderStatusBadge = (status: LineReadinessStatus) => {
    switch (status) {
      case 'ready':
        return <Badge variant="success">{t('localCount.statusReady')}</Badge>;
      case 'missing_count':
        return (
          <Badge variant="error">{t('localCount.statusMissingCount')}</Badge>
        );
      case 'needs_tracking':
        return (
          <Badge variant="warning">
            {t('localCount.statusNeedsTracking')}
          </Badge>
        );
      case 'qty_mismatch':
        return (
          <Badge variant="warning">
            {t('localCount.statusQtyMismatch', {
              assigned: readiness().assignedQty,
              physical: readiness().physicalQty,
            })}
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary">{t('localCount.statusNoneTracked')}</Badge>
        );
    }
  };

  return (
    <div class="space-y-4">
      {/* Item Header + Reconciliation Strip */}
      <div class="rounded-lg border bg-muted/20 p-3.5 space-y-3">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="min-w-0 space-y-0.5">
            <div class="font-mono text-sm font-semibold text-foreground break-all">
              {props.line.item_code}
            </div>
            <div class="text-xs text-muted-foreground break-words">
              {props.line.item_name}
            </div>
          </div>
          {renderStatusBadge(readiness().status)}
        </div>

        <div class="grid grid-cols-3 gap-2 text-xs tabular-nums">
          <div class="rounded-md border bg-background px-2.5 py-2">
            <div class="text-[11px] text-muted-foreground">
              {t('localCount.physical')}
            </div>
            <div class="font-mono font-semibold text-foreground">
              {readiness().physicalQty} {props.line.unit}
            </div>
          </div>
          <div class="rounded-md border bg-background px-2.5 py-2">
            <div class="text-[11px] text-muted-foreground">
              {t('localCount.pending')}
            </div>
            <div class="font-mono font-semibold text-foreground">
              {readiness().pendingQty} {props.line.unit}
            </div>
          </div>
          <div class="rounded-md border bg-background px-2.5 py-2">
            <div class="text-[11px] text-muted-foreground">
              {t('localCount.exportTotal')}
            </div>
            <div class="font-mono font-semibold text-foreground">
              {readiness().exportTotal} {props.line.unit}
            </div>
          </div>
        </div>
      </div>

      {/* 1. Tracking Classification & Identifiers */}
      <div class="rounded-lg border bg-card p-3.5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-xs font-semibold text-foreground">
            {t('localCount.trackingSectionTitle')}
          </h4>
          <Show
            when={
              props.line.tracking_type === 'lot' ||
              props.line.tracking_type === 'serial'
            }
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 text-xs text-muted-foreground"
              onClick={() => setEntriesBulkMode((prev) => !prev)}
            >
              {entriesBulkMode()
                ? t('localCount.structuredModeToggle')
                : t('localCount.bulkPasteToggle')}
            </Button>
          </Show>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <label
            for="opname-tracking-type"
            class="text-xs font-medium text-muted-foreground"
          >
            {t('localCount.tracking')}
          </label>
          <select
            id="opname-tracking-type"
            disabled={!canEditLine()}
            class="h-9 w-48 rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            value={props.line.tracking_type}
            onChange={(e) =>
              void props.onSaveTrackingType(
                props.line,
                e.currentTarget.value as Exclude<TrackingType, 'unknown'>,
              )
            }
          >
            <option value="unknown" disabled>
              {t('localCount.unknown')}
            </option>
            <option value="none">{t('localCount.none')}</option>
            <option value="lot">LOT</option>
            <option value="serial">Serial</option>
          </select>

          <Show
            when={
              (props.line.tracking_type === 'lot' ||
                props.line.tracking_type === 'serial') &&
              draftAllocation().hasPhysical
            }
          >
            <Badge
              variant={draftAllocation().matched ? 'success' : 'warning'}
              class="tabular-nums"
            >
              {t('localCount.allocatedProgress', {
                assigned: draftAllocation().assigned,
                physical: draftAllocation().physical,
                unit: props.line.unit,
              })}
            </Badge>
          </Show>
        </div>

        <Show when={props.line.tracking_type === 'none'}>
          <p class="text-xs text-muted-foreground">
            {t('localCount.trackingNotRequired')}
          </p>
        </Show>

        <Show
          when={
            props.line.tracking_type === 'lot' ||
            props.line.tracking_type === 'serial'
          }
        >
          <Show
            when={!entriesBulkMode()}
            fallback={
              <div class="space-y-2">
                <label class="block text-xs text-muted-foreground">
                  {t('localCount.identifiers')}
                </label>
                <textarea
                  class="min-h-28 w-full rounded-md border border-input bg-background p-2.5 text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  value={entriesBulkText()}
                  onInput={(e) => {
                    setEntriesBulkText(e.currentTarget.value);
                    setEntriesDirty(true);
                  }}
                  disabled={!canEditLine()}
                />
              </div>
            }
          >
            {/* Structured Row List */}
            <Show
              when={entryDrafts().length > 0}
              fallback={
                <p class="rounded-md border border-dashed py-4 text-center text-xs text-muted-foreground">
                  {t('localCount.noIdentifiersYet')}
                </p>
              }
            >
              <div class="divide-y rounded-md border">
                <For each={entryDrafts()}>
                  {(entry, idx) => (
                    <div class="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <span class="font-mono font-semibold text-foreground break-all">
                        {entry.identifier}
                      </span>
                      <div class="flex items-center gap-2 shrink-0">
                        <span class="rounded border bg-muted/50 px-2 py-0.5 font-mono tabular-nums">
                          {entry.quantity} {props.line.unit}
                        </span>
                        <Show when={canEditLine()}>
                          <button
                            type="button"
                            aria-label={t('localCount.removeEntry')}
                            onClick={() => removeDraftEntry(idx())}
                            class="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <IconTrash class="size-3.5" />
                          </button>
                        </Show>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>

            {/* Add Identifier Form */}
            <Show when={canEditLine()}>
              <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div class="flex-1 space-y-1">
                  <label class="block text-[11px] font-medium text-muted-foreground">
                    {t('localCount.identifierLabel')}
                  </label>
                  <input
                    type="text"
                    class="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    placeholder={t('localCount.identifierPlaceholder')}
                    value={newEntryId()}
                    onInput={(e) => setNewEntryId(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addDraftEntry();
                      }
                    }}
                  />
                </div>
                <div class="w-full sm:w-24 space-y-1">
                  <label class="block text-[11px] font-medium text-muted-foreground">
                    {t('common.qty')}
                  </label>
                  <input
                    type="text"
                    inputmode="decimal"
                    disabled={props.line.tracking_type === 'serial'}
                    class="h-9 w-full rounded-md border border-input bg-background px-2.5 text-right text-xs font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                    value={
                      props.line.tracking_type === 'serial'
                        ? '1'
                        : newEntryQty()
                    }
                    onInput={(e) => setNewEntryQty(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addDraftEntry();
                      }
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-9 gap-1 text-xs shrink-0"
                  onClick={addDraftEntry}
                >
                  <IconPlus class="size-3.5" />
                  <span>{t('localCount.addEntry')}</span>
                </Button>
              </div>
            </Show>
          </Show>

          <Show when={canEditLine()}>
            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Show
                when={
                  draftAllocation().hasPhysical && !draftAllocation().matched
                }
              >
                <span class="text-xs text-amber-700 dark:text-amber-300 tabular-nums">
                  {t('localCount.unassignedRemaining', {
                    remaining: draftAllocation().remaining,
                    unit: props.line.unit,
                  })}
                </span>
              </Show>
              <Button
                type="button"
                size="sm"
                variant={entriesDirty() ? 'default' : 'outline'}
                class="h-8 ml-auto gap-1.5 text-xs"
                disabled={savingEntries()}
                onClick={() => void commitTrackingEntries()}
              >
                <IconCheck class="size-3.5" />
                <span>
                  {savingEntries()
                    ? t('common.saving')
                    : t('localCount.saveIdentifiers')}
                </span>
              </Button>
            </div>
          </Show>
        </Show>
      </div>

      {/* 2. Approved Outbound Dispatches (Where Items Go) */}
      <div class="rounded-lg border bg-card p-3.5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-xs font-semibold text-foreground">
            {t('localCount.dispatchesSectionTitle')}
          </h4>
          <Show
            when={
              props.line.tracking_type === 'lot' ||
              props.line.tracking_type === 'serial'
            }
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-7 text-xs text-muted-foreground"
              onClick={() => setIssuesBulkMode((prev) => !prev)}
            >
              {issuesBulkMode()
                ? t('localCount.structuredModeToggle')
                : t('localCount.bulkPasteToggle')}
            </Button>
          </Show>
        </div>

        <Show
          when={
            (props.line.tracking_type === 'lot' ||
              props.line.tracking_type === 'serial') &&
            props.line.counted_qty !== null
          }
          fallback={
            <p class="text-xs text-muted-foreground">
              {t('localCount.dispatchesRequireTracked')}
            </p>
          }
        >
          <Show
            when={!issuesBulkMode()}
            fallback={
              <div class="space-y-2">
                <label class="block text-xs text-muted-foreground">
                  {t('localCount.dispatches')}
                </label>
                <textarea
                  class="min-h-24 w-full rounded-md border border-input bg-background p-2.5 text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  value={issuesBulkText()}
                  onInput={(e) => {
                    setIssuesBulkText(e.currentTarget.value);
                    setIssuesDirty(true);
                  }}
                  disabled={!canEditPending()}
                />
              </div>
            }
          >
            <Show
              when={issueDrafts().length > 0}
              fallback={
                <p class="rounded-md border border-dashed py-4 text-center text-xs text-muted-foreground">
                  {t('localCount.noDispatchesYet')}
                </p>
              }
            >
              <div class="divide-y rounded-md border">
                <For each={issueDrafts()}>
                  {(issue, idx) => (
                    <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div class="min-w-0 space-y-0.5">
                        <div class="font-mono font-semibold text-foreground break-all">
                          {issue.reference}
                        </div>
                        <Show when={issue.approved_by}>
                          <div class="text-[11px] text-muted-foreground tabular-nums">
                            {issue.approved_by} · {issue.approved_at}
                          </div>
                        </Show>
                      </div>
                      <div class="flex items-center gap-2 shrink-0">
                        <span class="rounded border bg-muted/50 px-2 py-0.5 font-mono tabular-nums">
                          {issue.quantity} {props.line.unit}
                        </span>
                        <Show when={canEditPending()}>
                          <button
                            type="button"
                            aria-label={t('localCount.removeEntry')}
                            onClick={() => removeDraftIssue(idx())}
                            class="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <IconTrash class="size-3.5" />
                          </button>
                        </Show>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>

            <Show when={canEditPending()}>
              <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div class="flex-1 space-y-1">
                  <label class="block text-[11px] font-medium text-muted-foreground">
                    {t('localCount.dispatchRefLabel')}
                  </label>
                  <input
                    type="text"
                    class="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    placeholder={t('localCount.dispatchRefPlaceholder')}
                    value={newIssueRef()}
                    onInput={(e) => setNewIssueRef(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addDraftIssue();
                      }
                    }}
                  />
                </div>
                <div class="w-full sm:w-24 space-y-1">
                  <label class="block text-[11px] font-medium text-muted-foreground">
                    {t('common.qty')}
                  </label>
                  <input
                    type="text"
                    inputmode="decimal"
                    class="h-9 w-full rounded-md border border-input bg-background px-2.5 text-right text-xs font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={newIssueQty()}
                    onInput={(e) => setNewIssueQty(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addDraftIssue();
                      }
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-9 gap-1 text-xs shrink-0"
                  onClick={addDraftIssue}
                >
                  <IconPlus class="size-3.5" />
                  <span>{t('localCount.addEntry')}</span>
                </Button>
              </div>
            </Show>
          </Show>

          <Show when={canEditPending()}>
            <div class="flex justify-end pt-1">
              <Button
                type="button"
                size="sm"
                variant={issuesDirty() ? 'default' : 'outline'}
                class="h-8 gap-1.5 text-xs"
                disabled={savingIssues()}
                onClick={() => void commitPendingIssues()}
              >
                <IconCheck class="size-3.5" />
                <span>
                  {savingIssues()
                    ? t('common.saving')
                    : t('localCount.savePending')}
                </span>
              </Button>
            </div>
          </Show>
        </Show>
      </div>
    </div>
  );
};

export const TrackingStep: Component<TrackingStepProps> = (props) => {
  const { t } = useI18n();

  const [filter, setFilter] = createSignal('');
  const [trackFilter, setTrackFilter] = createSignal<
    'all' | 'attention' | 'tracked' | 'dispatches'
  >('all');
  const [mobileDetailOpen, setMobileDetailOpen] = createSignal(false);

  const summary = createMemo(() => {
    let ready = 0;
    let attention = 0;
    let dispatches = 0;
    for (const line of props.lines) {
      const r = getLineReadiness(line);
      if (r.needsAttention) attention += 1;
      else ready += 1;
      dispatches += (line.pending_issues ?? []).length;
    }
    return { total: props.lines.length, ready, attention, dispatches };
  });

  const filteredLines = createMemo(() => {
    const q = filter().trim().toUpperCase();
    const mode = trackFilter();
    return props.lines.filter((line) => {
      if (mode === 'attention' && !getLineReadiness(line).needsAttention) {
        return false;
      }
      if (
        mode === 'tracked' &&
        line.tracking_type !== 'lot' &&
        line.tracking_type !== 'serial'
      ) {
        return false;
      }
      if (mode === 'dispatches' && (line.pending_issues ?? []).length === 0) {
        return false;
      }
      if (!q) return true;
      return `${line.item_code} ${line.item_name}`.toUpperCase().includes(q);
    });
  });

  const selectedLine = createMemo(() => {
    const id = props.selectedLineId;
    if (id !== null) {
      const found = props.lines.find((l) => l.id === id);
      if (found) return found;
    }
    return filteredLines()[0] ?? props.lines[0];
  });

  const handleSelectItem = (id: number) => {
    props.onSelectLine(id);
    setMobileDetailOpen(true);
  };

  const renderRowBadge = (line: StockCountLine) => {
    const r = getLineReadiness(line);
    if (r.status === 'ready') {
      return (
        <Badge variant="success" class="text-[11px]">
          {t('localCount.statusReady')}
        </Badge>
      );
    }
    if (r.status === 'missing_count') {
      return (
        <Badge variant="error" class="text-[11px]">
          {t('localCount.statusMissingCount')}
        </Badge>
      );
    }
    if (r.status === 'needs_tracking') {
      return (
        <Badge variant="warning" class="text-[11px]">
          {t('localCount.statusNeedsTracking')}
        </Badge>
      );
    }
    if (r.status === 'unclassified') {
      return <Badge variant="warning" class="text-[11px]">{t('localCount.unclassified')}</Badge>;
    }
    if (r.status === 'qty_mismatch') {
      return (
        <Badge variant="warning" class="text-[11px] tabular-nums">
          {r.assignedQty}/{r.physicalQty}
        </Badge>
      );
    }
    return (
      <Badge variant="secondary" class="text-[11px]">
        {t('localCount.none')}
      </Badge>
    );
  };

  return (
    <div class="space-y-4">
      {/* Inline Actionable Notice: Read-Only Lock */}
      <Show
        when={
          props.session.status === 'active' && !props.session.is_lock_owner
        }
      >
        <div
          role="alert"
          class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-100"
        >
          <span class="flex items-center gap-2">
            <IconAlertTriangle class="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              {t('localCount.readOnlyNotice', {
                user: props.session.locked_by || '—',
              })}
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
              <span>{t('localCount.takeover')}</span>
            </Button>
          </Show>
        </div>
      </Show>

      <Card>
        <CardHeader class="p-4 pb-3 space-y-3">
          <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle class="text-base font-semibold">
                {t('localCount.trackingOverview')}
              </CardTitle>
              <CardDescription class="text-xs">
                {t('localCount.trackingSubtitle')}
              </CardDescription>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
              <Badge variant="success">
                {t('localCount.readyLinesCount', {
                  ready: summary().ready,
                  total: summary().total,
                })}
              </Badge>
              <Show when={summary().attention > 0}>
                <Badge variant="warning">
                  {t('localCount.needsAttentionCount', {
                    count: summary().attention,
                  })}
                </Badge>
              </Show>
              <Badge variant="outline">
                {t('localCount.pendingDispatchesCount', {
                  count: summary().dispatches,
                })}
              </Badge>
            </div>
          </div>

          <div class="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div class="inline-flex flex-wrap rounded-lg border bg-muted/50 p-1 gap-0.5">
              <button
                type="button"
                onClick={() => setTrackFilter('all')}
                class={[
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-all',
                  trackFilter() === 'all'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                ]}
              >
                {t('localCount.trackFilterAll')}
              </button>
              <button
                type="button"
                onClick={() => setTrackFilter('attention')}
                class={[
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-all',
                  trackFilter() === 'attention'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                ]}
              >
                {t('localCount.trackFilterAttention')}
              </button>
              <button
                type="button"
                onClick={() => setTrackFilter('tracked')}
                class={[
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-all',
                  trackFilter() === 'tracked'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                ]}
              >
                {t('localCount.trackFilterTracked')}
              </button>
              <button
                type="button"
                onClick={() => setTrackFilter('dispatches')}
                class={[
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-all',
                  trackFilter() === 'dispatches'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                ]}
              >
                {t('localCount.trackFilterDispatches')}
              </button>
            </div>

            <div class="relative flex flex-1 lg:max-w-xs items-center">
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
        </CardHeader>

        <CardContent class="p-4 pt-0">
          <div class="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
            {/* Left List */}
            <div
              class={[
                'lg:col-span-5 space-y-2',
                mobileDetailOpen() ? 'hidden lg:block' : 'block',
              ]}
            >
              <Show
                when={filteredLines().length > 0}
                fallback={
                  <p class="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                    {t('localCount.noMatchingLines')}
                  </p>
                }
              >
                <div class="max-h-[34rem] space-y-2 overflow-y-auto pr-0.5">
                  <For each={filteredLines()} keyed={(line) => line.id}>
                    {(line) => {
                      const isSelected = () =>
                        selectedLine()?.id === line().id;
                      const readiness = () => getLineReadiness(line());
                      return (
                        <button
                          type="button"
                          onClick={() => handleSelectItem(line().id)}
                          class={[
                            'w-full rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isSelected()
                              ? 'border-primary bg-primary/5'
                              : 'border-border bg-card hover:bg-muted/40',
                          ]}
                        >
                          <div class="flex items-start justify-between gap-2">
                            <span class="font-mono text-xs font-semibold text-foreground break-all">
                              {line().item_code}
                            </span>
                            {renderRowBadge(line())}
                          </div>
                          <p class="mt-1 truncate text-xs text-foreground">
                            {line().item_name}
                          </p>
                          <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                            <span>
                              {t('localCount.physical')}:{' '}
                              <strong class="text-foreground">
                                {readiness().physicalQty}
                              </strong>
                            </span>
                            <span>
                              {t('localCount.pending')}:{' '}
                              <strong class="text-foreground">
                                {readiness().pendingQty}
                              </strong>
                            </span>
                            <span>
                              {t('localCount.exportTotal')}:{' '}
                              <strong class="text-foreground">
                                {readiness().exportTotal}
                              </strong>
                            </span>
                          </div>
                        </button>
                      );
                    }}
                  </For>
                </div>
              </Show>
            </div>

            {/* Right Detail Workbench */}
            <div
              class={[
                'lg:col-span-7 space-y-3',
                mobileDetailOpen() ? 'block' : 'hidden lg:block',
              ]}
            >
              <div class="lg:hidden">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  class="h-8 -ml-2 gap-1 text-xs"
                  onClick={() => setMobileDetailOpen(false)}
                >
                  <IconChevronLeft class="size-4" />
                  <span>{t('localCount.trackFilterAll')}</span>
                </Button>
              </div>

              <Show
                when={selectedLine()}
                fallback={
                  <div class="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-12 text-center text-muted-foreground">
                    <IconPackage class="size-8 opacity-50" />
                    <p class="text-xs max-w-xs">
                      {t('localCount.selectItemPrompt')}
                    </p>
                  </div>
                }
              >
                {(line) => (
                  <LineTrackingEditor
                    line={line()}
                    session={props.session}
                    canWrite={props.canWrite}
                    canReview={props.canReview}
                    onSaveTrackingType={props.onSaveTrackingType}
                    onSaveTrackingEntries={props.onSaveTrackingEntries}
                    onSavePendingIssues={props.onSavePendingIssues}
                    onValidationError={props.onValidationError}
                  />
                )}
              </Show>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Completion & Export Footer */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-9 gap-1.5 text-xs"
          onClick={props.onBackToCounting}
        >
          <IconChevronLeft class="size-4" />
          <span>{t('localCount.stepBackToCount')}</span>
        </Button>

        <div class="flex flex-wrap items-center gap-2">
          <Show
            when={props.session.status === 'completed' && props.canReview}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="h-9 gap-1.5 text-xs"
              onClick={() => void props.onReopen()}
            >
              <IconRefresh class="size-3.5" />
              <span>{t('localCount.reopen')}</span>
            </Button>
          </Show>

          <Show
            when={props.session.status === 'completed' && props.canExport}
          >
            <Button
              type="button"
              size="sm"
              class="h-9 gap-1.5 text-xs"
              disabled={props.isExporting}
              onClick={() => void props.onDownloadExport()}
            >
              <IconDownload class="size-3.5" />
              <span>
                {props.isExporting
                  ? t('common.loading')
                  : t('localCount.download')}
              </span>
            </Button>
          </Show>

          <Show
            when={
              props.session.status === 'active' &&
              props.session.is_lock_owner &&
              props.canWrite
            }
          >
            <Button
              type="button"
              size="sm"
              class="h-9 gap-1.5 text-xs"
              onClick={() => void props.onComplete()}
            >
              <IconCheck class="size-3.5" />
              <span>{t('localCount.complete')}</span>
            </Button>
          </Show>
        </div>
      </div>
    </div>
  );
};
