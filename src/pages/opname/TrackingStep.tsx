import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Show,
  type Component,
} from 'solid-js';
import * as v from 'valibot';
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronLeft,
  IconLock,
  IconPackage,
  IconPlus,
  IconSearch,
  IconTrash,
  IconX,
} from '~/components/icons';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '~/components/ui/alert-dialog';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '~/components/ui/card';
import { useI18n } from '~/i18n';
import { getPreviousResults, getStockExportHistory } from '~/lib/stock-functions';
import { unwrapWarehouseResult } from '~/lib/warehouse-result';
import type { PreviousResults } from '~/lib/previous-results';
import type { StockExportReadiness } from '~/lib/stock-export-readiness';
import { formatStockQuantity, parseStockQuantity, stockCodeKey } from '~/lib/stock-quantity';
import { ExpirationEntriesSchema, NotesSchema, PendingIssuesSchema, TrackingEntriesSchema, validationMessage } from '~/lib/input-validation';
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
  readiness?: StockExportReadiness;
  onItemTarget: (el: HTMLElement) => void;
  onSelectLine: (id: number | null) => void;
  canWrite: boolean;
  canTakeOver: boolean;
  canReview: boolean;
  canExport: boolean;
  submitBlocked: boolean;
  lifecycleBusy: boolean;
  referenceIssueCodes: ReadonlySet<string>;
  onSaveTrackingType: (
    line: StockCountLine,
    trackingType: Exclude<TrackingType, 'unknown'>,
  ) => Promise<void>;
  onSaveExpirationRequired: (line: StockCountLine, required: boolean) => Promise<void>;
  onSaveExpirationEntries: (line: StockCountLine, entries: Array<{ expiration_date: string; quantity: string }>, expected: Array<{ expiration_date: string; quantity: string }>) => Promise<boolean>;
  onSaveTrackingEntries: (
    line: StockCountLine,
    entries: Array<{ identifier: string; quantity: string; expiration_date?: string | null }>,
    expectedEntries: Array<{ identifier: string; quantity: string; expiration_date?: string | null }>,
    derive?: { mode: 'derive'; expected_count: string | null },
  ) => Promise<boolean>;
  onSavePendingIssues: (
    line: StockCountLine,
    issues: Array<{ reference: string; quantity: string; recipient: string; direction?: 'receipt' | 'dispatch'; arrival_date?: string | null; notes?: string | null; expiration_date?: string | null; tracking_entries?: DraftEntry[] }>,
  ) => Promise<boolean>;
  onTakeover: () => Promise<void>;
  onSubmit: () => Promise<void>;
  onVerify: () => Promise<void>;
  onReturn: (edit: boolean, reason?: string, exportAcknowledgement?: number) => Promise<boolean>;
  onBackToCounting: () => void;
  onValidationError: (message: string) => void;
  onSaveNotes: (line: StockCountLine, notes: string) => Promise<void>;
}

// Shared field styling for Track & Dispatch so every input, select and textarea
// carries the Subtle Rule border, the same focus ring and the same disabled look.
const fieldClass = 'h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const textareaClass = 'w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const fieldLabelClass = 'flex flex-col gap-1 text-[11px] font-medium text-muted-foreground';
const iconButtonClass = 'inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50';

type DraftEntry = { identifier: string; quantity: string; expiration_date?: string | null };
type DraftIssue = { reference: string; quantity: string; recipient: string; direction?: 'receipt' | 'dispatch'; arrival_date?: string | null; notes?: string | null; expiration_date?: string | null; tracking_entries?: DraftEntry[]; approved_by?: string | null; approved_at?: string | null };

