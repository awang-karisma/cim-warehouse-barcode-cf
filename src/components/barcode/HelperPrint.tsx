import { createSignal, Show, type Component } from 'solid-js';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { createBarcodePrintClient, type BarcodePrintClient, type BarcodePrintRequest } from '~/lib/barcode-print-client';

export type HelperPrintState = 'idle' | 'checking' | 'printing' | 'success' | 'error';

/** One print through the local Helper: status check, send, and the error to show. Shared by the Preview tab and Test Print. */
export function createHelperPrintJob(client: BarcodePrintClient = createBarcodePrintClient()) {
  const [state, setState] = createSignal<HelperPrintState>('idle');
  const [printer, setPrinter] = createSignal('');
  const [error, setError] = createSignal<{ key: string; mayHaveSent: boolean }>();
  const busy = () => state() === 'checking' || state() === 'printing';
  /** False once a batch may have reached the printer: never retry automatically. */
  const canRetry = () => !error()?.mayHaveSent;
  const canPrint = () => !busy() && state() !== 'success' && canRetry();

  const check = async () => {
    setError(undefined);
    setPrinter('');
    setState('checking');
    const result = await client.status();
    if (!result.ok) {
      setState('error');
      setError({ key: result.error.kind, mayHaveSent: result.error.mayHaveSent });
      return false;
    }
    setPrinter(result.value.printer ?? '');
    if (result.value.busy) {
      setState('error');
      setError({ key: 'busy', mayHaveSent: false });
      return false;
    }
    setState('idle');
    return true;
  };

  const print = async (request: BarcodePrintRequest) => {
    if (busy()) return;
    if (!await check()) return;
    setState('printing');
    const result = await client.print(request);
    if (!result.ok) {
      setState('error');
      setError({ key: result.error.kind, mayHaveSent: result.error.mayHaveSent });
      return;
    }
    setPrinter(result.value.printer);
    setState('success');
  };

  const reset = () => {
    setState('idle');
    setError(undefined);
    setPrinter('');
  };

  return { state, printer, error, busy, canRetry, canPrint, check, print, reset };
}

export type HelperPrintJob = ReturnType<typeof createHelperPrintJob>;

/** Progress, result and error of a Helper print, with the browser-print fallback after an error. */
export const HelperPrintStatus: Component<{ job: HelperPrintJob; browserPrintLabel: string; onBrowserPrint: () => void }> = (props) => {
  const { t } = useI18n();
  const errorText = (kind: string, mayHaveSent: boolean) => {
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
  return (
    <div class="space-y-3" aria-live="polite">
      <Show when={props.job.state() === 'checking'}>
        <p class="text-sm" role="status">{t('barcode.helperChecking')}</p>
      </Show>
      <Show when={props.job.printer()}>
        {(printer) => <p class="text-sm text-muted-foreground">{t('barcode.helperPrinter', { printer: printer() })}</p>}
      </Show>
      <Show when={props.job.error()}>
        {(error) => <p class="text-sm text-destructive" role="alert">{errorText(error().key, error().mayHaveSent)}</p>}
      </Show>
      <Show when={props.job.state() === 'printing'}>
        <p class="text-sm" role="status">{t('barcode.helperPrinting')}</p>
      </Show>
      <Show when={props.job.state() === 'success'}>
        <p class="text-sm text-emerald-700" role="status">{t('barcode.helperSuccess', { printer: props.job.printer() })}</p>
      </Show>
      <Show when={props.job.state() === 'error'}>
        <div class="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p class="text-xs">{t('barcode.helperBrowserFallback')}</p>
          <Button type="button" variant="outline" size="sm" class="shrink-0" onClick={() => props.onBrowserPrint()}>{props.browserPrintLabel}</Button>
        </div>
      </Show>
    </div>
  );
};
