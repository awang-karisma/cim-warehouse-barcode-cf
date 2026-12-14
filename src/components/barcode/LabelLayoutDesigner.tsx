import { affects, createMemo, createSignal, For, Loading, refresh, resolve, Show } from 'solid-js';
import { createLabelLayoutPreset, deleteLabelLayoutPreset, getLabelLayoutPresets, updateLabelLayoutPreset } from '~/api';
import { useAuth } from '~/auth';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { unwrapWarehouseResult } from '~/lib/warehouse-result';
import { createDefaultLayout, deserializeLayout, serializeLayout, useBarcodeWorkspace } from '~/stores/barcodeWorkspace';
import type { LabelElement, LabelElementType, LabelLayoutPreset } from '~/types';

export const ELEMENT_LABEL = {
  company: 'barcode.elemCompanyHeader',
  itemName: 'barcode.elemItemName',
  barcode: 'barcode.elemBarcodeGraphic',
  barcodeText: 'barcode.elemBarcodeText',
  itemCode: 'barcode.elemItemCode',
  unit: 'barcode.elemUnit',
  separator: 'barcode.elemSeparator',
  customText: 'barcode.elemCustomText',
} as const satisfies Record<LabelElementType, string>;

export function DraftNumberField(props: { label: string; value: number; min?: number; step?: number; onValue: (value: number) => void }) {
  return (
    <label class="bp-editor-field">
      <span>{props.label}</span>
      <input class="bp-native-control bp-mono" type="number" inputmode={props.step === 1 ? 'numeric' : 'decimal'}
        min={props.min} step={props.step ?? 'any'} value={Number.isFinite(props.value) ? props.value : ''}
        onInput={(event) => props.onValue(event.currentTarget.valueAsNumber)} />
    </label>
  );
}