const LineTrackingEditor: Component<{
  line: StockCountLine;
  session: StockCountSessionDetail | StockCountSessionHeader;
  canWrite: boolean;
  canReview: boolean;
  onSaveTrackingType: (
    line: StockCountLine,
    trackingType: Exclude<TrackingType, 'unknown'>,
  ) => Promise<void>;
  onSaveExpirationRequired: (line: StockCountLine, required: boolean) => Promise<void>;
  onSaveExpirationEntries: (line: StockCountLine, entries: Array<{ expiration_date: string; quantity: string }>, expected: Array<{ expiration_date: string; quantity: string }>) => Promise<boolean>;
  onSaveTrackingEntries: (
    line: StockCountLine,
    entries: Array<{ identifier: string; quantity: string; expiration_date?: string | null }>,
    expectedEntries: Array<{ identifier: string; quantity: string; expiration_date?: string | null }>,
    derive?: { mode: 'derive'; expected_count: string | null },
  ) => Promise<boolean>;
  onSavePendingIssues: (
    line: StockCountLine,
    issues: Array<{ reference: string; quantity: string; recipient: string; direction?: 'receipt' | 'dispatch'; arrival_date?: string | null; notes?: string | null; expiration_date?: string | null; tracking_entries?: DraftEntry[] }>,
  ) => Promise<boolean>;
  onSaveNotes: (line: StockCountLine, notes: string) => Promise<void>;
  onValidationError: (message: string) => void;
}> = (props) => {
  const { t } = useI18n();
  const [suggestions, setSuggestions] = createSignal<PreviousResults['suggestions'][string]>();
  const loadSuggestions = async () => {
    const sessionId = props.session.id;
    const code = stockCodeKey(props.line.item_code);
    try {
      const data = unwrapWarehouseResult(await getPreviousResults(sessionId));
      if (props.session.id === sessionId && stockCodeKey(props.line.item_code) === code) setSuggestions(data?.suggestions[code] ?? []);
    } catch (error) {
      props.onValidationError(error instanceof Error ? error.message : t('excelImport.failed'));
    }
  };

  const [entryDrafts, setEntryDrafts] = createSignal<DraftEntry[]>([]);
  const [newEntryId, setNewEntryId] = createSignal('');
  const [newEntryQty, setNewEntryQty] = createSignal('1');
  const [newEntryDate, setNewEntryDate] = createSignal('');
  const [entriesBulkMode, setEntriesBulkMode] = createSignal(false);
  const [entriesBulkText, setEntriesBulkText] = createSignal('');
  const [entriesDirty, setEntriesDirty] = createSignal(false);
  const [savingEntries, setSavingEntries] = createSignal(false);
  let draftLineId: number | undefined;
  let draftSessionKey: string | undefined;
  let originalEntries: DraftEntry[] = [];
  let originalCount: string | null = null;
  const [expirationText, setExpirationText] = createSignal('');
  const [expirationDirty, setExpirationDirty] = createSignal(false);
  const [savingExpiration, setSavingExpiration] = createSignal(false);
  let originalExpirations: Array<{ expiration_date: string; quantity: string }> = [];

  const [issueDrafts, setIssueDrafts] = createSignal<DraftIssue[]>([]);
  const [newIssueRef, setNewIssueRef] = createSignal('');
  const [newIssueQty, setNewIssueQty] = createSignal('1');
  const [newIssueRecipient, setNewIssueRecipient] = createSignal('');
  const [newIssueDirection, setNewIssueDirection] = createSignal<'receipt' | 'dispatch'>('dispatch');
  const [newIssueArrivalDate, setNewIssueArrivalDate] = createSignal('');
  const [newIssueNotes, setNewIssueNotes] = createSignal('');
  const [newIssueIdentifier, setNewIssueIdentifier] = createSignal('');
  const [newIssueDate, setNewIssueDate] = createSignal('');
  const [editingIssue, setEditingIssue] = createSignal<number | null>(null);
  const [issuesDirty, setIssuesDirty] = createSignal(false);
  const [savingIssues, setSavingIssues] = createSignal(false);
  const [notesDraft, setNotesDraft] = createSignal('');

  createEffect(
    () => [props.line, props.session.id, props.session.revision, props.session.status, props.session.is_lock_owner] as const,
    ([line, sessionId, revision, status, isLockOwner]) => {
      const sessionKey = `${sessionId}:${revision}:${status}:${isLockOwner ? 'owner' : 'readonly'}`;
      const contextChanged = draftSessionKey !== undefined && draftSessionKey !== sessionKey;
      if (!contextChanged && line.id === draftLineId && (entriesDirty() || expirationDirty() || issuesDirty() || editingIssue() !== null || newIssueRef() || newIssueRecipient() || newIssueNotes() || newIssueIdentifier() || newIssueDate() || newIssueArrivalDate() || newIssueDirection() !== 'dispatch' || newIssueQty() !== '1')) return;
      draftSessionKey = sessionKey;
      draftLineId = line.id;
      originalCount = line.counted_qty;
      setNotesDraft(line.item_notes ?? '');
      originalExpirations = (line.expiration_entries ?? []).map((entry) => ({ ...entry }));
      setExpirationText(originalExpirations.map((entry) => `${entry.expiration_date},${entry.quantity}`).join('\n'));
      setExpirationDirty(false);
      const nextEntries = (line.tracking_entries ?? []).map((e) => ({
        identifier: e.identifier,
        quantity: e.quantity,
        expiration_date: e.expiration_date ?? null,
      }));
      originalEntries = nextEntries;
      setEntryDrafts(nextEntries);
      setEntriesBulkText(
        nextEntries.map((e) => `${e.identifier},${e.quantity}`).join('\n'),
      );
      setEntriesDirty(false);
      setNewEntryId('');
      setSuggestions(undefined);
      setNewEntryQty('1');
      setNewEntryDate('');

      const nextIssues = (line.pending_issues ?? []).map((e) => ({
        reference: e.reference,
        quantity: e.quantity,
        recipient: e.recipient ?? '', notes: e.notes, tracking_entries: e.tracking_entries, expiration_date: e.expiration_date,
        direction: e.direction, arrival_date: e.arrival_date,
        approved_by: e.approved_by,
        approved_at: e.approved_at,
      }));
      setIssueDrafts(nextIssues);
      setIssuesDirty(false);
      setNewIssueRef('');
      setNewIssueQty('1');
      setEditingIssue(null); setNewIssueRecipient(''); setNewIssueNotes(''); setNewIssueIdentifier(''); setNewIssueDate('');
      setNewIssueDirection('dispatch'); setNewIssueArrivalDate('');
    },
  );

  const canEditLine = () =>
    props.session.status === 'active' &&
    props.session.is_lock_owner &&
    props.canWrite;

  const canEditPending = () => canEditLine() && !savingIssues();

  const readiness = createMemo(() => getLineReadiness(props.line));
  const displayedEntries = createMemo(() => canEditLine() ? entryDrafts() : (props.line.tracking_entries ?? []).map((entry) => ({ identifier: entry.identifier, quantity: entry.quantity, expiration_date: entry.expiration_date ?? null })));
  const displayedIssues = createMemo(() => canEditLine() ? issueDrafts() : props.line.pending_issues ?? []);
  const displayedExpirationText = createMemo(() => canEditLine() ? expirationText() : (props.line.expiration_entries ?? []).map((entry) => `${entry.expiration_date},${entry.quantity}`).join('\n'));
  const displayedBulkText = createMemo(() => canEditLine() ? entriesBulkText() : (props.line.tracking_entries ?? []).map((entry) => `${entry.identifier},${entry.quantity}`).join('\n'));

  const draftAllocation = createMemo(() => {
    let assignedMicros = 0n;
    for (const entry of displayedEntries()) {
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
        { identifier: id, quantity: formatStockQuantity(parsed), expiration_date: newEntryDate() || null },
      ];
      setEntryDrafts(next);
      setEntriesBulkText(
        next.map((e) => `${e.identifier},${e.quantity}`).join('\n'),
      );
      setEntriesDirty(true);
      setNewEntryId('');
      setNewEntryQty('1');
      setNewEntryDate('');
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

  const commitTrackingEntries = async (derive = false) => {
    if (savingEntries()) return;
    setSavingEntries(true);
    try {
      let payload: DraftEntry[];
      if (entriesBulkMode()) {
        const mapped = parsePairLines(
          entriesBulkText(),
          t('localCount.pairFormat'),
        ).map(([identifier, quantity]) => ({ identifier, quantity, expiration_date: entryDrafts().find((entry) => entry.identifier === identifier)?.expiration_date ?? null }));
        payload = mapped;
      } else {
        payload = entryDrafts();
      }
      const validationError = validationMessage(v.safeParse(TrackingEntriesSchema, payload));
      if (validationError) {
        props.onValidationError(validationError);
        return;
      }
      const ok = await props.onSaveTrackingEntries(props.line, payload, originalEntries, derive ? { mode: 'derive', expected_count: originalCount } : undefined);
      if (ok) {
        originalEntries = payload.map((entry) => ({ ...entry, quantity: formatStockQuantity(parseStockQuantity(entry.quantity)), expiration_date: entry.expiration_date ?? null }));
        if (derive) originalCount = formatStockQuantity(payload.reduce((total, entry) => total + parseStockQuantity(entry.quantity), 0n));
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

  /** Clears the Lot or Serial Numbers a Last Scan attached to a None line. */
  const removeMismatchedEntries = async () => {
    if (savingEntries()) return;
    setSavingEntries(true);
    try {
      const expected = props.line.tracking_entries.map((entry) => ({ identifier: entry.identifier, quantity: entry.quantity, expiration_date: entry.expiration_date ?? null }));
      await props.onSaveTrackingEntries(props.line, [], expected);
    } finally {
      setSavingEntries(false);
    }
  };

  const saveExpirationEntries = async () => {
    if (savingExpiration()) return;
    setSavingExpiration(true);
    try {
      const entries = parsePairLines(expirationText(), t('localCount.pairFormat')).map(([expiration_date, quantity]) => ({ expiration_date, quantity }));
      const validationError = validationMessage(v.safeParse(ExpirationEntriesSchema, entries));
      if (validationError) {
        props.onValidationError(validationError);
        return;
      }
      if (await props.onSaveExpirationEntries(props.line, entries, originalExpirations)) {
        originalExpirations = entries.map((entry) => ({ ...entry, quantity: formatStockQuantity(parseStockQuantity(entry.quantity)) })).sort((a, b) => a.expiration_date.localeCompare(b.expiration_date));
        setExpirationDirty(false);
      }
    } catch (error) {
      props.onValidationError(error instanceof Error ? error.message : t('localCount.requestFailed'));
    } finally { setSavingExpiration(false); }
  };

  const addDraftIssue = () => {
    const ref = newIssueRef().trim();
    const rawQty = newIssueQty().trim();
    if (!ref || !newIssueRecipient().trim() || (newIssueDirection() === 'receipt' && !newIssueArrivalDate())) {
      props.onValidationError(newIssueDirection() === 'receipt' ? t('localCount.receiptFieldsRequired') : t('localCount.pairFormat'));
      return;
    }
    try {
      const parsed = parseStockQuantity(rawQty);
      if (parsed <= 0n) {
        props.onValidationError(t('localCount.requestFailed'));
        return;
      }
      const draft: DraftIssue = { reference: ref, quantity: formatStockQuantity(parsed), recipient: newIssueRecipient().trim(), direction: newIssueDirection(), arrival_date: newIssueDirection() === 'receipt' ? newIssueArrivalDate() : null, notes: newIssueNotes().trim() || null, tracking_entries: newIssueIdentifier().trim() ? newIssueIdentifier().trim().split('\n').map((row) => { const parts = row.split(',').map((part) => part.trim()); if (parts.length < 2 || parts.length > 3 || !parts[0] || !parts[1]) throw new Error(t('localCount.pairFormat')); return { identifier: parts[0], quantity: parts[1], expiration_date: parts[2] || null }; }) : [], expiration_date: newIssueDate() || null };
      const index = editingIssue();
      const next = index === null ? [...issueDrafts(), draft] : issueDrafts().map((issue, i) => i === index ? { ...issue, ...draft } : issue);
      setIssueDrafts(next);
      setIssuesDirty(true);
      setNewIssueRef('');
      setNewIssueQty('1');
      setNewIssueRecipient(''); setNewIssueNotes(''); setNewIssueIdentifier(''); setNewIssueDate('');
      setNewIssueDirection('dispatch'); setNewIssueArrivalDate('');
      setEditingIssue(null);
    } catch {
      props.onValidationError(t('localCount.requestFailed'));
    }
  };

  const editDraftIssue = (index: number) => {
    const issue = issueDrafts()[index];
    setEditingIssue(index);
    setNewIssueRef(issue.reference); setNewIssueQty(issue.quantity); setNewIssueRecipient(issue.recipient);
    setNewIssueNotes(issue.notes ?? ''); setNewIssueDate(issue.expiration_date ?? '');
    setNewIssueDirection(issue.direction ?? 'dispatch'); setNewIssueArrivalDate(issue.arrival_date ?? '');
    setNewIssueIdentifier((issue.tracking_entries ?? []).map((entry) => [entry.identifier, entry.quantity, entry.expiration_date].filter(Boolean).join(',')).join('\n'));
  };

  const removeDraftIssue = (index: number) => {
    const next = issueDrafts().filter((_, i) => i !== index);
    setIssueDrafts(next);
    setIssuesDirty(true);
  };

  const commitPendingIssues = async () => {
    if (savingIssues() || editingIssue() !== null) return;
    setSavingIssues(true);
    try {
      const payload = issueDrafts().map(({ reference, quantity, recipient, direction, arrival_date, notes, tracking_entries, expiration_date }) => ({ reference, quantity, recipient, direction, arrival_date, notes, tracking_entries, expiration_date }));
      const validationError = validationMessage(v.safeParse(PendingIssuesSchema, payload));
      if (validationError) {
        props.onValidationError(validationError);
        return;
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
      case 'missing_expiration':
        return <Badge variant="warning">{t('localCount.expirationMissing')}</Badge>;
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
      case 'pending_tracking':
        return <Badge variant="warning">{t('localCount.dispatchTrackingReview')}</Badge>;
      case 'tracking_mismatch':
        return <Badge variant="warning">{t('localCount.statusTrackingMismatch')}</Badge>;
      case 'unclassified':
        return <Badge variant="warning">{t('localCount.unclassified')}</Badge>;
      default:
        return (
          <Badge variant="secondary">{t('localCount.statusNoneTracked')}</Badge>
        );
    }
  };

  const resetIssueForm = () => {
    setEditingIssue(null); setNewIssueRef(''); setNewIssueQty('1'); setNewIssueRecipient(''); setNewIssueNotes('');
    setNewIssueIdentifier(''); setNewIssueDate(''); setNewIssueDirection('dispatch'); setNewIssueArrivalDate('');
  };
  const notesDirty = () => notesDraft() !== (props.line.item_notes ?? '');
  const notesValid = () => !validationMessage(v.safeParse(NotesSchema, notesDraft()));
  const directionLabel = (direction?: 'receipt' | 'dispatch') =>
    direction === 'receipt' ? t('localCount.pendingDirectionReceipt') : t('localCount.pendingDirectionDispatch');
  const isTracked = () => props.line.tracking_type === 'lot' || props.line.tracking_type === 'serial';
  const physicalDifference = () =>
    props.line.counted_qty !== null && props.line.expected_qty !== null
      ? formatStockQuantity(parseStockQuantity(props.line.counted_qty) - parseStockQuantity(props.line.expected_qty))
      : '—';

  return (
    <div class="space-y-4">
      {/* Item Header + Reconciliation Strip */}
      <div class="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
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
          <div class="rounded-md border border-border bg-background px-2.5 py-2">
            <div class="text-[11px] leading-tight text-muted-foreground">
              {t('localCount.physical')}
            </div>
            <div class="mt-0.5 font-mono font-semibold text-foreground">
              {readiness().physicalQty} {props.line.unit}
            </div>
          </div>
          <div class="rounded-md border border-border bg-background px-2.5 py-2">
            <div class="text-[11px] leading-tight text-muted-foreground">
              {t('localCount.pending')}
            </div>
            <div class="mt-0.5 font-mono font-semibold text-foreground">
              {readiness().pendingQty} {props.line.unit}
            </div>
          </div>
          <div class="rounded-md border border-border bg-background px-2.5 py-2">
            <div class="text-[11px] leading-tight text-muted-foreground">
              {t('localCount.proposedReconciled')}
            </div>
            <div class="mt-0.5 font-mono font-semibold text-foreground">
              {props.line.proposed_reconciled_qty ?? '—'} {props.line.unit}
            </div>
          </div>
        </div>
        <Show when={props.line.quantity_status}>
          <p class="text-xs tabular-nums text-muted-foreground">
            <span class="font-medium text-foreground">{t(`localCount.quantity_${props.line.quantity_status!}`)}</span>
            {' · '}{t('localCount.expected')}: {props.line.expected_qty ?? '—'} {props.line.unit}
            {' · '}{t('localCount.physicalDifference')}: {physicalDifference()} {props.line.unit}
            {' · '}{t('localCount.remainingVariance')}: {props.line.variance ?? '—'} {props.line.unit}
          </p>
        </Show>
      </div>

      {/* Item notes */}
      <div class="space-y-1.5">
        <label class="block text-xs font-medium text-foreground" for="opname-item-notes">{t('localCount.itemNotes')}</label>
        <textarea id="opname-item-notes" class={['min-h-16', textareaClass]} value={notesDraft()} disabled={!canEditLine()} onInput={(event) => setNotesDraft(event.currentTarget.value)} />
        <Show when={canEditLine()}>
          <div class="flex justify-end">
            <Button type="button" size="sm" variant={notesDirty() ? 'default' : 'outline'} class="h-8 gap-1.5 text-xs" disabled={!notesValid()} onClick={() => void props.onSaveNotes(props.line, notesDraft())}>
              <IconCheck class="size-3.5" />
              <span>{t('localCount.saveNotes')}</span>
            </Button>
          </div>
        </Show>
      </div>

      {/* 1. Tracking Classification & Identifiers */}
      <div id="opname-tracking-panel" class="space-y-3 rounded-lg border border-border bg-card p-3.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-xs font-semibold text-foreground">
            {t('localCount.trackingSectionTitle')}
          </h4>
          <Show when={isTracked()}>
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

        <div class="grid gap-x-3 gap-y-2 sm:grid-cols-[auto_minmax(0,12rem)_1fr] sm:items-center">
          <label
            for="opname-tracking-type"
            class="text-xs font-medium text-muted-foreground"
          >
            {t('localCount.tracking')}
          </label>
          <select
            id="opname-tracking-type"
            disabled={!canEditLine() || entriesDirty() || expirationDirty() || savingEntries() || savingExpiration()}
            class={fieldClass}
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
          <div class="min-w-0">
            <Show when={isTracked() && draftAllocation().hasPhysical}>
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

          <label for="opname-expiration-required" class="text-xs font-medium text-muted-foreground">
            {t('localCount.expirationRequirement')}
          </label>
          <select id="opname-expiration-required" class={fieldClass} disabled={!canEditLine() || entriesDirty() || expirationDirty() || savingEntries() || savingExpiration()} value={props.line.expiration_required == null ? 'unknown' : props.line.expiration_required ? 'yes' : 'no'} onChange={(e) => { if (e.currentTarget.value !== 'unknown') void props.onSaveExpirationRequired(props.line, e.currentTarget.value === 'yes'); }}>
            <option value="unknown" disabled>{t('localCount.expirationUnknown')}</option>
            <option value="yes">{t('localCount.expirationRequired')}</option>
            <option value="no">{t('localCount.expirationNotRequired')}</option>
          </select>
        </div>
        <Show when={props.line.expiration_required && (props.line.tracking_type === 'none' || props.line.tracking_type === 'unknown')}>
          <div class="space-y-2">
            <label class="block text-[11px] font-medium text-muted-foreground" for="expiration-allocations">{t('localCount.expirationAllocations')}</label>
            <textarea id="expiration-allocations" class={['min-h-24 font-mono', textareaClass]} value={displayedExpirationText()} disabled={!canEditLine() || savingExpiration()} onInput={(e) => { setExpirationText(e.currentTarget.value); setExpirationDirty(true); }} />
            <p class="text-xs text-muted-foreground">{t('localCount.expirationAllocationsHelp')}</p>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-xs tabular-nums text-muted-foreground">{t('localCount.expirationProgress', { assigned: formatStockQuantity((props.line.expiration_entries ?? []).reduce((total, entry) => total + parseStockQuantity(entry.quantity), 0n)), physical: props.line.counted_qty ?? '—', unit: props.line.unit })}</p>
              <Show when={canEditLine()}>
                <Button type="button" size="sm" variant={expirationDirty() ? 'default' : 'outline'} class="ml-auto h-8 gap-1.5 text-xs" disabled={savingExpiration()} onClick={() => void saveExpirationEntries()}>
                  <IconCheck class="size-3.5" />
                  <span>{savingExpiration() ? t('common.saving') : t('localCount.saveExpirationAllocations')}</span>
                </Button>
              </Show>
            </div>
          </div>
        </Show>

        <Show when={props.line.tracking_type === 'none'}>
          <Show
            when={(props.line.tracking_entries ?? []).length > 0}
            fallback={<p class="text-xs text-muted-foreground">{t('localCount.trackingNotRequired')}</p>}
          >
            <div role="alert" class="space-y-2 rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-100">
              <p>{t('localCount.trackingMismatchNotice')}</p>
              <ul class="space-y-0.5 font-mono tabular-nums">
                <For each={props.line.tracking_entries}>
                  {(entry) => <li>{entry.identifier} · {entry.quantity} {props.line.unit}<Show when={entry.expiration_date}> · {entry.expiration_date}</Show></li>}
                </For>
              </ul>
              <Show when={canEditLine()}>
                <Button type="button" size="sm" variant="outline" class="h-8 text-xs" disabled={savingEntries()} onClick={() => void removeMismatchedEntries()}>
                  {t('localCount.removeMismatchedIdentifiers')}
                </Button>
              </Show>
            </div>
          </Show>
        </Show>

        <Show when={isTracked()}>
          <Show
            when={!entriesBulkMode()}
            fallback={
              <div class="space-y-1">
                <label for="opname-identifiers-bulk" class="block text-[11px] font-medium text-muted-foreground">
                  {t('localCount.identifiers')}
                </label>
                <textarea
                  id="opname-identifiers-bulk"
                  class={['min-h-28 font-mono', textareaClass]}
                  value={displayedBulkText()}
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
              when={displayedEntries().length > 0}
              fallback={
                <p class="rounded-md border border-dashed border-border py-4 text-center text-xs text-muted-foreground">
                  {t('localCount.noIdentifiersYet')}
                </p>
              }
            >
              <div class="divide-y divide-border rounded-md border border-border">
                <For each={displayedEntries()}>
                  {(entry, idx) => (
                    <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 py-2 text-xs">
                      <span class="min-w-0 font-mono font-semibold text-foreground break-all">
                        {entry.identifier}
                      </span>
                      <div class="ml-auto flex items-center gap-2">
                        <span class="whitespace-nowrap rounded border border-border bg-muted/50 px-2 py-0.5 font-mono tabular-nums">
                          {entry.quantity} {props.line.unit}
                        </span>
                        <input aria-label={`${t('localCount.expirationDate')} ${entry.identifier}`} type="date" class={[fieldClass, 'h-8 w-36 tabular-nums']} value={entry.expiration_date ?? ''} disabled={!canEditLine()} onInput={(e) => { const date = e.currentTarget.value || null; setEntryDrafts((prev) => prev.map((item, i) => i === idx() ? { ...item, expiration_date: date } : item)); setEntriesDirty(true); }} />
                        <Show when={canEditLine()}>
                          <button
                            type="button"
                            aria-label={t('localCount.removeEntry')}
                            onClick={() => removeDraftEntry(idx())}
                            class={iconButtonClass}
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
              <div class="space-y-2">
                <Button type="button" size="sm" variant="outline" class="h-8 text-xs" onClick={loadSuggestions}>{t('localCount.showPreviousResults')}</Button>
                <Show when={suggestions()}>{(items) => (
                  <div class="flex flex-wrap gap-2">
                    <For each={items()} fallback={<span class="text-xs text-muted-foreground">{t('localCount.noPriorIdentifiers')}</span>}>
                      {(entry) => <Button type="button" size="sm" variant="outline" class="h-8 gap-1.5 font-mono text-xs tabular-nums" onClick={() => {
                        setNewEntryId(entry.identifier);
                        setNewEntryDate(entry.expiration_date ?? '');
                        setNewEntryQty(props.line.tracking_type === 'serial' ? '1' : '');
                      }}>{entry.identifier}<Show when={entry.expiration_date}><span class="text-muted-foreground">{entry.expiration_date}</span></Show></Button>}
                    </For>
                  </div>
                )}</Show>
              </div>
              <div class="grid grid-cols-2 gap-2 sm:flex sm:items-end">
                <label class={[fieldLabelClass, 'col-span-2 sm:flex-1']}>
                  {t('localCount.identifierLabel')}
                  <input
                    type="text"
                    class={[fieldClass, 'font-mono']}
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
                </label>
                <label class={[fieldLabelClass, 'sm:w-24']}>
                  {t('common.qty')}
                  <input
                    type="text"
                    inputmode="decimal"
                    disabled={props.line.tracking_type === 'serial'}
                    class={[fieldClass, 'text-right font-mono tabular-nums']}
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
                </label>
                <label class={[fieldLabelClass, 'sm:w-36']}>
                  {t('localCount.expirationDate')}
                  <input type="date" class={[fieldClass, 'tabular-nums']} value={newEntryDate()} onInput={(e) => setNewEntryDate(e.currentTarget.value)} />
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="col-span-2 h-9 gap-1 text-xs shrink-0"
                  onClick={addDraftEntry}
                >
                  <IconPlus class="size-3.5" />
                  <span>{t('localCount.addEntry')}</span>
                </Button>
              </div>
            </Show>
          </Show>

          <Show when={canEditLine()}>
            <div class="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <Show
                when={
                  draftAllocation().hasPhysical && !draftAllocation().matched
                }
              >
                <span class="w-full text-xs text-amber-700 dark:text-amber-300 tabular-nums">
                  {t('localCount.unassignedRemaining', {
                    remaining: draftAllocation().remaining,
                    unit: props.line.unit,
                  })}
                </span>
              </Show>
              <Button type="button" size="sm" variant="outline" class="h-auto min-h-8 whitespace-normal text-left text-xs" disabled={savingEntries()} onClick={() => void commitTrackingEntries(true)}>
                {t('localCount.saveAsCompleteTracking')}
              </Button>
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

      {/* Pending Dispatches and Pending Receipts */}
      <div id="opname-dispatch-panel" class="space-y-3 rounded-lg border border-border bg-card p-3.5">
        <div class="space-y-1">
          <h4 class="text-xs font-semibold text-foreground">
            {t('localCount.dispatchesSectionTitle')}
          </h4>
          <p class="max-w-prose text-xs text-muted-foreground">{t('localCount.dispatchGuidance')}</p>
        </div>

        <Show when={(props.line.legacy_dispatch_evidence ?? []).length > 0}>
          <details class="rounded-md border border-border px-3 py-2 text-xs">
            <summary class="cursor-pointer font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">{t('localCount.legacyDispatchEvidence')}</summary>
            <p class="mt-1 text-muted-foreground">{t('localCount.legacyDispatchExplanation')}</p>
            <ul class="mt-2 space-y-1 tabular-nums text-muted-foreground">
              <For each={props.line.legacy_dispatch_evidence}>{(evidence) => (
                <li><span class="font-mono font-medium text-foreground">{evidence.reference}</span> · {evidence.quantity} {props.line.unit} · {evidence.approved_by} · {evidence.approved_at}</li>
              )}</For>
            </ul>
          </details>
        </Show>

        <Show
          when={displayedIssues().length > 0}
          fallback={
            <p class="rounded-md border border-dashed border-border py-4 text-center text-xs text-muted-foreground">
              {t('localCount.noDispatchesYet')}
            </p>
          }
        >
          <div class="divide-y divide-border rounded-md border border-border">
            <For each={displayedIssues()}>
              {(issue, idx) => (
                <div class={['flex flex-wrap items-start justify-between gap-2 px-3 py-2.5 text-xs', editingIssue() === idx() ? 'bg-muted/50' : '']}>
                  <div class="min-w-48 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span class="font-mono font-semibold text-foreground break-all">
                        {issue.reference}
                      </span>
                      <Badge variant="outline" class="border-border px-1.5 py-0 text-[11px] font-medium text-muted-foreground">
                        {directionLabel(issue.direction)}
                      </Badge>
                      <Show when={issue.arrival_date}>
                        <span class="tabular-nums text-muted-foreground">{issue.arrival_date}</span>
                      </Show>
                    </div>
                    <div class={issue.recipient ? 'text-foreground' : 'text-muted-foreground italic'}>{issue.recipient || t('localCount.dispatchRecipientMissing')}</div>
                    <Show when={(issue.tracking_entries ?? []).length > 0 || issue.expiration_date || issue.notes}>
                      <div class="space-y-0.5 text-muted-foreground">
                        <For each={issue.tracking_entries}>{(entry) => (
                          <div class="tabular-nums"><span class="font-mono text-foreground">{entry.identifier}</span>: {entry.quantity} {props.line.unit}{entry.expiration_date ? ` · ${entry.expiration_date}` : ''}</div>
                        )}</For>
                        <Show when={issue.expiration_date}><div class="tabular-nums">{t('localCount.dispatchExpiration')}: {issue.expiration_date}</div></Show>
                        <Show when={issue.notes}><div class="break-words">{issue.notes}</div></Show>
                      </div>
                    </Show>
                  </div>
                  <div class="ml-auto flex items-center gap-1 shrink-0">
                    <span class="mr-1 whitespace-nowrap rounded border border-border bg-muted/50 px-2 py-0.5 font-mono tabular-nums">
                      {issue.direction === 'receipt' ? '−' : ''}{issue.quantity} {props.line.unit}
                    </span>
                    <Show when={canEditPending()}>
                      <Button type="button" variant="ghost" size="sm" class="h-8 px-2 text-xs text-muted-foreground" disabled={editingIssue() !== null} onClick={() => editDraftIssue(idx())}>{t('localCount.editDispatch')}</Button>
                      <button
                        type="button"
                        disabled={editingIssue() !== null}
                        aria-label={t('localCount.removeEntry')}
                        onClick={() => removeDraftIssue(idx())}
                        class={iconButtonClass}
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
          <div class="space-y-2">
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)]">
              <label class={[fieldLabelClass, 'col-span-2 sm:col-span-1']}>
                {t('localCount.pendingDirection')}
                <select class={fieldClass} value={newIssueDirection()} onChange={(e) => setNewIssueDirection(e.currentTarget.value as 'receipt' | 'dispatch')}>
                  <option value="dispatch">{t('localCount.pendingDirectionDispatch')}</option>
                  <option value="receipt">{t('localCount.pendingDirectionReceipt')}</option>
                </select>
              </label>
              <label for="dispatch-reference" class={[fieldLabelClass, 'col-span-2 sm:col-span-1']}>
                {t('localCount.dispatchRefLabel')}
                <input
                  id="dispatch-reference"
                  type="text"
                  class={[fieldClass, 'font-mono']}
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
              </label>
              <label class={[fieldLabelClass, 'col-span-2 sm:col-span-1']}>
                {newIssueDirection() === 'receipt' ? t('localCount.pendingSender') : t('localCount.dispatchRecipient')}
                <input class={fieldClass} value={newIssueRecipient()} onInput={(e) => setNewIssueRecipient(e.currentTarget.value)} />
              </label>
            </div>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <label for="dispatch-quantity" class={fieldLabelClass}>
                {t('localCount.dispatchQuantity')}
                <input
                  id="dispatch-quantity"
                  type="text"
                  inputmode="decimal"
                  class={[fieldClass, 'text-right font-mono tabular-nums']}
                  value={newIssueQty()}
                  onInput={(e) => setNewIssueQty(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addDraftIssue();
                    }
                  }}
                />
              </label>
              <Show when={newIssueDirection() === 'receipt'}>
                <label class={[fieldLabelClass, 'col-span-2 sm:col-span-1']}>
                  {t('localCount.pendingArrivalDate')}
                  <input type="date" class={[fieldClass, 'tabular-nums']} value={newIssueArrivalDate()} onInput={(e) => setNewIssueArrivalDate(e.currentTarget.value)} />
                </label>
              </Show>
              <label class={fieldLabelClass}>
                {t('localCount.dispatchExpiration')}
                <input type="date" class={[fieldClass, 'tabular-nums']} value={newIssueDate()} onInput={(e) => setNewIssueDate(e.currentTarget.value)} />
              </label>
            </div>
            <div class="grid gap-2 sm:grid-cols-2">
              <label class={fieldLabelClass}>
                {t('localCount.dispatchIdentifier')}
                <textarea class={['min-h-16 font-mono', textareaClass]} rows={2} placeholder={t('localCount.dispatchAllocationPlaceholder')} value={newIssueIdentifier()} onInput={(e) => setNewIssueIdentifier(e.currentTarget.value)} />
              </label>
              <label class={fieldLabelClass}>
                {t('localCount.dispatchNotes')}
                <input class={fieldClass} value={newIssueNotes()} onInput={(e) => setNewIssueNotes(e.currentTarget.value)} />
              </label>
            </div>
            <div class="flex flex-wrap justify-end gap-2">
              <Show when={editingIssue() !== null}>
                <Button type="button" variant="ghost" size="sm" class="h-9 text-xs" onClick={resetIssueForm}>{t('common.cancel')}</Button>
              </Show>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-9 gap-1 text-xs"
                onClick={addDraftIssue}
              >
                <Show when={editingIssue() === null} fallback={<IconCheck class="size-3.5" />}>
                  <IconPlus class="size-3.5" />
                </Show>
                <span>{editingIssue() === null ? t('localCount.addEntry') : t('localCount.applyDispatchEdit')}</span>
              </Button>
            </div>
          </div>

          <div class="flex justify-end border-t border-border pt-3">
            <Button
              type="button"
              size="sm"
              variant={issuesDirty() ? 'default' : 'outline'}
              class="h-8 gap-1.5 text-xs"
              disabled={savingIssues() || editingIssue() !== null}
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
      </div>
    </div>
  );
};

export const TrackingStep: Component<TrackingStepProps> = (props) => {
  const { t } = useI18n();

  const [filter, setFilter] = createSignal('');
  const [trackFilter, setTrackFilter] = createSignal<
    'all' | 'attention' | 'differences' | 'missing' | 'dispatches' | 'incomplete' | 'discrepancies'
  >('attention');
  const [mobileDetailOpen, setMobileDetailOpen] = createSignal(false);
  const [returnMode, setReturnMode] = createSignal<'release' | 'edit'>();
  const [returnReason, setReturnReason] = createSignal('');
  const [returning, setReturning] = createSignal(false);
  const [historyLoading, setHistoryLoading] = createSignal(false);
  const [historyError, setHistoryError] = createSignal('');
  const [latestExport, setLatestExport] = createSignal<number>();
  let returnRequest = 0;
  const openReturn = async (mode: 'release' | 'edit') => {
    const id = props.session.id;
    const revision = props.session.revision;
    const request = ++returnRequest;
    setReturnReason('');
    setLatestExport(undefined);
    setHistoryError('');
    setHistoryLoading(true);
    setReturnMode(mode);
    try {
      const result = await getStockExportHistory(id);
      if (request !== returnRequest || props.session.id !== id || props.session.revision !== revision || !returnMode()) return;
      if (!result.ok) { setHistoryError(result.message); return; }
      setLatestExport(result.data.find(entry => entry.revision === revision && entry.output_type === 'accurate_import')?.id);
    } catch (error) { if (request === returnRequest) setHistoryError(error instanceof Error ? error.message : t('localCount.requestFailed')); }
    finally { if (request === returnRequest) setHistoryLoading(false); }
  };
  const confirmReturn = async () => {
    const edit = returnMode() === 'edit';
    setReturning(true);
    try { if (await props.onReturn(edit, returnReason().trim() || undefined, latestExport())) setReturnMode(undefined); }
    finally { setReturning(false); }
  };

  const exportReadinessByLine = createMemo(() => new Map(props.readiness?.lines.map((line) => [line.line_id, line]) ?? []));

  const summary = createMemo(() => {
    let ready = 0;
    let attention = 0;
    let dispatches = 0;
    for (const line of props.lines) {
      const r = getLineReadiness(line);
      if (r.needsAttention || exportReadinessByLine().get(line.id)?.blockers.length || exportReadinessByLine().get(line.id)?.warnings.length) attention += 1;
      else ready += 1;
      dispatches += (line.pending_issues ?? []).length;
    }
    return { total: props.lines.length, ready, attention, dispatches };
  });

  const filteredLines = createMemo(() => {
    const q = filter().trim().toUpperCase();
    const mode = trackFilter();
    return props.lines.filter((line) => {
      const readiness = getLineReadiness(line);
      const difference = line.quantity_status === 'shortage' || line.quantity_status === 'surplus';
      const missing = line.quantity_status === 'missing_count' || (line.counted_qty === null && line.quantity_status !== 'fully_dispatched');
      const dispatches = (line.pending_issues ?? []).length > 0;
      const referenceIssue = props.referenceIssueCodes.has(line.item_code.toUpperCase());
      const exportReadiness = exportReadinessByLine().get(line.id);
      const exportIssue = !!(exportReadiness?.blockers.length || exportReadiness?.warnings.length);
      const discrepancy = readiness.status === 'qty_mismatch' || readiness.status === 'tracking_mismatch' || referenceIssue;
      if (mode === 'attention' && !(difference || missing || dispatches || readiness.needsAttention || referenceIssue || exportIssue)) return false;
      if (mode === 'differences' && !difference) return false;
      if (mode === 'missing' && !missing) return false;
      if (mode === 'dispatches' && !dispatches) return false;
      if (mode === 'incomplete' && !readiness.needsAttention) return false;
      if (mode === 'discrepancies' && !discrepancy) return false;
      if (!q) return true;
      return `${line.item_code} ${line.item_name}`.toUpperCase().includes(q);
    });
  });

  const selectedLine = createMemo(() => {
    const id = props.selectedLineId;
    if (id !== null) {
      const found = filteredLines().find((l) => l.id === id);
      if (found) return found;
    }
    return filteredLines()[0];
  });

  const handleSelectItem = (id: number) => {
    props.onSelectLine(id);
    setMobileDetailOpen(true);
  };

  const renderRowBadge = (line: StockCountLine) => {
    const r = getLineReadiness(line);
    const exportReadiness = exportReadinessByLine().get(line.id);
    if (exportReadiness?.blockers.length) return <Badge variant="error" class="text-[11px] tabular-nums">{t('localCount.needsAttentionCount', { count: exportReadiness.blockers.length })}</Badge>;
    if (exportReadiness?.warnings.length) return <Badge variant="warning" class="text-[11px] tabular-nums">{t('localCount.needsAttentionCount', { count: exportReadiness.warnings.length })}</Badge>;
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
    if (r.status === 'missing_expiration') {
      return <Badge variant="warning" class="text-[11px]">{t('localCount.expirationMissing')}</Badge>;
    }
    if (r.status === 'pending_tracking') {
      return <Badge variant="warning" class="text-[11px]">{t('localCount.dispatchTrackingReview')}</Badge>;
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
    if (r.status === 'tracking_mismatch') {
      return <Badge variant="warning" class="text-[11px]">{t('localCount.statusTrackingMismatch')}</Badge>;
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

      <Card id="opname-allocation-card" class="border-border">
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
              <Badge variant="outline" class="border-border">
                {t('localCount.pendingDispatchesCount', {
                  count: summary().dispatches,
                })}
              </Badge>
            </div>
          </div>

          <div class="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div class="inline-flex min-w-0 flex-wrap gap-0.5 rounded-lg border border-border bg-muted/50 p-1">
              <For each={['attention', 'differences', 'missing', 'dispatches', 'incomplete', 'discrepancies', 'all'] as const}>{(mode) => (
                <button type="button" onClick={() => setTrackFilter(mode)} aria-pressed={trackFilter() === mode ? 'true' : 'false'}
                  class={['min-h-7 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', trackFilter() === mode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground']}>
                  {t(`localCount.reviewFilter_${mode}`)}
                </button>
              )}</For>
            </div>

            <div class="relative flex items-center lg:w-72 lg:shrink-0">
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
                  <p class="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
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
                              {t('localCount.proposedReconciled')}:{' '}
                              <strong class="text-foreground">
                                {line().proposed_reconciled_qty ?? '—'}
                              </strong>
                            </span>
                          </div>
                          <Show when={line().quantity_status}><p class="mt-1 text-xs tabular-nums text-muted-foreground">{t(`localCount.quantity_${line().quantity_status!}`)} · {t('localCount.quantityVariance')}: {line().variance ?? '—'} {line().unit}</p></Show>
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
                  <div class="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border py-12 text-center text-muted-foreground">
                    <IconPackage class="size-8 opacity-50" />
                    <p class="text-xs max-w-xs">
                      {t('localCount.selectItemPrompt')}
                    </p>
                  </div>
                }
              >
                {(line) => (
                  <div ref={props.onItemTarget} class="space-y-4"><LineTrackingEditor
                    line={line()}
                    session={props.session}
                    canWrite={props.canWrite}
                    canReview={props.canReview}
                    onSaveTrackingType={props.onSaveTrackingType}
                    onSaveTrackingEntries={props.onSaveTrackingEntries}
                    onSaveExpirationRequired={props.onSaveExpirationRequired}
                    onSaveExpirationEntries={props.onSaveExpirationEntries}
                    onSavePendingIssues={props.onSavePendingIssues}
                    onValidationError={props.onValidationError}
                    onSaveNotes={props.onSaveNotes}
                  /></div>
                )}
              </Show>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Completion & Export Footer */}
      <div id="opname-lifecycle-actions" class="flex flex-wrap items-center justify-between gap-2">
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
          <Show when={props.session.status === 'submitted'}>
            <p class="text-xs text-muted-foreground">{t('localCount.verifyBlockers', { count: props.lines.filter((line) => line.counted_qty === null && line.quantity_status !== 'fully_dispatched').length })}</p>
          </Show>
          <Show when={(props.session.status === 'submitted' || props.session.status === 'verified') && !props.canReview}><p class="text-xs text-muted-foreground">{t('localCount.reviewPermissionNotice')}</p></Show>
          <Show when={props.session.status === 'active' && props.session.is_lock_owner && props.canWrite}>
            <Button type="button" size="sm" class="h-9 text-xs" disabled={props.submitBlocked} onClick={() => void props.onSubmit()}>{t('localCount.submitForReview')}</Button>
            <Show when={props.submitBlocked && !props.lifecycleBusy}><p class="text-xs text-muted-foreground">{t('localCount.resolveQueue')}</p></Show>
          </Show>
          <Show when={(props.session.status === 'submitted' || props.session.status === 'verified') && props.canReview}>
            <Button type="button" variant="outline" size="sm" class="h-9 text-xs" disabled={props.lifecycleBusy} onClick={() => void openReturn('release')}>{t('localCount.returnForCorrection')}</Button>
            <Show when={props.canWrite}><Button type="button" variant="outline" size="sm" class="h-9 text-xs" disabled={props.lifecycleBusy} onClick={() => void openReturn('edit')}>{t('localCount.returnAndEdit')}</Button></Show>
            <Show when={props.session.status === 'submitted'}><Button type="button" size="sm" class="h-9 text-xs" disabled={props.lifecycleBusy || props.lines.some((line) => line.counted_qty === null && line.quantity_status !== 'fully_dispatched')} onClick={() => void props.onVerify()}>{t('localCount.verifySession')}</Button></Show>
          </Show>
        </div>
      </div>
      <AlertDialog open={!!returnMode()} onOpenChange={(open) => { if (!open && !returning()) { returnRequest++; setReturnMode(undefined); } }}>
        <AlertDialogContent>
          <AlertDialogTitle>{returnMode() === 'edit' ? t('localCount.returnAndEdit') : t('localCount.returnForCorrection')}</AlertDialogTitle>
          <AlertDialogDescription>{returnMode() === 'edit' ? t('localCount.returnEditDescription') : t('localCount.returnReleaseDescription')}</AlertDialogDescription>
          <Show when={historyLoading()}><p class="text-sm text-muted-foreground">{t('common.loading')}</p></Show>
          <Show when={historyError()}>{error => <p role="alert" class="text-sm">{error()}</p>}</Show>
          <Show when={latestExport()}><p class="rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-100">{t('localCount.exportReturnWarning')}</p></Show>
          <label class="block space-y-1 text-sm"><span class="font-medium">{t('localCount.returnReason')}</span><textarea class="min-h-20 w-full rounded-md border border-input bg-background p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={returnReason()} onInput={(event) => setReturnReason(event.currentTarget.value)} /></label>
          <div class="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={returning()} onClick={() => { returnRequest++; setReturnMode(undefined); }}>{t('common.cancel')}</Button>
            <Button type="button" disabled={returning() || historyLoading() || !!historyError()} onClick={() => void confirmReturn()}>{t('common.confirm')}</Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
