import { createBarcodePrintClient, buildBarcodePrintRequest } from '~/lib/barcode-print-client';
import { createEffect, createMemo, createSignal, For, onCleanup, Show, type Component } from 'solid-js';
import { DATAMatrix } from 'datamatrix-svg-ts';
import JsBarcode from 'jsbarcode';
import qrcode from 'qrcode-generator';
import { IconPrinter } from '~/components/icons';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import {
  BARCODE_HEIGHT,
  BARCODE_SYMBOLOGY,
  FONT_SIZE,
  QTY_MODE,
} from '~/domain';
import { useI18n } from '~/i18n';
import { resolvePrintGrid } from '~/lib/barcode-print-layout';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';
import type { BarcodeItem, BarcodePresetSettings, LabelElement, LabelLayout } from '~/types';


const LabelContent: Component<{
  element: LabelElement;
  item: BarcodeItem;
  barcodeVal: string;
  baseFontSize: string;
  barcodeHeight: number;
  barcodeWidth: number;
  symbology: BarcodePresetSettings['symbology'];
}> = (props) => {
  const el = () => props.element;
  const style = () => ({
    position: 'absolute' as const,
    left: `${el().x}mm`,
    top: `${el().y}mm`,
    width: `${el().w}mm`,
    height: `${el().h}mm`,
    'text-align': el().align,
    'font-size': `calc(${props.baseFontSize} * ${el().fontScale})`,
    overflow: 'hidden',
    'box-sizing': 'border-box' as const,
  });

  return (
    <div style={style()}>
      <Show when={el().type === 'company'}>
        <div class="lbl-header text-gray-700">
          {el().customText || 'WAREHOUSE'}
        </div>
      </Show>
      <Show when={el().type === 'itemName'}>
        <div class="lbl-name text-black">{props.item.itemName}</div>
      </Show>
      <Show when={el().type === 'barcode'}>
        <div
          class="lbl-barcode"
          style={{
            'justify-content':
              el().align === 'left'
                ? 'flex-start'
                : el().align === 'right'
                  ? 'flex-end'
                  : 'center',
            height: '100%',
          }}
        >
          <BarcodeGraphic
            barcode={props.barcodeVal}
            symbology={props.symbology}
            height={props.barcodeHeight}
            width={props.barcodeWidth}
          />
        </div>
      </Show>
      <Show when={el().type === 'barcodeText'}>
        <div class="lbl-code text-black">{props.barcodeVal}</div>
      </Show>
      <Show when={el().type === 'itemCode'}>
        <span class="font-mono font-semibold text-gray-700">
          {props.item.itemNo}
        </span>
      </Show>
      <Show when={el().type === 'unit'}>
        <span class="text-gray-700">/ {props.item.unit || 'Pcs'}</span>
      </Show>
      <Show when={el().type === 'separator'}>
        <hr style={{ margin: 0, 'border-top': '0.5px solid #cbd5e1' }} />
      </Show>
      <Show when={el().type === 'customText'}>
        <span>{el().customText}</span>
      </Show>
    </div>
  );
};

export const RenderedBarcodeLabel: Component<{
  item: BarcodeItem;
  layout: LabelLayout;
  width: number;
  height: number;
  fontSize: BarcodePresetSettings['font_size'];
  barcodeHeight: BarcodePresetSettings['barcode_height'];
  symbology: BarcodePresetSettings['symbology'];
}> = (props) => {
  const font = () => props.fontSize === FONT_SIZE.SMALL ? '0.55rem' : props.fontSize === FONT_SIZE.LARGE ? '0.75rem' : '0.65rem';
  const height = () => props.barcodeHeight === BARCODE_HEIGHT.COMPACT ? 18 : props.barcodeHeight === BARCODE_HEIGHT.LARGE ? 32 : 24;
  const barcode = () => props.item.barcode || props.item.itemNo || '12345678';
  return (
    <div class="barcode-label bg-white text-black" style={{ width: `${props.width}mm`, height: `${props.height}mm`, position: 'relative', 'font-size': font() }}>
      <For each={props.layout.filter((el) => el.visible)}>
        {(element) => <LabelContent element={element} item={props.item} barcodeVal={barcode()} baseFontSize={font()} barcodeHeight={height()} barcodeWidth={props.width < 45 ? 1 : 1.3} symbology={props.symbology} />}
      </For>
    </div>
  );
};

