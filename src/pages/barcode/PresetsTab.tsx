import { createSignal, For, Loading, Show } from 'solid-js';
import { useAuth } from '~/auth';
import { IconPlus } from '~/components/icons';
import { Button } from '~/components/ui/button';
import { TestPrintDialog, useCanTestPrint } from '~/components/barcode/TestPrint';
import { useI18n } from '~/i18n';
import { resolvePrintGrid } from '~/lib/barcode-print-layout';
import { testPrintAvailable, type TestPrintDesign } from '~/lib/barcode-test-print';
import { PRESETS, SERVER_PRESET_PREFIX, toPresetConfig, useBarcodeWorkspace } from '~/stores/barcodeWorkspace';
import type { PageDesign, PresetConfig } from '~/types';
import { PresetStatus } from './PresetStatus';

const BUILTINS = Object.entries(PRESETS);

function PresetRow(props: { preset: string; config: PresetConfig; saved?: PageDesign; onOpen: (key: string, mode: 'edit' | 'copy') => void; onTestPrint: (key: string) => void }) {
  const { t } = useI18n();
  const auth = useAuth();
  const ws = useBarcodeWorkspace();
  const canTestPrint = useCanTestPrint();
  const grid = () => resolvePrintGrid(props.config);
  const active = () => ws.presetKey() === props.preset && !ws.temporaryPreset();
  const media = () => props.config.paper === 'Roll' ? t('barcode.paperRoll') : props.config.paper === 'Custom' ? t('barcode.stockCustom') : props.config.paper;
  const actionName = () => props.saved ? `${props.config.name} #${props.saved.id}` : props.config.name;
  return (
    <li class="bp-library-row" data-active={active() ? '' : undefined}>
      <div class="bp-library-name">
        <strong>{props.config.name}</strong>
        <Show when={props.saved}>{(design) => <span class="bp-library-id bp-mono">#{design().id}</span>}</Show>
        <Show when={active()}><span class="bp-library-active">{t('barcode.activePreset')}</span></Show>
      </div>
      <dl class="bp-library-specs">
        <div><dt>{media()}</dt><dd class="bp-mono">{grid().sheetW} &times; {grid().sheetH} mm</dd></div>
        <div><dt>{t('barcode.labelProof')}</dt><dd class="bp-mono">{grid().lblW} &times; {grid().lblH} mm</dd></div>
        <div><dt>{t('barcode.stockGrid')}</dt><dd class="bp-mono">{grid().cols} &times; {grid().rowsPerSheet}</dd></div>
      </dl>
      <div class="bp-inline-actions bp-library-actions">
        <Button size="sm" variant={active() ? 'ghost' : 'outline'} disabled={active()} onClick={() => ws.selectPreset(props.preset)}
          aria-label={`${t('barcode.usePreset')}: ${actionName()}`}>{t('barcode.usePreset')}</Button>
        <Show when={props.saved && auth.hasPermission('design:update')}>
          <Button size="sm" variant="ghost" disabled={ws.isSaving()} onClick={() => props.onOpen(props.preset, 'edit')}
            aria-label={`${t('barcode.editPreset')}: ${actionName()}`}>{t('barcode.editPreset')}</Button>
        </Show>
        <Show when={auth.hasPermission('design:create')}>
          <Button size="sm" variant="ghost" disabled={ws.isSaving()} onClick={() => props.onOpen(props.preset, 'copy')}
            aria-label={`${t('barcode.copyPreset')}: ${actionName()}`}>{t('barcode.copyPreset')}</Button>
        </Show>
        <Show when={canTestPrint()}>
          <Button size="sm" variant="ghost" data-test-print-preset={props.preset} disabled={!testPrintAvailable(props.config)} onClick={() => props.onTestPrint(props.preset)}
            title={testPrintAvailable(props.config) ? undefined : t('barcode.stockFitError')}
            aria-label={`${t('barcode.testPrint')}: ${actionName()}`}>{t('barcode.testPrint')}</Button>
        </Show>
        <Show when={props.saved && auth.hasPermission('design:delete') && props.saved}>
          {(design) => <Button size="sm" variant="ghost" class="bp-library-delete" disabled={ws.isSaving()} onClick={() => ws.setDesignToDelete(design())}
            aria-label={`${t('common.delete')}: ${actionName()}`}>{t('common.delete')}</Button>}
        </Show>
      </div>
    </li>
  );
}

export function PresetsTab(props: { onGoToDesigner: () => void }) {
  const { t } = useI18n();
  const auth = useAuth();
  const ws = useBarcodeWorkspace();
  const open = (key: string, mode: 'edit' | 'copy') => {
    if (ws.openDraft(key, mode)) props.onGoToDesigner();
  };
  const [testDesign, setTestDesign] = createSignal<TestPrintDesign>();
  const testPrint = (key: string) => setTestDesign(ws.presetDesign(key));
  const create = () => {
    if (ws.openDraft(null, 'new')) props.onGoToDesigner();
  };
  return (
    <section class="bp-library no-print" aria-labelledby="bp-library-title">
      <header class="bp-design-header">
        <div class="bp-design-ident">
          <h2 id="bp-library-title" class="bp-section-heading">{t('barcode.presetLibrary')}</h2>
          <p>{t('barcode.activeJobPreset')}: <strong>{ws.getEffectiveConfig().name}</strong><Show when={ws.temporaryPreset()}> <span>({t('barcode.jobOnly')})</span></Show></p>
        </div>
        <Show when={auth.hasPermission('design:create')}>
          <Button size="sm" disabled={ws.isSaving()} onClick={create}><IconPlus class="size-4" />{t('barcode.newLibraryPreset')}</Button>
        </Show>
      </header>
      <PresetStatus />
      <section class="bp-library-group" aria-labelledby="bp-library-builtin">
        <h3 id="bp-library-builtin">{t('barcode.builtinPresets')}</h3>
        <ul><For each={BUILTINS}>{([key, config]) => <PresetRow preset={key} config={config} onOpen={open} onTestPrint={testPrint} />}</For></ul>
      </section>
      <Show when={auth.hasPermission('design:read')}>
        <section class="bp-library-group" aria-labelledby="bp-library-saved">
          <h3 id="bp-library-saved">{t('barcode.customPresets')}</h3>
          <Loading fallback={<p class="bp-library-empty" role="status">{t('common.loading')}</p>}>
            <Show when={ws.serverDesignsError()} fallback={
              <Show when={ws.serverDesigns().length} fallback={<p class="bp-library-empty">{t(auth.hasPermission('design:create') ? 'barcode.libraryEmptyCreate' : 'barcode.libraryEmpty')}</p>}>
                <ul><For each={ws.serverDesigns()}>{(design) => <PresetRow preset={`${SERVER_PRESET_PREFIX}${design.id}`} config={toPresetConfig(design)} saved={design} onOpen={open} onTestPrint={testPrint} />}</For></ul>
              </Show>
            }>
              <div class="bp-library-empty bp-inline-actions" role="alert">
                <p class="text-destructive">{t('barcode.presetListFailed')}</p>
                <Button size="sm" variant="outline" onClick={() => void ws.retrySavedPresetRefresh()}>{t('common.retry')}</Button>
              </div>
            </Show>
          </Loading>
        </section>
      </Show>
      <TestPrintDialog design={testDesign()} onClose={() => setTestDesign(undefined)} />
    </section>
  );
}
