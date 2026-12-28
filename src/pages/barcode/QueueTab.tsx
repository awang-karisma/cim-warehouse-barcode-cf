import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onSettled,
  Show,
  type Component,
} from 'solid-js';
import * as api from '~/api';
import { ExcelColumnImporter, type ExcelImportReview } from '~/components/ExcelColumnImporter';
import { CloudQueuePanel } from '~/components/barcode/CloudQueuePanel';
import { DataTable } from '~/components/DataTable';
import {
  IconLoader2,
  IconPlus,
  IconScan,
  IconTrash,
} from '~/components/icons';
import { Button } from '~/components/ui/button';
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
import { useI18n } from '~/i18n';
import { QTY_MODE } from '~/domain';
import type { BarcodeQueueItem } from '~/lib/barcode-queue-db';
import { ApiError, unwrapWarehouseResult } from '~/lib/warehouse-result';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';
import type { StockCountCatalogItem } from '~/types';
import { QueuePrintPlan } from './QueuePrintPlan';

export interface QueueTabProps {
  onGoToPreview: () => void;
}

const QueueCell: Component<{
  item: BarcodeQueueItem;
  field: 'itemNo' | 'itemName' | 'barcode' | 'quantity' | 'unit';
  label: string;
  disabled: boolean;
  onEditing: (active: boolean) => void;
  onError: (error: unknown) => void;
}> = (props) => {
  const ws = useBarcodeWorkspace();
  const { t } = useI18n();
  const [draft, setDraft] = createSignal(() => String(props.item[props.field]));
  const [invalidItem, setInvalidItem] = createSignal<number>();
  let editing = false;
  let editingId = 0;
  let initialValue = '';
  const commit = () => {
    if (!editing) return;
    editing = false;
    const value = draft();
    const id = editingId;
    if (props.field === 'quantity') {
      const number = Number(value);
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1) {
        setInvalidItem(id);
        setDraft(String(props.item.quantity));
      } else if (value !== initialValue) {
        void ws.updateItemField(id, 'quantity', number).then(() => {
          setInvalidItem((current) => current === id ? undefined : current);
        }).catch(props.onError);
      } else {
        setInvalidItem(undefined);
      }
    } else if (value !== initialValue) {
      void ws.updateItemField(id, props.field, value).catch(props.onError);
    }
    props.onEditing(false);
  };
  return <>
    <input type="text" inputmode={props.field === 'quantity' ? 'numeric' : undefined} class={['bp-cell-input bp-tabular min-h-11 w-full px-2 py-1 text-sm md:min-h-0 md:text-xs', { 'font-mono': props.field === 'itemNo' || props.field === 'barcode' }]} aria-label={props.label} aria-invalid={invalidItem() === props.item.id ? 'true' : undefined} value={draft()} disabled={props.disabled} onFocus={(event) => { editing = true; editingId = props.item.id; initialValue = event.currentTarget.value; props.onEditing(true); }} onInput={(event) => setDraft(event.currentTarget.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
    <Show when={invalidItem() === props.item.id}><p class="mt-1 text-xs text-destructive" role="alert">{t('barcode.invalidQuantity')}</p></Show>
  </>;
};

export const QueueTab: Component<QueueTabProps> = (props) => {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();

  let searchInputRef: HTMLInputElement | undefined;
  let searchContainerRef: HTMLDivElement | undefined;
  let debounceTimer: number | undefined;
  let searchRequestId = 0;

  const [searchQuery, setSearchQuery] = createSignal('');
  const [searchResults, setSearchResults] = createSignal<StockCountCatalogItem[]>(
    [],
  );
  const [searchMessage, setSearchMessage] = createSignal<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [isSearching, setIsSearching] = createSignal(false);
  const [isPopupOpen, setIsPopupOpen] = createSignal(false);
  const [highlightedIndex, setHighlightedIndex] = createSignal(-1);
  const [page, setPage] = createSignal(1);
  const [pageRows, setPageRows] = createSignal<BarcodeQueueItem[]>([]);
  const [showImport, setShowImport] = createSignal(false);
  const [showCloud, setShowCloud] = createSignal(false);
  const [importMode, setImportMode] = createSignal<'append' | 'replace'>('append');
  const [importBase, setImportBase] = createSignal<{ owner: string; revision: number; count: number }>();
  const [queueNotice, setQueueNotice] = createSignal<{ error: boolean; text: string }>();
  let pageRequest = 0;
  let displayedOwner: string | undefined;
  let editing = false;
  let deferredRows: BarcodeQueueItem[] | undefined;
  const reportError = (error: unknown) => setQueueNotice({ error: true, text: error instanceof Error ? error.message : t('barcode.queueStorageError') });
  // Runs from the importer's commit button, not a tracked scope: every read is a
  // point-in-time snapshot, so reading signals after an await is intended.
  const commitImport = async (review: ExcelImportReview) => {
    const base = importBase();
    const current = ws.queueSummary();
    const mode = importMode();
    if (!base || !current || base.owner !== ws.queueOwner()) throw new Error(t('barcode.queueStorageError'));
    try {
      await ws.commitQueueImport(mode === 'replace' ? base.revision : current.revision, (owner, revision) => {
        if (owner !== base.owner) throw new Error(t('barcode.queueStorageError'));
        return review.commitBarcode(owner, mode, revision);
      });
      if (base.owner !== ws.queueOwner()) return;
      if (mode === 'replace') setPage(1);
      setShowImport(false);
      setQueueNotice({ error: false, text: t('barcode.importedRows', { count: review.rowCount }) });
    } catch (error) {
      if (base.owner === ws.queueOwner()) {
        const fresh = await ws.refreshQueue().catch(() => undefined);
        if (fresh) setImportBase({ owner: base.owner, revision: fresh.revision, count: fresh.rowCount });
        reportError(error);
      }
      throw error;
    }
  };
  const setEditing = (value: boolean) => {
    editing = value;
    if (!value && deferredRows) { setPageRows(deferredRows); deferredRows = undefined; }
  };
  const openImport = () => {
    const summary = ws.queueSummary();
    const owner = ws.queueOwner();
    if (!summary || !owner) return;
    setImportMode('append');
    setImportBase({ owner, revision: summary.revision, count: summary.rowCount });
    setShowImport(true);
    setQueueNotice(undefined);
  };
  createEffect(
    () => [ws.queueOwner(), ws.queueSummary()?.revision, ws.queueSummary()?.rowCount, ws.queueReady(), page()] as const,
    ([owner, revision, count, ready, selectedPage]) => {
      const request = ++pageRequest;
      if (owner !== displayedOwner) {
        displayedOwner = owner; deferredRows = undefined; editing = false;
        setPageRows([]); setShowImport(false); setShowCloud(false); setQueueNotice(undefined);
        if (selectedPage !== 1) { setPage(1); return; }
      }
      if (!owner || revision === undefined || !ready) { setPageRows([]); return; }
      const last = Math.max(1, Math.ceil((count ?? 0) / 100));
      if (selectedPage > last) { setPage(last); return; }
      void ws.readPage(selectedPage, revision).then((rows) => {
        if (request !== pageRequest) return;
        if (editing) deferredRows = rows; else setPageRows(rows);
      }).catch((error: unknown) => { if (request === pageRequest) reportError(error); });
    },
  );

  onSettled(() => {
    return () => { clearTimeout(debounceTimer); pageRequest++; };
  });

  createEffect(
    () => isPopupOpen(),
    (open) => {
      if (!open) return;
      const handleOutsideClick = (e: MouseEvent) => {
        if (
          searchContainerRef &&
          !searchContainerRef.contains(e.target as Node)
        ) {
          setIsPopupOpen(false);
          setHighlightedIndex(-1);
        }
      };
      document.addEventListener('mousedown', handleOutsideClick);
      return () => {
        document.removeEventListener('mousedown', handleOutsideClick);
      };
    },
  );

  const queueStats = createMemo(() => ({
    totalCount: ws.queueSummary()?.rowCount ?? 0,
    selectedCount: ws.queueSummary()?.selectedCount ?? 0,
    labelCount: ws.qtyMode() === QTY_MODE.MULTIPLY ? (ws.queueSummary()?.selectedCopies ?? 0) : (ws.queueSummary()?.selectedCount ?? 0),
  }));

  const isAllSelected = createMemo(
    () =>
      queueStats().totalCount > 0 &&
      queueStats().selectedCount === queueStats().totalCount,
  );

  // Scanner intake: adds run one at a time in scan order and wait behind any other
  // queue write, so the input never has to be disabled while IndexedDB is busy.
  const [pendingScans, setPendingScans] = createSignal(0);
  let intake: Promise<void> = Promise.resolve();
  const enqueueIntake = (task: () => Promise<void>) => {
    intake = intake.then(task).catch((error: unknown) => { reportError(error); });
  };
  const clearSuggestions = () => {
    clearTimeout(debounceTimer);
    ++searchRequestId;
    setIsSearching(false);
    setSearchResults([]);
    setIsPopupOpen(false);
    setSearchMessage(null);
    setHighlightedIndex(-1);
  };
  const resetSearchUi = () => {
    clearSuggestions();
    setSearchQuery('');
  };
  const addCatalogItem = async (it: StockCountCatalogItem) => {
    await ws.addItemWhenIdle({ itemNo: it.item_code, itemName: it.item_name, barcode: it.item_code, quantity: 1, unit: it.unit ?? '' });
  };

  const addInventoryItemToList = (it: StockCountCatalogItem) => {
    resetSearchUi();
    searchInputRef?.focus();
    enqueueIntake(() => addCatalogItem(it));
  };

  const scanCode = (code: string) => {
    resetSearchUi();
    const scanRequest = searchRequestId;
    // Start the lookup now so scans overlap on the network; only the adds are ordered.
    const lookup = api.searchLocalItems(code).then(unwrapWarehouseResult);
    lookup.catch(() => {});
    setPendingScans((n) => n + 1);
    enqueueIntake(async () => {
      try {
        let items: StockCountCatalogItem[];
        try {
          items = (await lookup).items;
        } catch (error) {
          setSearchMessage({ text: error instanceof ApiError ? error.message : t('barcode.searchError'), isError: true });
          return;
        }
        if (items.length === 0) {
          setSearchMessage({ text: t('barcode.itemNotFound'), isError: false });
        } else {
          const exact = items.find((item) => item.item_code.toLowerCase() === code.toLowerCase());
          if (exact || items.length === 1) {
            await addCatalogItem(exact ?? items[0]);
            return;
          }
          if (scanRequest !== searchRequestId || searchInputRef?.value) return;
          setSearchQuery(code);
          setSearchResults(items);
          setIsPopupOpen(true);
          setHighlightedIndex(0);
        }
      } finally {
        setPendingScans((n) => n - 1);
      }
    });
  };

  const executeSearch = async (q: string) => {
    const requestID = ++searchRequestId;
    setIsSearching(true);
    setSearchMessage(null);
    try {
      const result = unwrapWarehouseResult(await api.searchLocalItems(q));
      if (requestID !== searchRequestId) return;
      if (result.items.length === 0) {
        setSearchResults([]);
        setIsPopupOpen(false);
        setHighlightedIndex(-1);
      } else {
        setSearchResults(result.items);
        setIsPopupOpen(true);
        setHighlightedIndex(0);
      }
    } catch {
      if (requestID !== searchRequestId) return;
      setSearchResults([]);
      setIsPopupOpen(false);
      setHighlightedIndex(-1);
    } finally {
      if (requestID === searchRequestId) setIsSearching(false);
    }
  };

  const handleSearchInput = (e: InputEvent) => {
    const value = (e.currentTarget as HTMLInputElement).value;
    clearSuggestions();
    setSearchQuery(value);
    const query = value.trim();
    if (query.length >= 2) {
      debounceTimer = window.setTimeout(() => void executeSearch(query), 250);
    }
  };

  const handleSearchKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      if (!isPopupOpen() || searchResults().length === 0) return;
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % searchResults().length);
      return;
    }

    if (e.key === 'ArrowUp') {
      if (!isPopupOpen() || searchResults().length === 0) return;
      e.preventDefault();
      setHighlightedIndex(
        (prev) =>
          (prev - 1 + searchResults().length) % searchResults().length,
      );
      return;
    }

    if (e.key === 'Escape') {
      if (isPopupOpen()) {
        e.preventDefault();
        setIsPopupOpen(false);
        setHighlightedIndex(-1);
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const val = (e.currentTarget as HTMLInputElement).value.trim();
      if (!val) return;

      const idx = highlightedIndex();
      if (isPopupOpen() && idx >= 0 && idx < searchResults().length) {
        addInventoryItemToList(searchResults()[idx]);
      } else {
        scanCode(val);
      }
    }
  };

  return (
    <div class="bp-queue-stack no-print">
      <div class="bp-bench-band">
        <section class="bp-intake-pane" aria-labelledby="bp-intake-label">
          <label
            id="bp-intake-label"
            for="barcode-quick-scan"
            class="bp-intake-label"
          >
            <IconScan class="size-4 shrink-0" />
            <span>{t('barcode.quickScan')}</span>
          </label>

          <div ref={searchContainerRef} class="bp-intake-control">
            <input
              id="barcode-quick-scan"
              ref={searchInputRef}
              type="text"
              disabled={!ws.queueReady()}
              value={searchQuery()}
              onInput={handleSearchInput}
              onKeyDown={handleSearchKeyDown}
              placeholder={t('barcode.scanPlaceholder')}
              aria-describedby="bp-intake-help"
              class="bp-intake-input"
            />
            <Show when={isSearching() || pendingScans() > 0}>
              <IconLoader2 class="absolute right-2.5 top-3 size-4 animate-spin text-muted-foreground" />
            </Show>

            <Show when={isPopupOpen() && searchResults().length > 0}>
              <div class="bp-search-results">
                <For each={searchResults()}>
                  {(it, idx) => (
                    <button
                      type="button"
                      disabled={!ws.queueReady()}
                      data-highlighted={highlightedIndex() === idx()}
                      onClick={() => addInventoryItemToList(it)}
                      class="bp-search-result-btn"
                    >
                      <span class="font-medium text-sm text-foreground">
                        {it.item_name}
                      </span>
                      <span class="bp-mono text-muted-foreground">
                        {it.item_code}
                      </span>
                    </button>
                  )}
                </For>
              </div>
            </Show>
          </div>

          <p id="bp-intake-help" class="bp-intake-help">
            {t('barcode.scanHelp')}
          </p>

          <Show when={searchMessage()}>
            {(msg) => (
              <div
                class={
                  msg().isError
                    ? 'bp-intake-feedback bp-intake-feedback--error'
                    : 'bp-intake-feedback'
                }
                role={msg().isError ? 'alert' : 'status'}
              >
                {msg().text}
              </div>
            )}
          </Show>
        </section>

        <QueuePrintPlan
          selectedCount={queueStats().selectedCount}
          labelCount={queueStats().labelCount}
          onGoToPreview={props.onGoToPreview}
        />
      </div>

      <section class="bp-queue-section" aria-labelledby="bp-queue-heading">
        <div class="bp-queue-toolbar">
          <h2 id="bp-queue-heading" class="bp-section-heading">
            {t('barcode.printQueue')}
          </h2>

          <div class="bp-queue-actions">
            <Button
              id="barcode-add-row"
              size="sm"
              onClick={() => void ws.addItem().catch(reportError)}
              disabled={!ws.queueReady() || ws.queueBusy()}
              class="h-9 gap-1.5"
            >
              <IconPlus class="size-3.5" />
              <span>{t('barcode.addRow')}</span>
            </Button>
            <Button id="barcode-import-excel" variant="outline" size="sm" class="h-9" disabled={!ws.queueReady() || ws.queueBusy()} onClick={() => showImport() ? setShowImport(false) : openImport()}>{t('barcode.importExcel')}</Button>
            <Button id="barcode-cloud-copy" type="button" variant="outline" size="sm" class="h-9" disabled={!ws.queueReady() || ws.queueBusy()} onClick={() => setShowCloud(!showCloud())}>{t('barcode.cloudCopy')}</Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void ws.toggleSelectAll(!isAllSelected()).catch(reportError)}
              disabled={!ws.queueReady() || ws.queueBusy() || queueStats().totalCount === 0}
              class="h-9"
            >
              {isAllSelected()
                ? t('barcode.deselectAll')
                : t('barcode.selectAll')}
            </Button>

            <Show when={queueStats().totalCount > 0}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void ws.clearItems().catch(reportError)}
                disabled={!ws.queueReady() || ws.queueBusy()}
                class="h-9 text-destructive hover:bg-destructive/10 gap-1.5"
              >
                <IconTrash class="size-3.5" />
                <span>{t('barcode.clearAll')}</span>
              </Button>
            </Show>
          </div>
        </div>
        <CloudQueuePanel open={showCloud()} />

        <Show when={ws.queueError()}>{(error) => <p class="text-sm text-destructive" role="alert">{error()}</p>}</Show>
        <Show when={queueNotice()}>{(notice) => <p class={notice().error ? 'text-sm text-destructive' : 'text-sm'} role={notice().error ? 'alert' : 'status'}>{notice().text}</p>}</Show>
        <Show when={showImport()}>
          <div id="barcode-import-panel" class="space-y-3 border-t border-border p-4">
            <fieldset class="flex flex-wrap gap-4 text-sm" disabled={ws.queueBusy()}>
              <label><input type="radio" name="barcode-import-mode" checked={importMode() === 'append'} onChange={() => setImportMode('append')} /> {t('barcode.appendQueue')}</label>
              <label><input type="radio" name="barcode-import-mode" checked={importMode() === 'replace'} onChange={() => {
                const summary = ws.queueSummary(); const owner = ws.queueOwner();
                if (summary && owner) setImportBase({ owner, revision: summary.revision, count: summary.rowCount });
                setImportMode('replace');
              }} /> {t('barcode.replaceQueue')}</label>
            </fieldset>
            <Show when={importMode() === 'replace'}><p class="text-sm tabular-nums">{t('barcode.replaceWarning', { count: importBase()?.count ?? 0 })}</p></Show>
            <ExcelColumnImporter destination="barcode" submitLabel={importMode() === 'replace' ? t('barcode.replaceQueue') : t('barcode.appendQueue')} disabled={!ws.queueReady() || ws.queueBusy()} onCommit={commitImport} />
          </div>
        </Show>
        <Show when={queueStats().totalCount > 0} fallback={<div class="bp-queue-empty">{t('barcode.emptyQueue')}</div>}>
          <ul class="divide-y divide-border border-y border-border md:hidden">
            <For each={pageRows()} keyed={false}>{(item, index) => (
              <li class={['space-y-2 px-2 py-3', { 'bp-row-unselected': !item().selected }]}>
                <label class="flex min-h-11 min-w-0 items-center gap-3">
                  <input type="checkbox" class="size-4 shrink-0" checked={item().selected} disabled={!ws.queueReady() || ws.queueBusy()} aria-label={t('barcode.selectQueueRow', { code: item().itemNo.trim() || String((page() - 1) * 100 + index + 1) })} onChange={(event) => void ws.updateItemField(item().id, 'selected', event.currentTarget.checked).catch(reportError)} />
                  <span class="grid min-w-0 gap-1">
                    <span class="bp-mono break-all font-semibold">{item().itemNo}</span>
                    <span class="break-words text-sm">{item().itemName || t('barcode.colItemName')}</span>
                  </span>
                </label>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <p class="text-xs text-muted-foreground">{t('barcode.colQuantity')}</p>
                    <QueueCell item={item()} field="quantity" label={t('barcode.colQuantity')} disabled={!ws.queueReady() || ws.queueBusy()} onEditing={setEditing} onError={reportError} />
                  </div>
                  <div class="min-w-0">
                    <p class="text-xs text-muted-foreground">{t('barcode.colUnit')}</p>
                    <p class="bp-mono break-words py-1">{item().unit || '-'}</p>
                  </div>
                </div>
                <details class="border-t border-border">
                  <summary class="min-h-11 cursor-pointer py-3 text-sm font-medium">{t('common.edit')}</summary>
                  <div class="grid gap-2">
                    <For each={['itemNo', 'itemName', 'barcode', 'unit'] as const}>{(field) => {
                      const labels = { itemNo: 'barcode.colItemCode', itemName: 'barcode.colItemName', barcode: 'barcode.colBarcode', unit: 'barcode.colUnit' } as const;
                      return <div>
                        <p class="text-xs text-muted-foreground">{t(labels[field])}</p>
                        <QueueCell item={item()} field={field} label={t(labels[field])} disabled={!ws.queueReady() || ws.queueBusy()} onEditing={setEditing} onError={reportError} />
                      </div>;
                    }}</For>
                    <Button variant="ghost" class="min-h-11 justify-self-start text-destructive" disabled={!ws.queueReady() || ws.queueBusy()} onClick={() => void ws.deleteItem(item().id).catch(reportError)}>{t('barcode.deleteRow')}</Button>
                  </div>
                </details>
              </li>
            )}</For>
          </ul>
          <div class="hidden md:block">
          <DataTable class="min-w-[760px]">
            <TableHeader><TableRow>
              <TableHead class="w-10 text-center"><input type="checkbox" checked={isAllSelected()} aria-label={isAllSelected() ? t('barcode.deselectAll') : t('barcode.selectAll')} disabled={!ws.queueReady() || ws.queueBusy()} onChange={(event) => void ws.toggleSelectAll(event.currentTarget.checked).catch(reportError)} /></TableHead>
              <TableHead class="w-32">{t('barcode.colItemCode')}</TableHead><TableHead class="min-w-[180px]">{t('barcode.colItemName')}</TableHead><TableHead class="w-36">{t('barcode.colBarcode')}</TableHead><TableHead class="w-24">{t('barcode.colQuantity')}</TableHead><TableHead class="w-24">{t('barcode.colUnit')}</TableHead><TableHead class="w-12" />
            </TableRow></TableHeader>
            <TableBody><For each={pageRows()} keyed={false}>{(item, index) => <TableRow class={item().selected ? '' : 'bp-row-unselected'}>
              <TableCell class="text-center"><input type="checkbox" checked={item().selected} disabled={!ws.queueReady() || ws.queueBusy()} aria-label={t('barcode.selectQueueRow', { code: item().itemNo.trim() || String((page() - 1) * 100 + index + 1) })} onChange={(event) => void ws.updateItemField(item().id, 'selected', event.currentTarget.checked).catch(reportError)} /></TableCell>
              <TableCell class="p-2"><QueueCell item={item()} field="itemNo" label={t('barcode.colItemCode')} disabled={!ws.queueReady() || ws.queueBusy()} onEditing={setEditing} onError={reportError} /></TableCell>
              <TableCell class="p-2"><QueueCell item={item()} field="itemName" label={t('barcode.colItemName')} disabled={!ws.queueReady() || ws.queueBusy()} onEditing={setEditing} onError={reportError} /></TableCell>
              <TableCell class="p-2"><QueueCell item={item()} field="barcode" label={t('barcode.colBarcode')} disabled={!ws.queueReady() || ws.queueBusy()} onEditing={setEditing} onError={reportError} /></TableCell>
              <TableCell class="p-2"><QueueCell item={item()} field="quantity" label={t('barcode.colQuantity')} disabled={!ws.queueReady() || ws.queueBusy()} onEditing={setEditing} onError={reportError} /></TableCell>
              <TableCell class="p-2"><QueueCell item={item()} field="unit" label={t('barcode.colUnit')} disabled={!ws.queueReady() || ws.queueBusy()} onEditing={setEditing} onError={reportError} /></TableCell>
              <TableCell class="text-center p-2"><button type="button" disabled={!ws.queueReady() || ws.queueBusy()} onClick={() => void ws.deleteItem(item().id).catch(reportError)} aria-label={t('barcode.deleteRow')} title={t('barcode.deleteRow')}><IconTrash class="size-3.5" /></button></TableCell>
            </TableRow>}</For></TableBody>
          </DataTable>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 p-3 text-sm tabular-nums">
            <span>{t('barcode.queueRows', { first: (page() - 1) * 100 + 1, last: Math.min(page() * 100, queueStats().totalCount), total: queueStats().totalCount })}</span>
            <div class="flex gap-2"><Button size="sm" variant="outline" disabled={!ws.queueReady() || ws.queueBusy() || page() <= 1} onClick={() => setPage(page() - 1)}>{t('barcode.previousPage')}</Button><Button size="sm" variant="outline" disabled={!ws.queueReady() || ws.queueBusy() || page() * 100 >= queueStats().totalCount} onClick={() => setPage(page() + 1)}>{t('barcode.nextPage')}</Button></div>
          </div>
        </Show>
      </section>
    </div>
  );
};
