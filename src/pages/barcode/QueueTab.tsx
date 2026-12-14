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
import { printCopyCount } from '~/lib/barcode-print-layout';
import { ApiError, unwrapWarehouseResult } from '~/lib/warehouse-result';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';
import type { StockCountCatalogItem } from '~/types';
import { QueuePrintPlan } from './QueuePrintPlan';

export interface QueueTabProps {
  onGoToPreview: () => void;
}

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

  onSettled(() => {
    return () => clearTimeout(debounceTimer);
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

  const queueStats = createMemo(() => {
    const items = ws.items();
    const mode = ws.qtyMode();
    let selectedCount = 0;
    let labelCount = 0;
    for (const item of items) {
      if (item.selected) {
        selectedCount++;
        labelCount += printCopyCount(item.quantity, mode);
      }
    }
    return {
      totalCount: items.length,
      selectedCount,
      labelCount,
    };
  });

  const isAllSelected = createMemo(
    () =>
      queueStats().totalCount > 0 &&
      queueStats().selectedCount === queueStats().totalCount,
  );

  const addInventoryItemToList = (it: StockCountCatalogItem) => {
    ws.addItem({
      itemNo: it.item_code,
      itemName: it.item_name,
      barcode: it.item_code,
      quantity: 1,
    });
    setSearchQuery('');
    setSearchResults([]);
    setIsPopupOpen(false);
    setSearchMessage(null);
    setHighlightedIndex(-1);
    searchInputRef?.focus();
  };

  const executeSearch = async (q: string, fromEnter: boolean) => {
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
        if (fromEnter) {
          setSearchMessage({
            text: t('barcode.itemNotFound'),
            isError: false,
          });
        }
      } else if (result.items.length === 1 && fromEnter) {
        addInventoryItemToList(result.items[0]);
      } else {
        setSearchResults(result.items);
        setIsPopupOpen(true);
        setHighlightedIndex(0);
      }
    } catch (error) {
      setSearchResults([]);
      setIsPopupOpen(false);
      setHighlightedIndex(-1);
      if (fromEnter) {
        setSearchMessage({
          text:
            error instanceof ApiError
              ? error.message
              : t('barcode.searchError'),
          isError: true,
        });
      }
    } finally {
      if (requestID === searchRequestId) setIsSearching(false);
    }
  };

  const handleSearchInput = (e: InputEvent) => {
    const value = (e.currentTarget as HTMLInputElement).value;
    setSearchQuery(value);
    clearTimeout(debounceTimer);
    if (value.trim().length >= 2) {
      debounceTimer = window.setTimeout(
        () => void executeSearch(value.trim(), false),
        250,
      );
    } else {
      setSearchResults([]);
      setIsPopupOpen(false);
      setSearchMessage(null);
      setHighlightedIndex(-1);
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
      const val = searchQuery().trim();
      if (!val) return;

      const idx = highlightedIndex();
      if (isPopupOpen() && idx >= 0 && idx < searchResults().length) {
        addInventoryItemToList(searchResults()[idx]);
      } else {
        void executeSearch(val, true);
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
              value={searchQuery()}
              onInput={handleSearchInput}
              onKeyDown={handleSearchKeyDown}
              placeholder={t('barcode.scanPlaceholder')}
              aria-describedby="bp-intake-help"
              class="bp-intake-input"
            />
            <Show when={isSearching()}>
              <IconLoader2 class="absolute right-2.5 top-3 size-4 animate-spin text-muted-foreground" />
            </Show>

            <Show when={isPopupOpen() && searchResults().length > 0}>
              <div class="bp-search-results">
                <For each={searchResults()}>
                  {(it, idx) => (
                    <button
                      type="button"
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
              onClick={() => ws.addItem()}
              class="h-9 gap-1.5"
            >
              <IconPlus class="size-3.5" />
              <span>{t('barcode.addRow')}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => ws.toggleSelectAll(!isAllSelected())}
              class="h-9"
            >
              {isAllSelected()
                ? t('barcode.deselectAll')
                : t('barcode.selectAll')}
            </Button>

            <Show when={ws.items().length > 0}>
              <Button
                variant="ghost"
                size="sm"
                onClick={ws.clearItems}
                class="h-9 text-destructive hover:bg-destructive/10 gap-1.5"
              >
                <IconTrash class="size-3.5" />
                <span>{t('barcode.clearAll')}</span>
              </Button>
            </Show>
          </div>
        </div>

        <Show
          when={ws.items().length > 0}
          fallback={<div class="bp-queue-empty">{t('barcode.emptyQueue')}</div>}
        >
          <DataTable class="min-w-[840px]">
            <TableHeader>
              <TableRow>
                <TableHead class="w-10 text-center">
                  <input
                    type="checkbox"
                    checked={isAllSelected()}
                    aria-label={
                      isAllSelected()
                        ? t('barcode.deselectAll')
                        : t('barcode.selectAll')
                    }
                    onChange={(e) =>
                      ws.toggleSelectAll(e.currentTarget.checked)
                    }
                    class="rounded border-border text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </TableHead>
                <TableHead class="w-32">{t('barcode.colItemCode')}</TableHead>
                <TableHead class="min-w-[180px]">
                  {t('barcode.colItemName')}
                </TableHead>
                <TableHead class="w-36">{t('barcode.colBarcode')}</TableHead>
                <TableHead class="w-32 text-center">
                  {t('barcode.colQuantity')}
                </TableHead>
                <TableHead class="w-20 text-center">
                  {t('barcode.colUnit')}
                </TableHead>
                <TableHead class="w-28 text-right">
                  {t('barcode.colPrice')}
                </TableHead>
                <TableHead class="w-12 text-center" />
              </TableRow>
            </TableHeader>
            <TableBody>
              <For each={ws.items()} keyed={false}>
                {(item, idx) => (
                  <TableRow
                    class={item().selected ? '' : 'bp-row-unselected'}
                  >
                    <TableCell class="text-center">
                      <input
                        type="checkbox"
                        checked={item().selected}
                        aria-label={t('barcode.selectQueueRow', {
                          code: item().itemNo.trim() || String(idx + 1),
                        })}
                        onChange={(e) =>
                          ws.updateItemField(
                            item().id,
                            'selected',
                            e.currentTarget.checked,
                          )
                        }
                        class="rounded border-border text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </TableCell>
                    <TableCell class="p-2">
                      <input
                        type="text"
                        value={item().itemNo}
                        aria-label={t('barcode.colItemCode')}
                        onInput={(e) =>
                          ws.updateItemField(
                            item().id,
                            'itemNo',
                            e.currentTarget.value,
                          )
                        }
                        class="bp-cell-input w-full px-2 py-1 text-xs font-mono font-medium"
                      />
                    </TableCell>
                    <TableCell class="p-2">
                      <input
                        type="text"
                        value={item().itemName}
                        aria-label={t('barcode.colItemName')}
                        onInput={(e) =>
                          ws.updateItemField(
                            item().id,
                            'itemName',
                            e.currentTarget.value,
                          )
                        }
                        class="bp-cell-input w-full px-2 py-1 text-xs"
                      />
                    </TableCell>
                    <TableCell class="p-2">
                      <input
                        type="text"
                        value={item().barcode}
                        aria-label={t('barcode.colBarcode')}
                        onInput={(e) =>
                          ws.updateItemField(
                            item().id,
                            'barcode',
                            e.currentTarget.value,
                          )
                        }
                        class="bp-cell-input w-full px-2 py-1 text-xs font-mono"
                      />
                    </TableCell>
                    <TableCell class="p-2 text-center">
                      <div class="inline-flex items-center border border-border rounded bg-background">
                        <button
                          type="button"
                          aria-label={t('barcode.decreaseQuantity')}
                          title={t('barcode.decreaseQuantity')}
                          onClick={() =>
                            ws.updateItemField(
                              item().id,
                              'quantity',
                              Math.max(1, item().quantity - 1),
                            )
                          }
                          class="px-2 py-1 text-muted-foreground hover:text-foreground text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={item().quantity}
                          aria-label={t('barcode.colQuantity')}
                          onInput={(e) =>
                            ws.updateItemField(
                              item().id,
                              'quantity',
                              parseInt(e.currentTarget.value, 10) || 1,
                            )
                          }
                          class="bp-tabular w-12 text-center font-semibold text-xs bg-transparent focus:outline-none"
                        />
                        <button
                          type="button"
                          aria-label={t('barcode.increaseQuantity')}
                          title={t('barcode.increaseQuantity')}
                          onClick={() =>
                            ws.updateItemField(
                              item().id,
                              'quantity',
                              item().quantity + 1,
                            )
                          }
                          class="px-2 py-1 text-muted-foreground hover:text-foreground text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          +
                        </button>
                      </div>
                    </TableCell>
                    <TableCell class="p-2 text-center">
                      <input
                        type="text"
                        value={item().unit}
                        aria-label={t('barcode.colUnit')}
                        onInput={(e) =>
                          ws.updateItemField(
                            item().id,
                            'unit',
                            e.currentTarget.value,
                          )
                        }
                        class="bp-cell-input w-16 px-1.5 py-1 text-xs text-center"
                      />
                    </TableCell>
                    <TableCell class="p-2 text-right">
                      <input
                        type="number"
                        step={500}
                        value={item().price}
                        aria-label={t('barcode.colPrice')}
                        onInput={(e) =>
                          ws.updateItemField(
                            item().id,
                            'price',
                            parseFloat(e.currentTarget.value) || 0,
                          )
                        }
                        class="bp-cell-input bp-tabular w-24 px-1.5 py-1 text-xs text-right"
                      />
                    </TableCell>
                    <TableCell class="text-center p-2">
                      <button
                        type="button"
                        onClick={() => ws.deleteItem(item().id)}
                        class="p-1.5 text-muted-foreground hover:text-destructive rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={t('barcode.deleteRow')}
                        title={t('barcode.deleteRow')}
                      >
                        <IconTrash class="size-3.5" />
                      </button>
                    </TableCell>
                  </TableRow>
                )}
              </For>
            </TableBody>
          </DataTable>
        </Show>
      </section>
    </div>
  );
};
