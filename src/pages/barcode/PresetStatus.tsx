import { Show } from 'solid-js';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';

export function PresetStatus() {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();
  return <Show when={ws.statusMessage()}>{(message) => (
    <div class={['bp-preset-status', { 'bp-preset-status-error': message().type === 'error' }]} role={message().type === 'error' ? 'alert' : 'status'}>
      <span>{message().text}</span>
      <div class="bp-inline-actions">
        <Show when={message().retry}>
          <Button size="sm" variant="outline" onClick={() => void ws.retrySavedPresetRefresh()}>{t('common.retry')}</Button>
        </Show>
        <Button size="sm" variant="ghost" onClick={ws.clearStatusMessage}>{t('common.close')}</Button>
      </div>
    </div>
  )}</Show>;
}
