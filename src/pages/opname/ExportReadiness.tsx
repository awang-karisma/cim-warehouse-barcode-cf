import { createEffect, createSignal, For, onSettled, Show, type Component } from 'solid-js';
import { Portal } from '@solidjs/web';
import { Button } from '~/components/ui/button';
import { issueStockOpnameForm, previewStockSessionReplacement, replaceStockSessionFromForm, getStockExportHistory, getStockExportReadiness, getStockExportRows, getStockReconciliationReport, recordStockExport, recordStockReconciliationReport, setStockReferenceReuse } from '~/lib/stock-functions';
import { buildStokOpnameFormWorkbookBlob, parseStokOpnameFormWorkbook } from '~/lib/opname-form';
import { buildExportWorkbookBlob, buildReconciliationReportWorkbookBlob } from '~/lib/warehouse-xlsx-export';
import type { StockExportReadiness } from '~/lib/stock-export-readiness';
import type { StockCountLine, StockCountSessionHeader } from '~/types';
import { useI18n } from '~/i18n';
import { readToken } from './opname-utils';

export const ExportReadiness: Component<{ session: StockCountSessionHeader; lines: StockCountLine[]; canWrite: boolean; canExport: boolean; canReplace?: boolean; onRefresh: () => Promise<void>; selectedLineId: number | null; onData: (value: StockExportReadiness | undefined) => void; itemTarget: HTMLElement | undefined }> = (props) => {
  const { t, locale } = useI18n();
  const [data, setData] = createSignal<StockExportReadiness>();
  const [error, setError] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const [history, setHistory] = createSignal<Array<{ id: number; revision: number; output_type: string; actor: string; created_at: string }>>([]);
  let request = 0;
  onSettled(() => () => { request++; });
  async function load(id: number) {
    const sequence = ++request;
    const result = await getStockExportReadiness(id);
    if (sequence !== request || props.session.id !== id) return;
    if (result.ok) { setData(result.data); props.onData(result.data); setError(''); }
    else { setData(undefined); props.onData(undefined); setError(result.message); }
  }
  createEffect(() => [props.session.id, props.session.revision, props.session.status, props.lines] as const, ([id]) => { setData(undefined); props.onData(undefined); setError(''); setHistory([]); void load(id); void loadHistory(id); });
  async function loadHistory(id: number) {
    const result = await getStockExportHistory(id);
    if (props.session.id === id && result.ok) setHistory(result.data);
  }
  async function download() {
    const snapshot = data();
    const id = props.session.id;
    if (!snapshot?.ready || !props.canExport || props.session.status !== 'verified' || snapshot.revision !== props.session.revision || snapshot.verified_revision !== props.session.revision || busy()) return;
    setBusy(true);
    setError('');
    try {
      const result = await getStockExportRows(id, snapshot.revision, snapshot.snapshot_nonce);
      if (!result.ok) throw new Error(result.message);
      const workbook = await buildExportWorkbookBlob(result.data.rows);
      const recorded = await recordStockExport(id, snapshot.revision, snapshot.snapshot_nonce);
      if (!recorded.ok) throw new Error(recorded.message);
      void loadHistory(id);
      const url = URL.createObjectURL(workbook);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.data.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setError(error instanceof Error ? error.message : t('localCount.requestFailed')); }
    finally { setBusy(false); }
  }
  async function downloadForm() {
    const snapshot = data();
    const id = props.session.id;
    if (!snapshot || !props.canExport || props.session.status !== 'verified' || busy()) return;
    setBusy(true); setError('');
    try {
      const rows = props.lines.map((line, index) => ({
        no: index + 1, itemName: line.item_name, itemCode: line.item_code, unit: line.unit,
        quantity: line.expected_qty ?? '0', physicalQty: line.counted_qty,
        status: line.variance === '0' ? 'SESUAI' : 'TIDAK SESUAI',
        expiredDate: (line.expiration_entries ?? []).map(entry => entry.expiration_date).join(';'),
        lot: line.tracking_entries.map(entry => line.tracking_type === 'lot' ? `${entry.identifier} (${entry.quantity})` : entry.identifier).join(';'),
        keterangan: line.pending_issues.map(issue => `${issue.quantity} ${issue.direction === 'receipt' ? 'dari' : 'dikirim ke'} ${issue.recipient ?? ''}`.trim()).join('\\n'),
        catatan: line.item_notes ?? '', trackingType: line.tracking_type,
      }));
      const issued = await issueStockOpnameForm(id, rows);
      if (!issued.ok) throw new Error(issued.message);
      const workbook = await buildStokOpnameFormWorkbookBlob({ companyName: props.session.warehouse_name, sessionDate: props.session.snapshot_at, rows, identity: issued.data.identity });
      const url = URL.createObjectURL(workbook); const link = document.createElement('a'); link.href = url; link.download = `stok-opname-${id}-revision-${props.session.revision}.xlsx`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setError(error instanceof Error ? error.message : t('localCount.requestFailed')); }
    finally { setBusy(false); }
  }
  async function replaceFromForm(file: File | undefined) {
    if (!file || !props.canReplace || busy()) return;
    setBusy(true); setError('');
    try {
      const form = await parseStokOpnameFormWorkbook(file);
      const preview = await previewStockSessionReplacement(props.session.id, form);
      if (!preview.ok) throw new Error(preview.message);
      const typed = window.prompt(`Type session ID ${props.session.id} to replace ${preview.data.changedCount} item results`);
      if (typed === null) return;
      const result = await replaceStockSessionFromForm(props.session.id, form, { typedSessionId: typed, revision: preview.data.revision, nonce: form.identity.snapshotNonce, rowsHash: preview.data.rowsHash });
      if (!result.ok) throw new Error(result.message);
      await props.onRefresh();
    } catch (error) { setError(error instanceof Error ? error.message : t('localCount.requestFailed')); }
    finally { setBusy(false); }
  }
  async function downloadReport() {
    const snapshot = data();
    const id = props.session.id;
    if (!snapshot || !props.canExport || props.session.status !== 'verified' || snapshot.revision !== props.session.revision || snapshot.verified_revision !== props.session.revision || busy()) return;
    setBusy(true);
    setError('');
    try {
      const result = await getStockReconciliationReport(id, snapshot.revision, snapshot.snapshot_nonce);
      if (!result.ok) throw new Error(result.message);
      const workbook = await buildReconciliationReportWorkbookBlob(result.data);
      const recorded = await recordStockReconciliationReport(id, snapshot.revision, snapshot.snapshot_nonce);
      if (!recorded.ok) throw new Error(recorded.message);
      void loadHistory(id);
      const url = URL.createObjectURL(workbook);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.data.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setError(error instanceof Error ? error.message : t('localCount.requestFailed')); }
    finally { setBusy(false); }
  }

  async function choose(line: StockCountLine, confirmed: boolean) {
    const id = props.session.id;
    const sequence = ++request;
    setBusy(true);
    const snapshot = data()?.snapshot_nonce;
    if (!snapshot || snapshot !== props.session.snapshot_nonce) { setBusy(false); return; }
    const result = await setStockReferenceReuse(id, line.id, readToken(id) ?? '', confirmed, confirmed ? line.unit : '', snapshot);
    if (props.session.id === id && sequence === request) {
      if (result.ok || result.status === 409) {
        try {
          await props.onRefresh();
          if (props.session.id === id) setError(result.ok ? '' : t('localCount.referenceEvidenceChanged'));
          if (!result.ok) queueMicrotask(() => setError(t('localCount.referenceEvidenceChanged')));
        } catch (error) { setError(error instanceof Error ? error.message : t('localCount.requestFailed')); }
      } else setError(result.message);
    }
    setBusy(false);
  }
  const issue = (message: string) => {
    if (locale() !== 'id') return message;
    const translations: Record<string, string> = {
      'Reconciled Quantity is unresolved': 'Kuantitas rekonsiliasi belum diketahui',
      'Tracking Type is unclassified': 'Jenis pelacakan belum ditentukan',
      'Expiration requirement is unclassified': 'Kebutuhan tanggal kedaluwarsa belum ditentukan',
      'Physical Expiration Date is missing': 'Tanggal kedaluwarsa fisik belum lengkap',
      'Tracking identifiers conflict with None': 'Nomor pelacakan bertentangan dengan jenis Tanpa pelacakan',
      'Physical identifiers do not cover Physical Quantity': 'Nomor fisik belum mencakup seluruh kuantitas fisik',
      'Actual identifiers do not cover Reconciled Quantity': 'Nomor aktual belum mencakup seluruh kuantitas rekonsiliasi',
      'Tracking Reference is missing, ambiguous or has an inconsistent total': 'Referensi pelacakan tidak ada, ambigu, atau totalnya tidak sesuai',
      'Tracking Reference confirmation is stale; review and confirm again': 'Konfirmasi referensi sudah tidak berlaku; tinjau dan konfirmasi lagi',
      'Tracking Reference warehouse or cutoff is unproven': 'Gudang atau tanggal referensi belum terbukti',
      'Tracking Reference warehouse or cutoff conflicts with Snapshot': 'Gudang atau tanggal referensi bertentangan dengan Snapshot',
      'Physical identifiers exceed Physical Quantity': 'Nomor fisik melebihi kuantitas fisik',
      'Tracking Reference contains an unresolved matching item identity': 'Identitas barang pada referensi yang cocok belum ditentukan',
      'Reference Expiration Dates are insufficient to compare documented dates': 'Tanggal kedaluwarsa referensi belum cukup untuk dibandingkan dengan tanggal yang dicatat',
      'Tracking Reference unit conflicts with Snapshot': 'Satuan referensi bertentangan dengan Snapshot',
      'Tracking Reference total is out of range': 'Total referensi pelacakan di luar batas',
      'This Serial result has not been established as compatible with Accurate': 'Impor Accurate hanya tersedia untuk jumlah seri positif yang tidak berubah. Periksa nomor seri dan konfirmasi satuan pada Referensi Pelacakan yang sesuai.',
      'Reconciled Quantity cannot be represented safely in Excel': 'Kuantitas rekonsiliasi tidak dapat disimpan secara akurat di Excel',
      'Tracking identifier contains an ambiguous delimiter or whitespace': 'Nomor pelacakan mengandung pemisah atau spasi yang tidak valid',
      'Serial numbers differ from the Tracking Reference; check the final identifiers before exporting': 'Nomor seri berbeda dari Referensi Pelacakan; periksa nomor akhir sebelum mengekspor',
    };
    const prefixes: Record<string, string> = { 'Invalid identifier allocation': 'Alokasi nomor tidak valid', 'Conflicting actual allocation': 'Alokasi aktual bertentangan', 'New identifier': 'Nomor baru', 'Expiration Date differs': 'Tanggal kedaluwarsa berbeda', 'Reference Expiration Date missing': 'Tanggal kedaluwarsa referensi tidak ada', 'Tracking Reference contradicts actual allocation': 'Referensi bertentangan dengan alokasi aktual', 'Dispatch identifiers incomplete': 'Nomor pengiriman belum lengkap', 'Dispatch identifiers exceed quantity': 'Nomor pengiriman melebihi kuantitas', 'Dispatch Expiration Date conflicts': 'Tanggal kedaluwarsa pengiriman bertentangan', 'Tracking Reference contradicts documented Expiration Date': 'Referensi bertentangan dengan tanggal kedaluwarsa yang dicatat' };
    if (translations[message]) return translations[message];
    if (message.startsWith('Unresolved difference ')) return message.replace(/^Unresolved difference (.*): check the count and pending movements or correct the Stok Opname Form$/, 'Selisih $1 belum diselesaikan: periksa hitungan dan pergerakan tertunda atau perbaiki Formulir Stok Opname');
    if (message.startsWith('Choose incoming Lots or serials for ')) return message.replace(/^Choose incoming Lots or serials for (.*), or confirm the matching Tracking Reference$/, 'Pilih lot atau nomor seri masuk untuk $1, atau konfirmasi Referensi Pelacakan yang sesuai');
    const quantityIssue = /^(Snapshot|Physical|Reconciled|Physical identifier|Physical expiration|Dispatch|Dispatch identifier|Reference) quantity is invalid or out of range(?:: (.*))?$/.exec(message);
    if (quantityIssue) {
      const labels: Record<string, string> = { Snapshot: 'Snapshot', Physical: 'Fisik', Reconciled: 'Rekonsiliasi', 'Physical identifier': 'Nomor fisik', 'Physical expiration': 'Kedaluwarsa fisik', Dispatch: 'Pengiriman', 'Dispatch identifier': 'Nomor pengiriman', Reference: 'Referensi' };
      return `Kuantitas ${labels[quantityIssue[1]]} tidak valid atau di luar batas${quantityIssue[2] ? `: ${quantityIssue[2]}` : ''}`;
    }
    const split = message.indexOf(':');
    return split > 0 && prefixes[message.slice(0, split)] ? `${prefixes[message.slice(0, split)]}${message.slice(split)}` : message;
  };
  return <>
    <Show when={error()}>{value => <p role="alert" class="text-sm">{value()}</p>}</Show>
    <Show when={data()} fallback={<p class="text-sm text-muted-foreground">{t('common.loading')}</p>}>{value => <>
      <div id="opname-export-actions" class="space-y-3">
      <p class="text-sm">{props.session.status === 'verified' ? (value().ready ? t('localCount.verifiedTrackingReady') : t('localCount.verifiedTrackingIncomplete')) : t('localCount.proposedReadiness')}</p>
      <Show when={props.canExport && props.session.status === 'verified'}>
        <p class="text-sm text-muted-foreground">{t('localCount.exportDoesNotProcess')}</p>
        <div class="flex flex-wrap gap-2">
          <Show when={props.canReplace}><label class="inline-flex h-9 cursor-pointer items-center rounded-md border border-input px-3 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-within:ring-2 focus-within:ring-ring"><span>{locale() === 'id' ? 'Ganti dari Formulir' : 'Replace from Form'}</span><input class="sr-only" type="file" accept=".xlsx" disabled={busy()} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void replaceFromForm(file); }} /></label></Show>
          <Button type="button" variant="outline" size="sm" disabled={busy()} onClick={() => void downloadForm()}>{locale() === 'id' ? 'Unduh Formulir Stok Opname' : 'Download Stock Opname Form'}</Button>
          <Button type="button" size="sm" disabled={busy() || !value().ready || value().revision !== props.session.revision || value().verified_revision !== props.session.revision} onClick={() => void download()}>{t('localCount.downloadAccurate')}</Button>
          <Button type="button" variant="outline" size="sm" disabled={busy() || value().revision !== props.session.revision || value().verified_revision !== props.session.revision} onClick={() => void downloadReport()}>{t('localCount.downloadReconciliationReport')}</Button>
        </div>
        <p class="text-xs text-muted-foreground">{t('localCount.reportDoesNotClaimAccurate')}</p>
      </Show>
      </div>
      <Show when={history().length > 0}>
        <h3 class="text-sm font-medium">{t('localCount.generatedOutputs')}</h3>
        <ul class="space-y-1 text-sm tabular-nums"><For each={history()}>{entry => <li>{entry.output_type === 'accurate_import' ? t('localCount.accurateOutput') : t('localCount.reportOutput')} · {t('localCount.outputRevision', { revision: entry.revision })} · {entry.actor} · {entry.created_at}</li>}</For></ul>
      </Show>
      <Show when={props.session.status === 'active' && value().snapshot_nonce !== props.session.snapshot_nonce}>
        <p class="text-sm">{t('localCount.referenceEvidenceChanged')}</p>
        <Button type="button" variant="outline" size="sm" disabled={busy()} onClick={() => void props.onRefresh().catch(error => setError(error instanceof Error ? error.message : t('localCount.requestFailed')))}>{t('localCount.refreshReadiness')}</Button>
      </Show>
      <Show when={value().lines.find(item => item.line_id === (props.selectedLineId ?? value().lines[0]?.line_id))}>{item => <Portal mount={props.itemTarget ?? document.body}>
        {(() => { const line = () => props.lines.find(candidate => candidate.id === item().line_id); return <div class="space-y-1.5 rounded-lg border border-border bg-card p-3.5 text-xs text-muted-foreground">
          <p class="font-semibold text-foreground"><span class="font-mono">{item().item_code}</span> · {item().item_name}</p>
          <p class="tabular-nums">{t('excelImport.expectedQty')}: {line()?.expected_qty ?? '—'} · {t('nativeImport.comparison')}: {item().reference_total ?? t('nativeImport.missing')} · {t('localCount.reconciledQuantity')}: {line()?.proposed_reconciled_qty ?? '—'}</p>
          <For each={item().blockers}>{text => <p class="text-red-700 dark:text-red-300">{t('localCount.readinessBlocker')}: {issue(text)}</p>}</For>
          <For each={item().warnings}>{text => <p class="text-amber-700 dark:text-amber-300">{issue(text)}</p>}</For>
          <Show when={item().reference_confirmed}><p>{t('localCount.referenceConfirmed', { user: item().confirmed_by ?? '', unit: line()?.unit ?? '' })}</p></Show>
          <For each={item().allocations}>{allocation => <p class="tabular-nums"><span class="font-mono text-foreground">{allocation.identifier}</span> · {allocation.quantity} · {allocation.provenance === 'actual' ? t('localCount.actualAllocation') : t('localCount.referenceAllocation')}</p>}</For>
          <Show when={props.canWrite && props.session.status === 'active' && props.session.is_lock_owner && line() && (line()!.tracking_type === 'lot' || line()!.tracking_type === 'serial')}>
            <Button type="button" variant="outline" size="sm" class="mt-1 h-8 text-xs" disabled={busy() || value().snapshot_nonce !== props.session.snapshot_nonce} onClick={() => void choose(line()!, !item().reference_confirmed)}>{item().reference_confirmed ? t('localCount.removeReferenceConfirmation') : t('localCount.confirmReferenceUnit', { unit: line()!.unit })}</Button>
          </Show>
        </div>; })()}
      </Portal>}</Show>
    </>}</Show>
  </>;
};
