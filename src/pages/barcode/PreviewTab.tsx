import { Show, type Component } from 'solid-js';
import { PrintPreview } from '~/components/barcode/PrintPreview';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';

export const PreviewTab: Component = () => {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();

  return (
    <div class="barcode-print-root bp-preview-root">
      <Show when={ws.statusMessage()}>
        <div
          class={[
            'no-print flex flex-wrap items-center justify-between gap-2 rounded px-3 py-2 text-xs',
            ws.statusMessage()!.type === 'error'
              ? 'border border-destructive/20 bg-destructive/10 text-destructive'
              : 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
          ]}
          role={ws.statusMessage()!.type === 'error' ? 'alert' : 'status'}
        >
          <span>{ws.statusMessage()!.text}</span>
          <div class="flex items-center gap-2">
            <Show when={ws.statusMessage()!.retry}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-7 text-xs"
                onClick={() => void ws.retrySavedPresetRefresh()}
              >
                {t('common.retry')}
              </Button>
            </Show>
            <button
              type="button"
              aria-label={t('common.close')}
              onClick={ws.clearStatusMessage}
              class="font-bold opacity-70 hover:opacity-100"
            >
              ×
            </button>
          </div>
        </div>
      </Show>

      <div class="barcode-print-card bp-preview-card">
        <PrintPreview />
      </div>
    </div>
  );
};
