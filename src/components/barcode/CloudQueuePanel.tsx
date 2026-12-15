import { createEffect, createSignal, onCleanup, Show, type Component } from 'solid-js';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '~/components/ui/alert-dialog';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { getCloudQueueSnapshot, restoreCloudQueue, saveCloudQueue, type CloudQueueSnapshot, type QueueSyncProgress } from '~/lib/barcode-queue-sync-client';
import type { BarcodeQueueSummary } from '~/lib/barcode-queue-db';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';

type Confirmation = { action: 'save' | 'restore'; owner: string; local: BarcodeQueueSummary; cloud: CloudQueueSnapshot | null };

export const CloudQueuePanel: Component<{ open: boolean }> = (props) => {
  const ws = useBarcodeWorkspace();
  const { t } = useI18n();
  const [cloud, setCloud] = createSignal<CloudQueueSnapshot | null>();
  const [loading, setLoading] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal('');
  const [success, setSuccess] = createSignal<'saved' | 'restored'>();
  const [progress, setProgress] = createSignal<QueueSyncProgress>();
  const [confirmation, setConfirmation] = createSignal<Confirmation>();
  let controller: AbortController | undefined;
  let sequence = 0;
  let alive = true;

  const refresh = async () => {
    const id = ++sequence;
    controller?.abort();
    const next = new AbortController();
    controller = next;
    setLoading(true); setError(''); setCloud(undefined);
    try {
      const result = await getCloudQueueSnapshot(next.signal);
      if (alive && id === sequence) setCloud(result);
    } catch (cause) {
      if (alive && id === sequence && !next.signal.aborted) setError(cause instanceof Error ? cause.message : t('barcode.cloudFailed'));
    } finally { if (alive && id === sequence) setLoading(false); }
  };
  createEffect(() => ws.queueOwner(), () => {
    sequence++; controller?.abort(); controller = undefined;
    setCloud(undefined); setConfirmation(undefined); setBusy(false); setProgress(undefined); setError(''); setSuccess(undefined);
  });
  onCleanup(() => { alive = false; sequence++; controller?.abort(); });
  createEffect(() => props.open, (open) => {
    if (open) { setSuccess(undefined); void refresh(); }
    else { sequence++; controller?.abort(); }
  });
  const ask = (action: 'save' | 'restore') => {
    const owner = ws.queueOwner();
    const local = ws.queueSummary();
    const remote = cloud();
    if (!owner || !local || remote === undefined || (action === 'save' && !local.rowCount) || (action === 'restore' && !remote)) return;
    setConfirmation({ action, owner, local: { ...local }, cloud: remote });
  };
  const run = async () => {
    const selected = confirmation();
    if (!selected || busy() || selected.owner !== ws.queueOwner()) return;
    const id = ++sequence;
    controller?.abort();
    const current = new AbortController();
    controller = current;
    setBusy(true); setError(''); setSuccess(undefined); setProgress(undefined);
    try {
      const queue = ws.bindQueueSync();
      if (selected.action === 'save') {
        const saved = await saveCloudQueue(queue, selected.local, selected.cloud, current.signal, (value) => { if (alive && id === sequence) setProgress(value); });
        if (alive && id === sequence) { setCloud(saved); setSuccess('saved'); }
      } else {
        if (!selected.cloud) throw new Error(t('barcode.cloudNone'));
        await restoreCloudQueue(queue, selected.local.revision, selected.cloud, current.signal, (value) => { if (alive && id === sequence) setProgress(value); });
        if (alive && id === sequence) setSuccess('restored');
      }
      if (alive && id === sequence) setConfirmation(undefined);
    } catch (cause) {
      if (alive && id === sequence && !current.signal.aborted) {
        setError(cause instanceof Error ? cause.message : t('barcode.cloudFailed'));
        setConfirmation(undefined);
        try { const latest = await getCloudQueueSnapshot(current.signal); if (alive && id === sequence) setCloud(latest); } catch { if (alive && id === sequence) setCloud(undefined); }
      }
    } finally { if (alive && id === sequence) setBusy(false); }
  };

  return <>
    <Show when={props.open}>
      <div class="space-y-2 border-t border-border p-4 text-sm">
        <Show when={loading()}><p role="status">{t('barcode.cloudLoading')}</p></Show>
        <Show when={cloud() === null}><p>{t('barcode.cloudNone')}</p></Show>
        <Show when={cloud()}>{(value) => <p class="tabular-nums">{t('barcode.cloudMeta', { date: value().savedAt, count: value().rowCount })}</p>}</Show>
        <Show when={error()}>{(value) => <p class="text-destructive" role="alert">{value()}</p>}</Show>
        <Show when={success()}>{(value) => <p role="status">{value() === 'saved' ? t('barcode.cloudSaved') : t('barcode.cloudRestored')}</p>}</Show>
        <Show when={progress()}>{(value) => <p class="tabular-nums" role="status">{t('barcode.cloudProgress', { rows: value().rows, chunks: value().chunks })}</p>}</Show>
        <div class="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={loading() || busy() || !ws.queueReady() || ws.queueBusy() || cloud() === undefined || !(ws.queueSummary()?.rowCount)} onClick={() => ask('save')}>{t('barcode.cloudSave')}</Button>
          <Button type="button" variant="outline" size="sm" disabled={loading() || busy() || !ws.queueReady() || ws.queueBusy() || !cloud()} onClick={() => ask('restore')}>{t('barcode.cloudRestore')}</Button>
        </div>
      </div>
    </Show>
    <AlertDialog open={!!confirmation()} onOpenChange={(value) => { if (!value && !busy()) setConfirmation(undefined); }}>
      <AlertDialogContent>
        <AlertDialogTitle>{confirmation()?.action === 'save' ? t('barcode.cloudSave') : t('barcode.cloudRestore')}</AlertDialogTitle>
        <AlertDialogDescription>{confirmation()?.action === 'save' ? t('barcode.cloudSaveConfirm', { local: confirmation()?.local.rowCount ?? 0, cloud: confirmation()?.cloud?.rowCount ?? 0 }) : t('barcode.cloudRestoreConfirm', { local: confirmation()?.local.rowCount ?? 0, cloud: confirmation()?.cloud?.rowCount ?? 0 })}</AlertDialogDescription>
        <Show when={progress()}>{(value) => <p class="text-sm tabular-nums" role="status">{t('barcode.cloudProgress', { rows: value().rows, chunks: value().chunks })}</p>}</Show>
        <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" size="sm" disabled={busy()} onClick={() => setConfirmation(undefined)}>{t('common.cancel')}</Button>
          <Button type="button" size="sm" disabled={busy()} onClick={() => void run()}>{confirmation()?.action === 'save' ? t('barcode.cloudSave') : t('barcode.cloudRestore')}</Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  </>;
};