function LayoutTemplates(props: { onSelect: (id: string) => void }) {
  const { t } = useI18n();
  const auth = useAuth();
  const ws = useBarcodeWorkspace();
  const [id, setId] = createSignal('');
  const [name, setName] = createSignal('');
  const [error, setError] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const [status, setStatus] = createSignal('');
  const templates = createMemo(async () => {
    if (!auth.hasPermission('preset:read')) return { presets: [] as LabelLayoutPreset[], error: '' };
    const response = await getLabelLayoutPresets();
    return response.ok ? { presets: response.data.presets, error: '' } : { presets: [] as LabelLayoutPreset[], error: response.message };
  });
  const selected = () => templates().presets.find((preset) => String(preset.id) === id());
  const reload = async () => {
    affects(templates);
    refresh(templates);
    await resolve(() => templates());
  };
  const importLayout = () => {
    const preset = selected();
    if (!preset) return;
    const config = ws.draft().config;
    const layout = deserializeLayout(preset.label_layout, config.labelWidthMM, config.labelHeightMM);
    ws.setDraftLayout(layout);
    props.onSelect(layout.find((el) => el.visible)?.id ?? '');
    setStatus(t('barcode.layoutImported'));
  };
  const save = async (update: boolean) => {
    const templateName = name().trim();
    if (!templateName) {
      setError(t('barcode.presetNameRequired'));
      return;
    }
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const input = { name: templateName, label_layout: serializeLayout(ws.draft().layout) };
      if (update) unwrapWarehouseResult(await updateLabelLayoutPreset(Number(id()), input));
      else setId(String(unwrapWarehouseResult(await createLabelLayoutPreset(input)).id));
      setStatus(t('barcode.changesSaved'));
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('barcode.savePresetFailed'));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    const preset = selected();
    if (!preset || !window.confirm(t('barcode.deleteLayoutPresetConfirm', { name: preset.name }))) return;
    setBusy(true);
    setStatus('');
    setError('');
    try {
      unwrapWarehouseResult(await deleteLabelLayoutPreset(preset.id));
      setId('');
      setName('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('barcode.deletePresetFailed'));
    } finally {
      setBusy(false);
    }
  };
  return (
      <div class="bp-inspector-fields">
        <Loading fallback={<p class="text-sm text-muted-foreground" role="status">{t('common.loading')}</p>}>
          <Show when={auth.hasPermission('preset:read')}>
            <Show when={templates().error} fallback={
              <>
                <label class="bp-editor-field">
                  <span>{t('barcode.layoutTemplates')}</span>
                  <select class="bp-native-control" disabled={busy()} onChange={(event) => {
                    const next = event.currentTarget.value;
                    setId(next);
                    setName(templates().presets.find((preset) => String(preset.id) === next)?.name ?? '');
                    setError('');
                    setStatus('');
                  }}>
                    <option value="" selected={!id()}>{t('barcode.chooseLayoutPreset')}</option>
                    <For each={templates().presets}>{(preset) => <option value={String(preset.id)} selected={String(preset.id) === id()}>{preset.name}</option>}</For>
                  </select>
                </label>
                <div class="bp-inline-actions">
                  <Button size="sm" variant="outline" disabled={!selected() || busy()} onClick={importLayout}>{t('barcode.importLayout')}</Button>
                  <Show when={auth.hasPermission('preset:delete')}>
                    <Button size="sm" variant="ghost" disabled={!selected() || busy()} onClick={() => void remove()}>{t('common.delete')}</Button>
                  </Show>
                </div>
              </>
            }>
              <p class="text-sm text-destructive" role="alert">{templates().error} <Button size="sm" variant="outline" onClick={() => void reload()}>{t('common.retry')}</Button></p>
            </Show>
          </Show>
          <Show when={auth.hasAnyPermission('preset:create', 'preset:update')}>
            <label class="bp-editor-field">
              <span>{t('barcode.layoutPresetName')}</span>
              <input class="bp-native-control" value={name()} disabled={busy()} onInput={(event) => setName(event.currentTarget.value)} />
            </label>
            <div class="bp-inline-actions">
              <Show when={auth.hasPermission('preset:create')}>
                <Button size="sm" variant="outline" disabled={busy() || !ws.draftFits()} onClick={() => void save(false)}>{t('barcode.saveLayoutTemplate')}</Button>
              </Show>
              <Show when={auth.hasPermission('preset:update')}>
                <Button size="sm" variant="outline" disabled={!selected() || busy() || !ws.draftFits()} onClick={() => void save(true)}>{t('barcode.updateLayoutPreset')}</Button>
              </Show>
            </div>
          </Show>
        </Loading>
        <Show when={error()}><p class="text-sm text-destructive" role="alert">{error()}</p></Show>
        <Show when={status()}><p class="text-sm text-muted-foreground" role="status">{status()}</p></Show>
      </div>
  );
}

