import { createSignal, For, onCleanup, Show, type Component } from 'solid-js';
import { DataTable } from '~/components/DataTable';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table';
import { useI18n } from '~/i18n';
import { columnLetters, excelFields, type ExcelDestination, type ExcelField, type ExcelMapping } from '~/lib/excel-import';
import type { ExcelPreviewRow, ExcelSessionResults } from '~/lib/excel-import-session';
import { ExcelWorkerError, ExcelWorkerSession } from '~/lib/warehouse-xlsx-client';

export interface ExcelImportReview {
  fileName: string;
  rowCount: number;
  commitStock(): Promise<{ rows: Blob; rowCount: number }>;
  commitBarcode(owner: string, mode: 'append' | 'replace', expectedRevision: number): Promise<number>;
}

interface ExcelColumnImporterProps {
  destination: ExcelDestination;
  submitLabel: string;
  disabled?: boolean;
  onCommit: (review: ExcelImportReview) => Promise<void>;
}

const inputClass = 'h-10 sm:h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export const ExcelColumnImporter: Component<ExcelColumnImporterProps> = (props) => {
  const { t } = useI18n();
  const [fileName, setFileName] = createSignal('');
  const [sheets, setSheets] = createSignal<string[]>([]);
  const [sheet, setSheet] = createSignal('');
  const [extent, setExtent] = createSignal(0);
  const [headerRow, setHeaderRow] = createSignal('1');
  const [columns, setColumns] = createSignal<ExcelSessionResults['headers']['columns']>([]);
  const [mapping, setMapping] = createSignal<ExcelMapping>({});
  const [review, setReview] = createSignal<ExcelSessionResults['review']>();
  const [loading, setLoading] = createSignal(false);
  const [validating, setValidating] = createSignal(false);
  const [committing, setCommitting] = createSignal(false);
  const [error, setError] = createSignal<Error>();
  let worker: ExcelWorkerSession | undefined;
  let generation = 0;
  let reviewEpoch = 0;
  let reviewRunning = false;
  let reviewDirty = false;
  let latestMapping: ExcelMapping = {};

  const label = (field: ExcelField) => {
    switch (field) {
      case 'item_code': return t('excelImport.itemCode');
      case 'item_name': return t('excelImport.itemName');
      case 'unit': return t('excelImport.unit');
      case 'quantity': return t('excelImport.quantity');
      case 'expected_qty': return t('excelImport.expectedQty');
    }
  };
  const asError = (value: unknown) => value instanceof Error ? value : new Error(t('excelImport.failed'));
  const message = (value: Error) => {
    if (!(value instanceof ExcelWorkerError) || !value.diagnostic) return value.message;
    const diagnostic = value.diagnostic;
    const field = excelFields[props.destination].find((item) => item.id === diagnostic.field);
    const reason = diagnostic.reason;
    const translated = reason === 'Required' ? t('excelImport.errorRequired')
      : reason.includes('stored as text') ? t('excelImport.errorText')
      : reason.includes('Formula') ? t('excelImport.errorFormula')
      : reason.includes('20,000') ? t('excelImport.errorLimit')
      : reason.includes('Exceeds') ? t('excelImport.errorLength')
      : reason.includes('Duplicate') ? t('excelImport.errorDuplicate')
      : props.destination === 'barcode' ? t('excelImport.errorBarcodeQuantity') : t('excelImport.errorQuantity');
    const first = diagnostic.firstRow === undefined ? '' : ` ${t('excelImport.firstRow')} ${diagnostic.firstRow}.`;
    return `${t('excelImport.location')} ${diagnostic.sheet}, ${t('excelImport.row')} ${diagnostic.row}, ${t('excelImport.column')} ${columnLetters(diagnostic.column)}, ${field ? label(field.id) : diagnostic.field}: ${translated}${first}`;
  };
  const previewValue = (row: ExcelPreviewRow, field: ExcelField) => {
    const value = row.value;
    if ('item_code' in value) return field === 'quantity' ? '' : value[field];
    switch (field) {
      case 'item_code': return value.itemNo;
      case 'item_name': return value.itemName;
      case 'quantity': return value.quantity;
      case 'unit': return value.unit;
      case 'expected_qty': return '';
    }
  };
  const resetReview = () => {
    reviewEpoch++;
    reviewDirty = false;
    setReview(undefined);
    setValidating(false);
    setError(undefined);
  };
  const mappingValid = (value: ExcelMapping) => {
    const fields = excelFields[props.destination];
    if (fields.some((field) => field.required && value[field.id] === undefined)) return false;
    const assigned = fields.map((field) => value[field.id]).filter((column) => column !== undefined);
    return new Set(assigned).size === assigned.length;
  };
  const runReview = async () => {
    if (reviewRunning) return;
    reviewRunning = true;
    try {
      while (reviewDirty) {
        reviewDirty = false;
        const current = worker;
        const epoch = reviewEpoch;
        const selected = latestMapping;
        if (!current || !mappingValid(selected)) break;
        setValidating(true);
        try {
          const result = await current.request({ kind: 'review', mapping: selected });
          if (current === worker && epoch === reviewEpoch) setReview(result);
        } catch (cause) {
          if (current === worker && epoch === reviewEpoch) setError(asError(cause));
        }
        if (current === worker && epoch === reviewEpoch) setValidating(false);
      }
    } finally {
      reviewRunning = false;
    }
  };
  const updateMapping = (value: ExcelMapping) => {
    resetReview();
    latestMapping = value;
    setMapping(value);
    if (mappingValid(value)) {
      reviewDirty = true;
      setValidating(true);
      void runReview();
    }
  };
  const loadHeaders = async (row: string, rowExtent = extent()) => {
    const current = worker;
    const version = ++generation;
    resetReview();
    setHeaderRow(row);
    setColumns([]);
    setMapping({});
    const number = Number(row);
    if (!current || !Number.isSafeInteger(number) || number < 1 || number > rowExtent) { setLoading(false); return; }
    setLoading(true);
    try {
      const result = await current.request({ kind: 'headers', headerRow: number });
      if (current !== worker || version !== generation) return;
      setColumns(result.columns);
      updateMapping(result.suggestions);
    } catch (cause) {
      if (current === worker && version === generation) setError(asError(cause));
    } finally {
      if (current === worker && version === generation) setLoading(false);
    }
  };
  const loadSheet = async (name: string) => {
    const current = worker;
    const version = ++generation;
    resetReview();
    setSheet(name);
    setHeaderRow('1');
    setExtent(0);
    setColumns([]);
    setMapping({});
    if (!current) return;
    setLoading(true);
    try {
      const result = await current.request({ kind: 'sheet', sheet: name });
      if (current !== worker || version !== generation) return;
      setExtent(result.rowExtent);
      await loadHeaders('1', result.rowExtent);
    } catch (cause) {
      if (current === worker && version === generation) setError(asError(cause));
    } finally {
      if (current === worker && version === generation) setLoading(false);
    }
  };
  const openFile = async (file: File | undefined) => {
    worker?.close();
    worker = undefined;
    const version = ++generation;
    resetReview();
    setFileName(file?.name ?? '');
    setSheets([]);
    setSheet('');
    setExtent(0);
    setColumns([]);
    setMapping({});
    if (!file) return;
    const current = new ExcelWorkerSession();
    worker = current;
    setLoading(true);
    try {
      const result = await current.request({ kind: 'open', file, destination: props.destination });
      if (current !== worker || version !== generation) return;
      setSheets(result.sheets);
      const initial = props.destination === 'opname' && result.sheets.includes('Daftar Gudang') ? 'Daftar Gudang' : result.sheets[0];
      await loadSheet(initial);
    } catch (cause) {
      if (current === worker && version === generation) setError(asError(cause));
    } finally {
      if (current === worker && version === generation) setLoading(false);
    }
  };
  const commit = async () => {
    const current = worker;
    const selected = review();
    if (!current || !selected || loading() || validating() || committing() || props.disabled) return;
    setCommitting(true);
    try {
      await props.onCommit({
        fileName: fileName(), rowCount: selected.rowCount,
        commitStock: () => current.request({ kind: 'commit-stock', reviewId: selected.reviewId }),
        commitBarcode: (owner, mode, expectedRevision) => current.request({ kind: 'commit-barcode', reviewId: selected.reviewId, owner, mode, expectedRevision }),
      });
    } catch {
      // The destination presents commit errors and keeps this review available.
    } finally { setCommitting(false); }
  };
  onCleanup(() => { generation++; reviewEpoch++; worker?.close(); worker = undefined; });

  return (
    <div class="space-y-3">
      <div class="space-y-1">
        <label for="excel-import-file" class="block text-xs font-medium text-muted-foreground">{t('excelImport.file')}</label>
        <input id="excel-import-file" class={inputClass} type="file" accept=".xlsx" disabled={committing() || props.disabled} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void openFile(file); }} />
        <Show when={fileName()}>{(name) => <p class="break-all text-xs text-muted-foreground">{name()}</p>}</Show>
      </div>
      <Show when={sheets().length}>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="space-y-1 text-xs font-medium text-muted-foreground"><span>{t('excelImport.sheet')}</span><select class={inputClass} value={sheet()} disabled={committing() || props.disabled} onChange={(event) => void loadSheet(event.currentTarget.value)}><For each={sheets()}>{(name) => <option value={name}>{name}</option>}</For></select></label>
          <label class="space-y-1 text-xs font-medium text-muted-foreground"><span>{t('excelImport.headerRow')}</span><input class={`${inputClass} tabular-nums`} type="number" min="1" max={extent()} value={headerRow()} disabled={committing() || props.disabled || !extent()} onInput={(event) => void loadHeaders(event.currentTarget.value)} /></label>
        </div>
      </Show>
      <Show when={columns().length}>
        <div class="grid gap-3 sm:grid-cols-2">
          <For each={excelFields[props.destination]}>{(field) => <label class="space-y-1 text-xs font-medium text-muted-foreground"><span>{label(field.id)}{field.required ? ` * (${t('excelImport.required')})` : ''}</span><select class={inputClass} value={mapping()[field.id] ?? ''} disabled={committing() || props.disabled} onChange={(event) => { const value = event.currentTarget.value; updateMapping({ ...mapping(), [field.id]: value ? Number(value) : undefined }); }}><option value="">{t('excelImport.notMapped')}</option><For each={columns()}>{(column) => <option value={column.column}>{columnLetters(column.column)} — {column.heading || t('excelImport.blankHeader')}</option>}</For></select></label>}</For>
        </div>
        <Show when={!mappingValid(mapping())}><p class="text-xs text-muted-foreground" role="status">{t('excelImport.chooseMappings')}</p></Show>
      </Show>
      <Show when={loading() || validating()}><p class="text-xs text-muted-foreground" role="status">{t('excelImport.validating')}</p></Show>
      <Show when={error()}>{(value) => <Alert variant="destructive"><AlertDescription>{message(value())}</AlertDescription></Alert>}</Show>
      <Show when={review()}>{(result) => <div class="space-y-2"><p class="text-sm tabular-nums" role="status">{t('excelImport.rows')}: {result().rowCount}</p><DataTable><TableHeader><TableRow><TableHead>{t('excelImport.row')}</TableHead><For each={excelFields[props.destination]}>{(field) => <TableHead>{label(field.id)}</TableHead>}</For></TableRow></TableHeader><TableBody><For each={result().preview}>{(entry) => <TableRow><TableCell class="tabular-nums">{entry.row}</TableCell><For each={excelFields[props.destination]}>{(field) => <TableCell>{String(previewValue(entry, field.id))}</TableCell>}</For></TableRow>}</For></TableBody></DataTable></div>}</Show>
      <Button type="button" size="sm" disabled={!review() || loading() || validating() || committing() || props.disabled} onClick={() => void commit()}>{props.submitLabel}</Button>
    </div>
  );
};