export const PrintPreview: Component = () => {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();
  const [copies, setCopies] = createSignal<BarcodeItem[]>([]);
  const [failure, setFailure] = createSignal<{ key: string; message: string }>();
  const [loadedKey, setLoadedKey] = createSignal('');
  const printClient = createBarcodePrintClient();
  const [helperOpen, setHelperOpen] = createSignal(false);
  const [helperState, setHelperState] = createSignal<'idle' | 'checking' | 'printing' | 'success' | 'error'>('idle');
  const [helperPrinter, setHelperPrinter] = createSignal('');
  const [helperError, setHelperError] = createSignal<{ key: string; mayHaveSent: boolean }>();
  let requestId = 0;
  const config = () => ws.getEffectiveConfig();
  const grid = createMemo(() => resolvePrintGrid(config()));

  const labelCount = () => ws.qtyMode() === QTY_MODE.MULTIPLY ? (ws.queueSummary()?.selectedCopies ?? 0) : (ws.queueSummary()?.selectedCount ?? 0);
  const skip = () => grid().isAudit ? 0 : ws.skipCount();
  const geometryValid = () => {
    const g = grid();
    return [g.sheetW, g.sheetH, g.lblW, g.lblH].every((value) => Number.isFinite(value) && value > 0)
      && Number.isSafeInteger(g.labelsPerSheet) && g.labelsPerSheet > 0 && Number.isSafeInteger(skip()) && skip() >= 0;
  };
  const totalSlots = () => labelCount() ? skip() + labelCount() : 0;
  const totalSheets = () => geometryValid() && Number.isSafeInteger(totalSlots()) && totalSlots() > 0 ? Math.ceil(totalSlots() / grid().labelsPerSheet) : 0;
  const batchSize = () => geometryValid() && grid().labelsPerSheet <= 500 ? Math.floor(500 / grid().labelsPerSheet) : 0;
  const [rangeInput, setRangeInput] = createSignal(() => {
    ws.queueSummary()?.revision;
    return { first: '1', last: String(Math.max(1, Math.min(totalSheets(), batchSize()))) };
  });
  const first = () => rangeInput().first;
  const last = () => rangeInput().last;
  const setFirst = (value: string) => setRangeInput((current) => ({ ...current, first: value }));
  const setLast = (value: string) => setRangeInput((current) => ({ ...current, last: value }));
  const range = createMemo(() => {
    const a = first(), b = last();
    if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) return undefined;
    const start = Number(a), end = Number(b);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end > totalSheets() || end - start + 1 > batchSize()) return undefined;
    const physicalStart = (start - 1) * grid().labelsPerSheet;
    const physicalEnd = end === totalSheets() ? totalSlots() : end * grid().labelsPerSheet;
    return { first: start, last: end, physicalStart, physicalEnd, copyStart: Math.max(0, Math.min(labelCount(), physicalStart - skip())), copyEnd: Math.max(0, Math.min(labelCount(), physicalEnd - skip())) };
  });
  const requestKey = () => {
    const selected = range();
    return selected ? `${ws.queueOwner()}:${ws.queueSummary()?.revision}:${ws.qtyMode()}:${selected.first}:${selected.last}:${selected.copyStart}:${selected.copyEnd}` : '';
  };
  const readError = () => failure()?.key === requestKey() ? failure()?.message ?? '' : '';
  const loading = () => !!range() && ws.queueReady() && !readError() && loadedKey() !== requestKey();
  onCleanup(() => { requestId++; });

  createEffect(
    () => [ws.queueOwner(), ws.queueSummary()?.revision, ws.queueReady(), ws.qtyMode(), range(), requestKey()] as const,
    ([owner, revision, ready, mode, selected, key]) => {
      const id = ++requestId;
      if (!owner || revision === undefined || !ready || !selected) return;
      void ws.readSelectedCopies(selected.copyStart, selected.copyEnd, mode, revision).then((rows) => {
        if (id === requestId) { setCopies(rows); setLoadedKey(key); setFailure(undefined); }
      }).catch((error: unknown) => {
        if (id === requestId) setFailure({ key, message: error instanceof Error ? error.message : 'Queue read failed' });
      });
    },
  );
  const changeBatch = (direction: -1 | 1) => {
    const current = range();
    if (!current) return;
    const start = direction < 0 ? Math.max(1, current.first - batchSize()) : current.last + 1;
    if (start > totalSheets()) return;
    setRangeInput({ first: String(start), last: String(Math.min(totalSheets(), start + batchSize() - 1)) });
  };


  createEffect(
    () => [grid().sheetW, grid().sheetH] as const,
    ([sheetW, sheetH]) => {
      if (typeof document === 'undefined') return;
      let styleEl = document.getElementById(
        'dynamic-print-css',
      ) as HTMLStyleElement | null;
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'dynamic-print-css';
        document.head.appendChild(styleEl);
      }
      styleEl.innerHTML = `
        @page {
          size: ${sheetW}mm ${sheetH}mm;
          margin: 0;
        }
      `;
      return () => {
        const el = document.getElementById('dynamic-print-css');
        if (el) el.innerHTML = '';
      };
    },
  );

  const layout = createMemo(() => {
    const g = grid();
    const selected = range();
    const sheets: Array<Array<{ isSkip: boolean; item?: BarcodeItem }>> = [];
    if (!selected || loading() || readError() || !loadedKey() || loadedKey() !== requestKey()) return { ...g, sheets, totalSheets: totalSheets() };
    let index = 0;
    for (let page = selected.first; page <= selected.last; page++) {
      const slots: Array<{ isSkip: boolean; item?: BarcodeItem }> = [];
      const pageStart = (page - 1) * g.labelsPerSheet;
      const pageEnd = selected.physicalEnd - pageStart <= g.labelsPerSheet ? selected.physicalEnd : pageStart + g.labelsPerSheet;
      for (let slot = pageStart; slot < pageEnd; slot++) {
        if (slot < skip()) slots.push({ isSkip: true });
        else slots.push({ isSkip: false, item: copies()[index++] });
      }
      sheets.push(slots);
    }
    return { ...g, sheets, totalSheets: totalSheets() };
  });
  const directPrintAvailable = () => config().paper === 'Roll' && !config().isAuditSheet;
  const helperCanRetry = () => !helperError()?.mayHaveSent;
  const helperBusy = () => helperState() === 'checking' || helperState() === 'printing';
  const helperErrorText = (kind: string, mayHaveSent = false) => {
    if (mayHaveSent) return t('barcode.helperMayHavePrinted');
    switch (kind) {
      case 'permission': return t('barcode.helperPermission');
      case 'printer-not-found': return t('barcode.helperPrinterNotFound');
      case 'out-of-paper': return t('barcode.helperOutOfPaper');
      case 'cover-open': return t('barcode.helperCoverOpen');
      case 'paused': return t('barcode.helperPaused');
      case 'printer-not-answering': return t('barcode.helperPrinterNotAnswering');
      case 'invalid-request': return t('barcode.helperInvalidRequest');
      case 'busy': return t('barcode.helperBusy');
      case 'interrupted': return t('barcode.helperMayHavePrinted');
      case 'unavailable': return t('barcode.helperUnavailable');
      default: return t('barcode.helperFailed');
    }
  };
  const helperSlots = () => layout().sheets.flatMap((sheet) => {
    const slots: Array<BarcodeItem | undefined> = sheet.map((slot) => slot.item);
    while (slots.length < grid().labelsPerSheet) slots.push(undefined);
    return slots;
  });
  const checkHelper = async () => {
    setHelperError(undefined);
    setHelperPrinter('');
    setHelperState('checking');
    const result = await printClient.status();
    if (!result.ok) {
      setHelperState('error');
      setHelperError({ key: result.error.kind, mayHaveSent: result.error.mayHaveSent });
      return false;
    }
    setHelperPrinter(result.value.printer ?? '');
    if (result.value.busy) {
      setHelperState('error');
      setHelperError({ key: 'busy', mayHaveSent: false });
      return false;
    }
    setHelperState('idle');
    return true;
  };
  const openHelper = () => {
    setHelperOpen(true);
    void checkHelper();
  };
  const printWithHelper = async () => {
    if (helperBusy()) return;
    setHelperError(undefined);
    setHelperPrinter('');
    if (!await checkHelper()) return;
    setHelperState('printing');
    const request = buildBarcodePrintRequest(
      helperSlots(),
      grid(),
      ws.labelLayout(),
      203,
      ws.mediaTracking(),
      { symbology: ws.symbology(), font_size: ws.fontSize(), barcode_height: ws.barcodeHeight() },
    );
    const result = await printClient.print(request);
    if (!result.ok) {
      setHelperState('error');
      setHelperError({ key: result.error.kind, mayHaveSent: result.error.mayHaveSent });
      return;
    }
    setHelperPrinter(result.value.printer);
    setHelperState('success');
  };

  return (
    <div class="bp-preview-shell">
      <div class="no-print bp-preview-toolbar">
        <div class="bp-preview-meta">
          <h2 class="bp-section-heading">{t('barcode.printPreview')}</h2>
          <div class="bp-preview-stats">
            <span class="bp-preview-preset">{config().name}</span>
            <span aria-hidden="true">·</span>
            <span class="bp-mono">
              {t('barcode.perSheet', {
                cols: grid().cols,
                rows: grid().rowsPerSheet,
              })}
            </span>
            <span aria-hidden="true">·</span>
            <span class="bp-mono bp-preview-count">
              {t('barcode.totalLabels', { count: labelCount() })}
            </span>
            <span aria-hidden="true">·</span>
            <span class="bp-mono">
              {totalSheets()} {t('barcode.pages')}
            </span>
          </div>
        </div>
        <div class="flex flex-wrap items-end gap-2">
          <label class="text-xs">{t('barcode.firstSheet')}<input class="block h-9 w-24 rounded-md border border-input bg-background px-2 tabular-nums" inputmode="numeric" value={first()} onInput={(event) => setFirst(event.currentTarget.value)} /></label>
          <label class="text-xs">{t('barcode.lastSheet')}<input class="block h-9 w-24 rounded-md border border-input bg-background px-2 tabular-nums" inputmode="numeric" value={last()} onInput={(event) => setLast(event.currentTarget.value)} /></label>
          <Button type="button" variant="outline" size="sm" disabled={!range() || range()!.first <= 1} onClick={() => changeBatch(-1)}>{t('barcode.previousBatch')}</Button>
          <Button type="button" variant="outline" size="sm" disabled={!range() || range()!.last >= totalSheets()} onClick={() => changeBatch(1)}>{t('barcode.nextBatch')}</Button>
        </div>
        <Show when={range()}>{(selected) => <p class="text-xs tabular-nums">{t('barcode.rangeCounts', { labels: selected().copyEnd - selected().copyStart, pages: selected().last - selected().first + 1 })}</p>}</Show>
        <Show when={ws.queueError()}>{(error) => <p class="text-xs text-destructive" role="alert">{error()}</p>}</Show>
        <Show when={readError()}>{(error) => <p class="text-xs text-destructive" role="alert">{error()}</p>}</Show>
        <Show when={labelCount() > 0 && (!geometryValid() || !Number.isSafeInteger(totalSlots()))}><p class="text-xs text-destructive" role="alert">{t('barcode.invalidGeometry')}</p></Show>
        <Show when={labelCount() > 0 && geometryValid() && grid().labelsPerSheet > 500}><p class="text-xs text-destructive" role="alert">{t('barcode.tooManySlots')}</p></Show>
        <Show when={labelCount() > 0 && batchSize() > 0 && !range()}><p class="text-xs text-destructive" role="alert">{t('barcode.invalidRange')}</p></Show>
        <Show when={range() && !loading() && loadedKey() === requestKey() && copies().length === 0}><p class="text-xs" role="status">{t('barcode.noLabelsInRange')}</p></Show>
        <div class="bp-preview-actions">
          <Button
            size="sm"
            onClick={() => window.print()}
            disabled={!ws.queueReady() || !range() || loading() || !!readError() || loadedKey() !== requestKey() || copies().length === 0}
            class="h-9 px-3.5"
          >
            <IconPrinter class="size-4 mr-1.5" />
            {t('barcode.printLabels', { count: range() && loadedKey() === requestKey() ? copies().length : 0 })}
          </Button>
          <Show when={directPrintAvailable()}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openHelper}
              disabled={!ws.queueReady() || !range() || loading() || !!readError() || loadedKey() !== requestKey() || copies().length === 0 || helperBusy()}
              class="h-9 px-3.5"
            >
              <IconPrinter class="size-4 mr-1.5" />
              {t('barcode.helperPrint')}
            </Button>
          </Show>
        </div>
      </div>
      <Dialog open={helperOpen()} onOpenChange={setHelperOpen}>
        <DialogContent class="max-w-md">
          <DialogHeader class="pr-8 text-left">
            <DialogTitle>{t('barcode.helperPrint')}</DialogTitle>
          </DialogHeader>
          <div class="space-y-3" aria-live="polite">
            <Show when={helperState() === 'checking'}>
              <p class="text-sm" role="status">{t('barcode.helperChecking')}</p>
            </Show>
            <Show when={helperPrinter()}>
              {(printer) => <p class="text-sm text-muted-foreground">{t('barcode.helperPrinter', { printer: printer() })}</p>}
            </Show>
            <Show when={helperError()}>
              {(error) => <p class="text-sm text-destructive" role="alert">{helperErrorText(error().key, error().mayHaveSent)}</p>}
            </Show>
            <Show when={helperState() === 'printing'}>
              <p class="text-sm" role="status">{t('barcode.helperPrinting')}</p>
            </Show>
            <Show when={helperState() === 'success'}>
              <p class="text-sm text-emerald-700" role="status">{t('barcode.helperSuccess', { printer: helperPrinter() })}</p>
            </Show>
            <Show when={helperState() === 'error'}>
              <div class="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
                <p class="text-xs">{t('barcode.helperBrowserFallback')}</p>
                <Button type="button" variant="outline" size="sm" class="shrink-0" onClick={() => window.print()}>{t('barcode.printLabels', { count: copies().length })}</Button>
              </div>
            </Show>
          </div>
          <DialogFooter class="flex-col-reverse sm:flex-row">
            <Button type="button" variant="outline" size="sm" onClick={() => setHelperOpen(false)}>{t('common.close')}</Button>
            <Show when={helperState() !== 'checking' && helperState() !== 'printing' && helperState() !== 'success' && helperCanRetry()}>
              <Button type="button" size="sm" autofocus onClick={() => void printWithHelper()} disabled={helperBusy()}>{t('barcode.helperPrint')}</Button>
            </Show>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div class="preview-pane bp-preview-stage">
        <Show
          when={labelCount() > 0 && !!range() && !loading() && loadedKey() === requestKey() && !readError()}
          fallback={
            <Show when={labelCount() === 0 && ws.queueReady()}>
              <div class="no-print bp-preview-empty"><p class="bp-preview-empty-title">{t('barcode.noItemsSelected')}</p><p class="bp-preview-empty-desc">{t('barcode.selectAtLeastOne')}</p></div>
            </Show>
          }
        >
          <div
            class={['sheet-wrapper', { 'screen-border': ws.showScreenBorder() }]}
            style={{ transform: `scale(${ws.zoom()})` }}
          >
            <For each={layout().sheets}>
            {(sheet) => (
              <Show
                when={layout().isAudit}
                fallback={
                  <div
                    class="print-sheet bg-white text-black"
                    style={{
                      width: `${layout().sheetW}mm`,
                      height: `${layout().sheetH}mm`,
                      'padding-top': `${layout().mTop}mm`,
                      'padding-left': `${layout().mLeft}mm`,
                    }}
                  >
                    <div
                      style={{
                        display: 'grid',
                        'grid-template-columns': `repeat(${layout().cols}, ${layout().lblW}mm)`,
                        'grid-auto-rows': `${layout().lblH}mm`,
                        'column-gap': `${layout().gapX}mm`,
                        'row-gap': `${layout().gapY}mm`,
                        width: 'fit-content',
                      }}
                    >
                      <For each={sheet}>
                        {(slot) => {
                          if (slot.isSkip || !slot.item) {
                            return (
                              <div
                                class="barcode-label skip-placeholder"
                                style={{
                                  width: `${layout().lblW}mm`,
                                  height: `${layout().lblH}mm`,
                                }}
                              />
                            );
                          }

                          return (
                            <RenderedBarcodeLabel
                              item={slot.item}
                              layout={ws.labelLayout()}
                              width={layout().lblW}
                              height={layout().lblH}
                              fontSize={ws.fontSize()}
                              barcodeHeight={ws.barcodeHeight()}
                              symbology={ws.symbology()}
                            />
                          );
                        }}
                      </For>
                    </div>
                  </div>
                }
              >
                <div
                  class="print-sheet audit-sheet bg-white text-black"
                  style={{
                    width: `${layout().sheetW}mm`,
                    height: `${layout().sheetH}mm`,
                  }}
                >
                  <div class="mb-4 flex items-center justify-between border-b-2 border-black pb-2">
                    <div>
                      <h2 class="text-base font-bold text-black uppercase tracking-wide">
                        {t('barcode.auditSheetTitle')}
                      </h2>
                      <p class="text-[10px] text-gray-600 font-medium">
                        {t('barcode.auditSheetSubtitle')}
                      </p>
                    </div>
                    <div class="text-right text-[10px] text-gray-800">
                      <div>{t('barcode.auditDate')}</div>
                      <div>{t('barcode.auditAuditor')}</div>
                    </div>
                  </div>

                  <table class="audit-table text-black">
                    <thead>
                      <tr>
                        <th style={{ width: '5%' }}>#</th>
                        <th style={{ width: '15%' }}>
                          {t('barcode.colCode')}
                        </th>
                        <th style={{ width: '35%' }}>
                          {t('barcode.colItemName')}
                        </th>
                        <th style={{ width: '25%' }}>
                          {t('barcode.colBarcode')}
                        </th>
                        <th style={{ width: '10%' }}>
                          {t('barcode.colSystem')}
                        </th>
                        <th style={{ width: '10%' }}>
                          {t('barcode.colActual')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={sheet}>
                        {(slot, idx) => {
                          if (slot.isSkip || !slot.item) return null;
                          const it = slot.item;
                          return (
                            <tr>
                              <td class="center font-mono">{idx() + 1}</td>
                              <td class="font-mono font-semibold">
                                {it.itemNo}
                              </td>
                              <td>{it.itemName}</td>
                              <td class="center">
                                <BarcodeGraphic
                                  barcode={it.barcode || it.itemNo}
                                  symbology={ws.symbology()}
                                  height={16}
                                  width={1.0}
                                />
                                <span class="block text-[8px] font-mono mt-0.5">
                                  {it.barcode || it.itemNo}
                                </span>
                              </td>
                              <td class="right font-semibold">
                                {it.quantity} {it.unit}
                              </td>
                              <td class="center">_______</td>
                            </tr>
                          );
                        }}
                      </For>
                    </tbody>
                  </table>
                </div>
              </Show>
            )}
          </For>
        </div>
        </Show>
      </div>
    </div>
  );
};
interface BarcodeGraphicProps {
  barcode: string;
  symbology: string;
  height: number;
  width: number;
}

