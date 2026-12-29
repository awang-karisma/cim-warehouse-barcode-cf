import { createMemo, createSignal, For, onCleanup, Show, type Component } from 'solid-js';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { cellText, columnLetters, readExcelSheet, workbookSheetNames, type ExcelSheet } from '~/lib/excel-import';
import { parsePreviousResults, previousHeaders, type PreviousMapping } from '~/lib/previous-results';
import { importPreviousResults } from '~/lib/stock-functions';
import { unwrapWarehouseResult } from '~/lib/warehouse-result';
import type { StockCountSessionDetail } from '~/types';
import { ImportPopup } from './ImportPopup';

export const PreviousResultsImport: Component<{
  session: StockCountSessionDetail;
  token: string;
  onRefresh: () => Promise<void>;
  disabled: boolean;
}> = (props) => {
  const { locale } = useI18n();
  const label = (en: string, id: string) => locale() === 'id' ? id : en;
  const [open, setOpen] = createSignal(false);
  const [file, setFile] = createSignal<File>();
  const [sheet, setSheet] = createSignal<ExcelSheet>();
  const [lookup, setLookup] = createSignal<ExcelSheet>();
  const [headerRow, setHeaderRow] = createSignal(1);
  const [mapping, setMapping] = createSignal<PreviousMapping>({ code: 0, identifiers: 0 });
  const [confirmed, setConfirmed] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal('');
  let request = 0;
  onCleanup(() => { request++; });

  const close = () => {
    request++;
    setOpen(false);
    setFile(undefined);
    setSheet(undefined);
    setLookup(undefined);
    setHeaderRow(1);
    setMapping({ code: 0, identifiers: 0 });
    setConfirmed(false);
    setLoading(false);
    setError('');
  };
  const load = async (selected?: File) => {
    const current = ++request;
    setFile(selected);
    setSheet(undefined);
    setLookup(undefined);
    setConfirmed(false);
    setError('');
    setLoading(!!selected);
    if (!selected) return;
    try {
      const names = await workbookSheetNames(selected);
      if (!names.length) throw new Error(label('The workbook has no sheets.', 'Buku kerja tidak memiliki lembar.'));
      const first = await readExcelSheet(selected, names[0]);
      const lookupName = names.find((name) => name.trim().toLowerCase() === 'merek barang');
      const brandSheet = lookupName && lookupName !== names[0] ? await readExcelSheet(selected, lookupName) : undefined;
      if (current !== request) return;
      const detected = first.rows.findIndex((_, index) => {
        const headers = previousHeaders(first, index + 1);
        return headers.code > 0 && headers.identifiers > 0;
      });
      const row = detected < 0 ? 1 : detected + 1;
      setSheet(first);
      setLookup(brandSheet);
      setHeaderRow(row);
      setMapping(previousHeaders(first, row));
    } catch (cause) {
      if (current === request) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (current === request) setLoading(false);
    }
  };
  const columns = createMemo(() => {
    const current = sheet();
    if (!current) return [];
    const width = current.rows.reduce((max, row) => Math.max(max, row.length), 0);
    const headers = current.rows[headerRow() - 1] ?? [];
    return Array.from({ length: width }, (_, index) => ({ column: index + 1, heading: cellText(headers[index]) }));
  });
  const parsed = createMemo(() => {
    const current = sheet();
    if (!current) return undefined;
    try {
      return { result: parsePreviousResults(current, headerRow(), mapping(), props.session.lines.map((line) => line.item_code), lookup()), error: '' };
    } catch (cause) {
      return { result: undefined, error: cause instanceof Error ? cause.message : String(cause) };
    }
  });
  const updateMapping = (key: keyof PreviousMapping, value: string) => {
    setMapping({ ...mapping(), [key]: value ? Number(value) : key === 'code' || key === 'identifiers' ? 0 : undefined });
    setConfirmed(false);
  };
  const submit = async () => {
    const result = parsed()?.result;
    const selected = file();
    if (!result || !selected || !confirmed() || saving() || props.disabled) return;
    const current = ++request;
    setSaving(true);
    setError('');
    try {
      unwrapWarehouseResult(await importPreviousResults(props.session.id, props.token, props.session.snapshot_nonce!, selected.name, result.data));
      await props.onRefresh();
      if (current === request) close();
    } catch (cause) {
      if (current === request) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };
  const inputClass = 'w-full rounded-md border bg-background px-3 py-2 text-sm';
  const conflictingBrand = 'Conflicting brands; leaving brand blank';
  const issueLabels: Record<string, [string, string]> = {
    [conflictingBrand]: ['Conflicting brands; brand left blank', 'Merek bertentangan; merek dibiarkan kosong'],
    'Unmatched item code': ['Item code is not in this session', 'Kode barang tidak ada di sesi ini'],
    'Duplicate item code': ['Duplicate item code; no suggestions', 'Kode barang ganda; tanpa saran'],
    'Use values instead of formulas': ['Use values instead of formulas', 'Gunakan nilai, bukan rumus'],
    'Not tracked in the previous result': ['Not tracked in the previous result; no suggestions', 'Tidak dilacak pada hasil sebelumnya; tanpa saran'],
    'No identifiers': ['No identifiers', 'Tidak ada nomor'],
    'Match dates to identifiers by position': ['Match dates to identifiers by position', 'Cocokkan tanggal dengan nomor sesuai urutan'],
    'Invalid or duplicate identifier or expiration date': ['Invalid or duplicate identifier or expiration date', 'Nomor atau tanggal kedaluwarsa tidak valid atau ganda'],
    'No usable identifiers': ['No usable identifiers', 'Tidak ada nomor yang dapat digunakan'],
  };
  const issueLabel = (issue: string) => issueLabels[issue] ? label(...issueLabels[issue]) : issue;
  const kindLabel = (kind: 'lot' | 'serial' | 'none') => kind === 'lot' ? label('Lot in the previous result', 'Lot pada hasil sebelumnya') : kind === 'serial' ? label('Serial in the previous result', 'Seri pada hasil sebelumnya') : label('Untracked in the previous result', 'Tanpa pelacakan pada hasil sebelumnya');
  return <>
    <Button type="button" variant="outline" disabled={props.disabled} onClick={() => setOpen(true)}>{label('Import previous results', 'Impor hasil sebelumnya')}</Button>
    <ImportPopup open={open()} title={label('Import previous results', 'Impor hasil sebelumnya')} disabled={saving()} onClose={close}>
      <div class="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
        <label class="block space-y-1 text-sm"><span>{label('Excel workbook', 'Buku kerja Excel')}</span><input class={inputClass} type="file" accept=".xlsx" disabled={saving() || props.disabled} onChange={(event) => void load(event.currentTarget.files?.[0])} /></label>
        <Show when={loading()}><p role="status">{label('Reading workbook…', 'Membaca buku kerja…')}</p></Show>
        <Show when={sheet()}>{(current) => <>
          <p class="text-sm">{label('Sheet', 'Lembar')}: {current().name}</p>
          <label class="block space-y-1 text-sm"><span>{label('Header row number', 'Nomor baris judul')}</span><input class={inputClass} type="number" min="1" max={current().rowExtent} value={headerRow()} disabled={saving() || props.disabled} onInput={(event) => { const row = Number(event.currentTarget.value); setHeaderRow(row); setMapping(previousHeaders(current(), row)); setConfirmed(false); }} /></label>
          <div class="grid gap-3 sm:grid-cols-3">
            <For each={[
              { key: 'code' as const, title: label('Item code', 'Kode barang') },
              { key: 'identifiers' as const, title: label('Identifiers', 'Nomor seri/produksi') },
              { key: 'dates' as const, title: label('Expiration dates (optional)', 'Tanggal kedaluwarsa (opsional)') },
              { key: 'active' as const, title: label('Tracking active flag (optional)', 'Penanda nomor seri/produksi aktif (opsional)') },
              { key: 'production' as const, title: label('Lot flag (optional)', 'Penanda nomor produksi (opsional)') },
            ]}>{(field) => <label class="block space-y-1 text-sm"><span>{field.title}</span><select class={inputClass} value={mapping()[field.key] || ''} disabled={saving() || props.disabled} onChange={(event) => updateMapping(field.key, event.currentTarget.value)}><option value="">{label('Not mapped', 'Tidak dipetakan')}</option><For each={columns()}>{(column) => <option value={column.column}>{columnLetters(column.column)} — {column.heading || label('(blank)', '(kosong)')}</option>}</For></select></label>}</For>
          </div>
          <Show when={parsed()?.error}>{(message) => <p role="alert" class="text-sm text-destructive">{message()}</p>}</Show>
          <Show when={parsed()?.result}>{(result) => <>
            <div class="max-h-64 overflow-auto rounded-md border"><table class="w-full text-left text-sm"><thead><tr class="border-b"><th class="p-2">{label('Row', 'Baris')}</th><th class="p-2">{label('Code', 'Kode')}</th><th class="p-2">{label('Suggestions', 'Saran')}</th><th class="p-2">{label('Issue', 'Masalah')}</th></tr></thead><tbody><For each={result().preview}>{(entry) => <tr class="border-b last:border-0"><td class="p-2 tabular-nums">{entry.row}</td><td class="p-2">{entry.code}</td><td class="p-2"><Show when={entry.kind}>{(kind) => <div class="text-xs text-muted-foreground">{kindLabel(kind())}</div>}</Show><For each={result().data.suggestions[entry.code] && !entry.issues.some(issue => issue !== conflictingBrand) ? result().data.suggestions[entry.code] : []}>{(suggestion) => <div>{suggestion.identifier}{suggestion.expiration_date ? ` · ${suggestion.expiration_date}` : ''}</div>}</For></td><td class="p-2"><Show when={entry.issues.length} fallback="—"><For each={entry.issues}>{(issue) => <div>{issueLabel(issue)}</div>}</For></Show></td></tr>}</For></tbody></table></div>
            <label class="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed()} disabled={saving() || props.disabled} onChange={(event) => setConfirmed(event.currentTarget.checked)} /><span>{label('I have reviewed the preview and confirm this import.', 'Saya telah meninjau pratinjau dan mengonfirmasi impor ini.')}</span></label>
          </>}</Show>
        </>}</Show>
        <Show when={error()}>{(message) => <p role="alert" class="text-sm text-destructive">{message()}</p>}</Show>
        <div class="flex justify-end gap-2"><Button type="button" variant="outline" disabled={saving()} onClick={close}>{label('Cancel', 'Batal')}</Button><Button type="button" disabled={props.disabled || loading() || saving() || !parsed()?.result || !confirmed()} onClick={() => void submit()}>{saving() ? label('Importing…', 'Mengimpor…') : label('Import', 'Impor')}</Button></div>
      </div>
    </ImportPopup>
  </>;
};