export function LabelLayoutDesigner(props: { selectedId: string; onSelect: (id: string) => void }) {
  const { t } = useI18n();
  const auth = useAuth();
  const ws = useBarcodeWorkspace();
  const layout = () => ws.draft().layout;
  const selected = () => layout().find((el) => el.id === props.selectedId);
  const [templatesOpened, setTemplatesOpened] = createSignal(false);
  const patch = (change: Partial<LabelElement>) => {
    const el = selected();
    if (el) ws.patchDraftElement(el.id, change);
  };
  const reset = () => {
    const config = ws.draft().config;
    const next = createDefaultLayout(config.labelWidthMM, config.labelHeightMM);
    ws.setDraftLayout(next);
    props.onSelect(next.find((el) => el.type === 'itemName')?.id ?? '');
  };
  return (
    <div class="bp-inspector-fields">
      <div class="bp-inline-actions">
        <select class="bp-native-control bp-add-element" aria-label={t('barcode.addElement')} onChange={(event) => {
          const type = event.currentTarget.value;
          if (type === 'separator' || type === 'customText') props.onSelect(ws.addDraftElement(type));
          event.currentTarget.value = '';
        }}>
          <option value="" disabled selected>{t('barcode.addElement')}</option>
          <option value="separator">{t('barcode.addSeparator')}</option>
          <option value="customText">{t('barcode.addCustomText')}</option>
        </select>
        <Button size="sm" variant="ghost" onClick={reset}>{t('barcode.layoutReset')}</Button>
      </div>
      <ul class="bp-element-list" aria-label={t('barcode.labelElements')}>
        <For each={layout().map((el) => el.id)}>
          {(id) => {
            const element = () => layout().find((el) => el.id === id)!;
            return <li><button type="button" aria-pressed={id === props.selectedId ? 'true' : 'false'} onClick={() => props.onSelect(id)}>
              <span>{t(ELEMENT_LABEL[element().type])}</span>
              <Show when={!element().visible}><span class="text-muted-foreground">{t('barcode.elementHidden')}</span></Show>
            </button></li>;
          }}
        </For>
      </ul>
      <Show when={selected()} fallback={<p class="text-sm text-muted-foreground">{t('barcode.selectElement')}</p>}>
        {(element) => <section class="bp-inspector-fields bp-element-properties" aria-label={t(ELEMENT_LABEL[element().type])}>
          <div class="bp-property-title"><strong>{t(ELEMENT_LABEL[element().type])}</strong>
            <label class="bp-editor-check"><input type="checkbox" checked={element().visible} onChange={(event) => patch({ visible: event.currentTarget.checked })} />{t('barcode.visible')}</label>
          </div>
          <div class="bp-pair-grid">
            <DraftNumberField label={t('barcode.posX')} value={element().x} min={0} onValue={(x) => patch({ x })} />
            <DraftNumberField label={t('barcode.posY')} value={element().y} min={0} onValue={(y) => patch({ y })} />
            <DraftNumberField label={t('barcode.sizeW')} value={element().w} min={0.1} onValue={(w) => patch({ w })} />
            <DraftNumberField label={t('barcode.sizeH')} value={element().h} min={0.1} onValue={(h) => patch({ h })} />
          </div>
          <Show when={element().type !== 'separator'}>
            <label class="bp-editor-field"><span>{t('barcode.alignment')}</span>
              <select class="bp-native-control" value={element().align} onChange={(event) => patch({ align: event.currentTarget.value as LabelElement['align'] })}>
                <option value="left">{t('barcode.alignLeft')}</option><option value="center">{t('barcode.alignCenter')}</option><option value="right">{t('barcode.alignRight')}</option>
              </select>
            </label>
          </Show>
          <Show when={element().type !== 'separator' && element().type !== 'barcode'}>
            <DraftNumberField label={t('barcode.fontScale')} min={0.1} value={element().fontScale} onValue={(fontScale) => patch({ fontScale })} />
          </Show>
          <Show when={element().type === 'company' || element().type === 'customText'}>
            <label class="bp-editor-field"><span>{t('barcode.customText')}</span>
              <input class="bp-native-control" value={element().customText ?? ''} onInput={(event) => patch({ customText: event.currentTarget.value })} />
            </label>
          </Show>
          <Show when={element().type === 'customText' || element().type === 'separator'}>
            <Button size="sm" variant="outline" class="justify-self-start" onClick={() => {
              ws.removeDraftElement(element().id);
              props.onSelect('');
            }}>{t('barcode.removeElement')}</Button>
          </Show>
        </section>}
      </Show>
      <Show when={auth.hasAnyPermission('preset:read', 'preset:create', 'preset:update', 'preset:delete')}>
        <details class="bp-editor-details" onToggle={(event) => {
          if (event.currentTarget.open) setTemplatesOpened(true);
        }}>
          <summary>{t('barcode.layoutTemplates')}</summary>
          <Show when={templatesOpened()}><LayoutTemplates onSelect={props.onSelect} /></Show>
        </details>
      </Show>
    </div>
  );
}