const BarcodeGraphic: Component<BarcodeGraphicProps> = (props) => {
  let containerRef: HTMLDivElement | undefined;

  createEffect(
    () => [props.barcode, props.symbology, props.height, props.width] as const,
    ([barcode, sym, height, width]) => {
      if (!containerRef) return;
      containerRef.innerHTML = '';

      const val = barcode || '12345678';

      if (sym === BARCODE_SYMBOLOGY.QRCODE) {
        try {
          const qr = qrcode(0, 'M');
          qr.addData(val);
          qr.make();
          containerRef.innerHTML = qr.createSvgTag({
            scalable: true,
            margin: 0,
          });
          const svg = containerRef.querySelector('svg');
          if (svg) {
            svg.style.width = `${height * 1.2}px`;
            svg.style.height = `${height * 1.2}px`;
          }
        } catch {
          containerRef.innerHTML = `<span class="text-[9px] text-red-500">QR Error</span>`;
        }
      } else if (sym === BARCODE_SYMBOLOGY.DATAMATRIX) {
        try {
          const svg = DATAMatrix({
            message: val,
            padding: 0,
            palette: { foreground: 'currentColor' },
          });
          svg.style.width = `${height * 1.2}px`;
          svg.style.height = `${height * 1.2}px`;
          containerRef.appendChild(svg);
        } catch {
          containerRef.innerHTML = `<span class="text-[9px] text-red-500">Data Matrix Error</span>`;
        }
      } else {
        const svg = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'svg',
        );
        try {
          JsBarcode(svg, val, {
            format: sym,
            width,
            height,
            displayValue: false,
            margin: 0,
          });
          containerRef.appendChild(svg);
        } catch {
          try {
            JsBarcode(svg, val, {
              format: BARCODE_SYMBOLOGY.CODE128,
              width: 1.0,
              height,
              displayValue: false,
              margin: 0,
            });
            containerRef.appendChild(svg);
          } catch {
            containerRef.innerHTML = `<span class="text-[9px] text-red-500">Barcode Error</span>`;
          }
        }
      }
    },
  );

  return <div ref={containerRef} class="flex items-center justify-center" />;
};
