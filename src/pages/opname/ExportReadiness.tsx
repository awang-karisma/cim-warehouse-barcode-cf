import { createEffect, createSignal, For, onSettled, Show, type Component } from 'solid-js';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { getStockExportHistory, getStockExportReadiness, getStockExportRows, getStockReconciliationReport, recordStockExport, recordStockReconciliationReport, setStockReferenceReuse } from '~/lib/stock-functions';
import { buildExportWorkbookBlob, buildReconciliationReportWorkbookBlob } from '~/lib/warehouse-xlsx-export';
import type { StockExportReadiness } from '~/lib/stock-export-readiness';
import type { StockCountLine, StockCountSessionHeader } from '~/types';
import { readToken } from './opname-utils';

export const ExportReadiness: Component<{ session: StockCountSessionHeader; lines: StockCountLine[]; canWrite: boolean; canExport: boolean; onRefresh: () => Promise<void> }> = (props) => {
  const { t, locale } = useI18n();
  const [data, setData] = createSignal<StockExportReadiness>();
  const [error, setError] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const [history, setHistory] = createSignal<Array<{ id: number; revision: number; output_type: string; actor: string; created_at: string }>>([]);
  const [page, setPage] = createSignal(0);
  let request = 0;
  onSettled(() => () => { request++; });
  async function load(id: number) {
    const sequence = ++request;
    const result = await getStockExportReadiness(id);
    if (sequence !== request || props.session.id !== id) return;
    if (result.ok) setData(result.data);
    else { setData(undefined); setError(result.message); }
  }
  createEffect(() => [props.session.id, props.session.revision, props.session.status, props.lines] as const, ([id]) => { setData(undefined); setHistory([]); setPage(0); void load(id); void loadHistory(id); });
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
          if (props.session.id === id) {
            await load(id);
            setError(result.ok ? '' : t('localCount.referenceEvidenceChanged'));
          }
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
    };
    const prefixes: Record<string, string> = { 'Invalid identifier allocation': 'Alokasi nomor tidak valid', 'Conflicting actual allocation': 'Alokasi aktual bertentangan', 'New identifier': 'Nomor baru', 'Expiration Date differs': 'Tanggal kedaluwarsa berbeda', 'Reference Expiration Date missing': 'Tanggal kedaluwarsa referensi tidak ada', 'Tracking Reference contradicts actual allocation': 'Referensi bertentangan dengan alokasi aktual', 'Dispatch identifiers incomplete': 'Nomor pengiriman belum lengkap', 'Dispatch identifiers exceed quantity': 'Nomor pengiriman melebihi kuantitas', 'Dispatch Expiration Date conflicts': 'Tanggal kedaluwarsa pengiriman bertentangan', 'Tracking Reference contradicts documented Expiration Date': 'Referensi bertentangan dengan tanggal kedaluwarsa yang dicatat' };
    if (translations[message]) return translations[message];
    const quantityIssue = /^(Snapshot|Physical|Reconciled|Physical identifier|Physical expiration|Dispatch|Dispatch identifier|Reference) quantity is invalid or out of range(?:: (.*))?$/.exec(message);
    if (quantityIssue) {
      const labels: Record<string, string> = { Snapshot: 'Snapshot', Physical: 'Fisik', Reconciled: 'Rekonsiliasi', 'Physical identifier': 'Nomor fisik', 'Physical expiration': 'Kedaluwarsa fisik', Dispatch: 'Pengiriman', 'Dispatch identifier': 'Nomor pengiriman', Reference: 'Referensi' };
      return `Kuantitas ${labels[quantityIssue[1]]} tidak valid atau di luar batas${quantityIssue[2] ? `: ${quantityIssue[2]}` : ''}`;
    }
    const split = message.indexOf(':');
    return split > 0 && prefixes[message.slice(0, split)] ? `${prefixes[message.slice(0, split)]}${message.slice(split)}` : message;
  };
  return <section class="space-y-3 rounded-md border p-4" aria-label={t('localCount.exportReadiness')}>
    <h2 class="text-sm font-semibold">{t('localCount.exportReadiness')}</h2>
    <Show when={error()}>{value => <p role="alert" class="text-sm">{value()}</p>}</Show>
    <Show when={data()} fallback={<p class="text-sm text-muted-foreground">{t('common.loading')}</p>}>{value => <>
      <div id="opname-export-actions" class="space-y-3">
      <p class="text-sm">{props.session.status === 'verified' ? (value().ready ? t('localCount.verifiedTrackingReady') : t('localCount.verifiedTrackingIncomplete')) : t('localCount.proposedReadiness')}</p>
      <Show when={props.canExport && props.session.status === 'verified'}>
        <p class="text-sm text-muted-foreground">{t('localCount.exportDoesNotProcess')}</p>
        <div class="flex flex-wrap gap-2">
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
      <For each={value().lines.slice(page() * 25, (page() + 1) * 25)}>{item => {
        const line = () => props.lines.find(candidate => candidate.id === item.line_id);
        return <div class="space-y-1 border-t pt-3 text-sm">
          <p class="font-medium">{item.item_code} · {item.item_name}</p>
          <p class="tabular-nums">{t('excelImport.expectedQty')}: {line()?.expected_qty ?? '—'} · {t('nativeImport.comparison')}: {item.reference_total ?? t('nativeImport.missing')} · {t('localCount.reconciledQuantity')}: {line()?.proposed_reconciled_qty ?? '—'}</p>
          <For each={item.blockers}>{text => <p>{t('localCount.readinessBlocker')}: {issue(text)}</p>}</For>
          <For each={item.warnings}>{text => <p>{issue(text)}</p>}</For>
          <Show when={item.reference_confirmed}><p>{t('localCount.referenceConfirmed', { user: item.confirmed_by ?? '', unit: line()?.unit ?? '' })}</p></Show>
          <For each={item.allocations}>{allocation => <p class="tabular-nums">{allocation.identifier} · {allocation.quantity} · {allocation.provenance === 'actual' ? t('localCount.actualAllocation') : t('localCount.referenceAllocation')}</p>}</For>
          <Show when={props.canWrite && props.session.status === 'active' && props.session.is_lock_owner && line() && (line()!.tracking_type === 'lot' || line()!.tracking_type === 'serial')}>
            <Button type="button" variant="outline" size="sm" disabled={busy() || value().snapshot_nonce !== props.session.snapshot_nonce} onClick={() => void choose(line()!, !item.reference_confirmed)}>{item.reference_confirmed ? t('localCount.removeReferenceConfirmation') : t('localCount.confirmReferenceUnit', { unit: line()!.unit })}</Button>
          </Show>
        </div>;
      }}</For>
      <Show when={value().lines.length > 25}><div class="flex items-center gap-2 text-sm tabular-nums">
        <Button type="button" variant="outline" size="sm" disabled={page() === 0} onClick={() => setPage(page() - 1)}>{t('localCount.readinessPrevious')}</Button>
        <span>{page() + 1} / {Math.ceil(value().lines.length / 25)}</span>
        <Button type="button" variant="outline" size="sm" disabled={(page() + 1) * 25 >= value().lines.length} onClick={() => setPage(page() + 1)}>{t('localCount.readinessNext')}</Button>
      </div></Show>
    </>}</Show>
  </section>;
};
