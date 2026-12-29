import { For, Show, type Component } from 'solid-js';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '~/components/ui/alert-dialog';
import { Button } from '~/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table';
import { useI18n } from '~/i18n';
import type { ParsedStokOpnameFormWorkbook } from '~/lib/opname-form';
import type { SessionReplacementPreview, SessionReplacementValue } from '~/server/stock/session-replacement';
import type { WarehouseErrorDetail } from '~/types';
import { replacementMessage } from './replacement-messages';

export type SessionReplacementDialogState =
  | { kind: 'preview'; form: ParsedStokOpnameFormWorkbook; preview: SessionReplacementPreview }
  | { kind: 'invalid'; message: string; details: WarehouseErrorDetail[] };

/** Everything that makes up an item's result; pending movements are history only. */
function resultKey(value: SessionReplacementValue): string {
  return JSON.stringify([value.resultQty, value.physicalQty, value.status, value.tracking, value.expiration, value.notes, value.keterangan]);
}

function trackingText(value: SessionReplacementValue): string {
  const ids = value.tracking.map(entry => value.trackingType === 'lot' ? `${entry.identifier} (${entry.quantity})` : entry.identifier);
  return ids.length ? ids.join('; ') : '—';
}

function notesText(value: SessionReplacementValue): string {
  return [value.keterangan, value.notes].filter(Boolean).join(' / ') || '—';
}

export const SessionReplacementDialog: Component<{
  sessionId: number;
  state: SessionReplacementDialogState | undefined;
  typed: string;
  busy: boolean;
  error: string;
  errorDetails: WarehouseErrorDetail[];
  onTyped: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}> = (props) => {
  const { t, locale } = useI18n();
  const message = (text: string) => replacementMessage(text, locale());
  const detailText = (detail: WarehouseErrorDetail) => detail.row
    ? t('localCount.replaceRowError', { row: detail.row, code: detail.code ?? '—', message: message(detail.message) })
    : t('localCount.replaceCodeError', { code: detail.code ?? '—', message: message(detail.message) });
  const preview = () => props.state?.kind === 'preview' ? props.state.preview : undefined;
  const changes = () => {
    const value = preview();
    if (!value) return [];
    return value.after.map((after, index) => ({ before: value.before[index], after })).filter(item => !item.before || resultKey(item.before) !== resultKey(item.after));
  };
  const movementCount = () => preview()?.before.reduce((total, item) => total + (item.movements?.length ?? 0), 0) ?? 0;
  const confirmable = () => !props.busy && props.typed.trim() === String(props.sessionId);

  return (
    <AlertDialog open={!!props.state} onOpenChange={(open) => { if (!open && !props.busy) props.onCancel(); }}>
      <AlertDialogContent class="max-w-3xl">
        <Show when={props.state?.kind === 'invalid' ? props.state : undefined}>{invalid => <>
          <AlertDialogTitle>{t('localCount.replaceInvalidTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('localCount.replaceInvalidDescription')}</AlertDialogDescription>
          <p role="alert" class="text-sm font-medium">{message(invalid().message)}</p>
          <Show when={invalid().details.length > 0}>
            <ul class="max-h-72 list-disc space-y-1 overflow-y-auto pl-5 text-sm tabular-nums" aria-label={t('localCount.replaceInvalidTitle')}>
              <For each={invalid().details}>{detail => <li>{detailText(detail)}</li>}</For>
            </ul>
          </Show>
          <div class="flex justify-end"><Button type="button" variant="outline" onClick={() => props.onCancel()}>{t('common.close')}</Button></div>
        </>}</Show>
        <Show when={preview()}>{value => <>
          <AlertDialogTitle>{t('localCount.replaceTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('localCount.replaceDescription', { id: value().sessionId, revision: value().revision, count: value().changedCount })}</AlertDialogDescription>
          <p role="alert" class="rounded-md border border-red-500/40 bg-red-50 p-3 text-sm font-medium text-red-950 dark:border-red-500/35 dark:bg-red-950/60 dark:text-red-100">{t('localCount.replaceWarning')}</p>
          <Show when={value().previousAccurateDownloads > 0} fallback={<p class="text-sm text-muted-foreground">{t('localCount.replaceNoPriorDownloads')}</p>}>
            <p class="rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-100">{t('localCount.replacePriorDownloads', { count: value().previousAccurateDownloads })}</p>
          </Show>
          <Show when={changes().length > 0} fallback={<p class="text-sm">{t('localCount.replaceNoChanges')}</p>}>
            <div class="max-h-80 overflow-auto rounded-md border">
              <Table class="text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('localCount.replaceItem')}</TableHead>
                    <TableHead />
                    <TableHead class="text-right">{t('localCount.replaceResult')}</TableHead>
                    <TableHead>{t('localCount.replaceStatus')}</TableHead>
                    <TableHead>{t('localCount.replaceTracking')}</TableHead>
                    <TableHead>{t('localCount.replaceNotes')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <For each={changes()}>{item => <>
                    <TableRow class="border-b-0">
                      <TableCell rowspan={2} class="align-top"><span class="font-mono">{item.after.itemCode}</span><br />{item.after.itemName}</TableCell>
                      <TableCell class="text-muted-foreground">{t('localCount.replaceBefore')}</TableCell>
                      <TableCell class="text-right tabular-nums">{item.before?.resultQty ?? '—'} {item.after.unit}</TableCell>
                      <TableCell>{item.before?.status ?? '—'}</TableCell>
                      <TableCell class="font-mono">{item.before ? trackingText(item.before) : '—'}</TableCell>
                      <TableCell>{item.before ? notesText(item.before) : '—'}</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell class="font-medium">{t('localCount.replaceAfter')}</TableCell>
                      <TableCell class="text-right font-medium tabular-nums">{item.after.resultQty} {item.after.unit}</TableCell>
                      <TableCell class="font-medium">{item.after.status}</TableCell>
                      <TableCell class="font-mono">{trackingText(item.after)}</TableCell>
                      <TableCell>{notesText(item.after)}</TableCell>
                    </TableRow>
                  </>}</For>
                </TableBody>
              </Table>
            </div>
          </Show>
          <Show when={value().after.length - changes().length > 0}><p class="text-xs text-muted-foreground">{t('localCount.replaceUnchanged', { count: value().after.length - changes().length })}</p></Show>
          <Show when={movementCount() > 0}><p class="text-xs text-muted-foreground">{t('localCount.replaceMovementsRetained', { count: movementCount() })}</p></Show>
          <label class="block space-y-1 text-sm">
            <span class="font-medium">{t('localCount.replaceTypeSessionId', { id: props.sessionId })}</span>
            <input class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" inputmode="numeric" autocomplete="off" value={props.typed} disabled={props.busy} onInput={(event) => props.onTyped(event.currentTarget.value)} />
          </label>
          <Show when={props.error}>{error => <div role="alert" class="space-y-1 text-sm">
            <p class="font-medium">{message(error())}</p>
            <ul class="list-disc pl-5 tabular-nums"><For each={props.errorDetails}>{detail => <li>{detailText(detail)}</li>}</For></ul>
          </div>}</Show>
          <div class="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={props.busy} onClick={() => props.onCancel()}>{t('common.cancel')}</Button>
            <Button type="button" variant="destructive" disabled={!confirmable()} onClick={() => props.onConfirm()}>{props.busy ? t('localCount.replacing') : t('localCount.replaceConfirm')}</Button>
          </div>
        </>}</Show>
      </AlertDialogContent>
    </AlertDialog>
  );
};
