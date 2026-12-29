import { createSignal, For, Show, type Component } from 'solid-js';
import { DraftNumberField, ELEMENT_LABEL, LabelLayoutDesigner } from '~/components/barcode/LabelLayoutDesigner';
import { useAuth } from '~/auth';
import { Button } from '~/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { BARCODE_HEIGHT, BARCODE_SYMBOLOGY, FONT_SIZE, MEDIA_TRACKING, QTY_MODE } from '~/domain';
import { useI18n } from '~/i18n';
import { TestPrintDialog, useCanTestPrint } from '~/components/barcode/TestPrint';
import type { TestPrintDesign } from '~/lib/barcode-test-print';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';
import type { BarcodeHeight, FontSize, MediaTracking, Symbology, QtyMode } from '~/types';
import { DesignerProof } from './DesignerProof';
import { PresetStatus } from './PresetStatus';

const PAPER_SIZES = { A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4] } as const;

function MediaFields() {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();
  const cfg = () => ws.draft().config;
  const paper = () => Object.hasOwn(PAPER_SIZES, cfg().paper) || cfg().paper === 'Roll' ? cfg().paper : 'Custom';
  const patch = ws.patchDraftConfig;
  return (
    <fieldset class="bp-inspector-fields" disabled={!ws.canEditDraftMedia()}>
      <Show when={!ws.canEditDraftMedia()}><p class="text-sm text-muted-foreground">{t('barcode.mediaReadOnly')}</p></Show>
      <label class="bp-editor-field"><span>{t('barcode.paper')}</span>
        <select class="bp-native-control" value={paper()} onChange={(event) => {
          const value = event.currentTarget.value;
          const size = PAPER_SIZES[value as keyof typeof PAPER_SIZES];
          patch(size ? { paper: value, paperWidthMM: size[0], paperHeightMM: size[1] } : { paper: value });
        }}>
          <option value="A4">A4</option><option value="A5">A5</option><option value="Letter">Letter</option>
          <option value="Roll">{t('barcode.paperRoll')}</option><option value="Custom">{t('barcode.customDimensions')}</option>
        </select>
      </label>
      <Show when={paper() === 'Custom' || paper() === 'Roll'}>
        <div class="bp-pair-grid">
          <DraftNumberField label={t('barcode.stockWidth')} value={cfg().paperWidthMM} min={0.1} onValue={(paperWidthMM) => patch({ paperWidthMM })} />
          <DraftNumberField label={t('barcode.stockHeight')} value={cfg().paperHeightMM} min={0.1} onValue={(paperHeightMM) => patch({ paperHeightMM })} />
        </div>
      </Show>
      <label class="bp-editor-field"><span>{t('barcode.mediaTracking')}</span>
        <select class="bp-native-control" value={ws.draft().settings.media_tracking} onChange={(event) => ws.patchDraftSettings({ media_tracking: event.currentTarget.value as MediaTracking })}>
          <option value={MEDIA_TRACKING.CONTINUOUS}>{t('barcode.mediaTrackingContinuous')}</option>
          <option value={MEDIA_TRACKING.WEB}>{t('barcode.mediaTrackingWeb')}</option>
          <option value={MEDIA_TRACKING.MARK}>{t('barcode.mediaTrackingMark')}</option>
        </select>
      </label>
      <fieldset class="bp-field-cluster">
        <legend>{t('barcode.labelSize')}</legend>
        <div class="bp-pair-grid">
          <DraftNumberField label={t('barcode.width')} value={cfg().labelWidthMM} min={0.1} onValue={(labelWidthMM) => patch({ labelWidthMM })} />
          <DraftNumberField label={t('barcode.height')} value={cfg().labelHeightMM} min={0.1} onValue={(labelHeightMM) => patch({ labelHeightMM })} />
        </div>
      </fieldset>
      <fieldset class="bp-field-cluster">
        <legend>{t('barcode.gridLayout')}</legend>
        <div class="bp-pair-grid">
          <DraftNumberField label={t('barcode.columns')} value={cfg().cols} min={1} step={1} onValue={(cols) => patch({ cols })} />
          <div class="bp-editor-field"><span>{t('barcode.rows')}</span><output class="bp-grid-output bp-mono">{Number.isFinite(ws.draftGrid().rowsPerSheet) ? ws.draftGrid().rowsPerSheet : '-'}</output></div>
        </div>
        <p class="text-xs text-muted-foreground">{t('barcode.derivedRows')}</p>
      </fieldset>
      <fieldset class="bp-field-cluster">
        <legend>{t('barcode.gaps')}</legend>
        <div class="bp-pair-grid">
          <DraftNumberField label={t('barcode.gapX')} value={cfg().gapXMM} min={0} onValue={(gapXMM) => patch({ gapXMM })} />
          <DraftNumberField label={t('barcode.gapY')} value={cfg().gapYMM} min={0} onValue={(gapYMM) => patch({ gapYMM })} />
        </div>
      </fieldset>
      <fieldset class="bp-field-cluster">
        <legend>{t('barcode.margins')}</legend>
        <div class="bp-pair-grid">
          <DraftNumberField label={t('barcode.marginLeft')} value={cfg().marginLeftMM} min={0} onValue={(marginLeftMM) => patch({ marginLeftMM })} />
          <DraftNumberField label={t('barcode.marginTop')} value={cfg().marginTopMM} min={0} onValue={(marginTopMM) => patch({ marginTopMM })} />
        </div>
      </fieldset>
    </fieldset>
  );
}

function BarcodeFields() {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();
  const settings = () => ws.draft().settings;
  return (
    <div class="bp-inspector-fields">
      <label class="bp-editor-field"><span>{t('barcode.symbology')}</span>
        <select class="bp-native-control" value={settings().symbology} onChange={(event) => ws.patchDraftSettings({ symbology: event.currentTarget.value as Symbology })}>
          <option value={BARCODE_SYMBOLOGY.CODE128}>{t('barcode.code128')}</option>
          <option value={BARCODE_SYMBOLOGY.CODE39}>{t('barcode.code39')}</option>
          <option value={BARCODE_SYMBOLOGY.EAN13}>{t('barcode.ean13')}</option>
          <option value={BARCODE_SYMBOLOGY.QRCODE}>{t('barcode.qrCode')}</option>
          <option value={BARCODE_SYMBOLOGY.DATAMATRIX}>{t('barcode.dataMatrix')}</option>
        </select>
      </label>
      <div class="bp-pair-grid">
        <label class="bp-editor-field"><span>{t('barcode.height')}</span>
          <select class="bp-native-control" value={settings().barcode_height} onChange={(event) => ws.patchDraftSettings({ barcode_height: event.currentTarget.value as BarcodeHeight })}>
            <option value={BARCODE_HEIGHT.COMPACT}>{t('barcode.heightCompact')}</option>
            <option value={BARCODE_HEIGHT.MEDIUM}>{t('barcode.heightMedium')}</option>
            <option value={BARCODE_HEIGHT.LARGE}>{t('barcode.heightLarge')}</option>
          </select>
        </label>
        <label class="bp-editor-field"><span>{t('barcode.font')}</span>
          <select class="bp-native-control" value={settings().font_size} onChange={(event) => ws.patchDraftSettings({ font_size: event.currentTarget.value as FontSize })}>
            <option value={FONT_SIZE.SMALL}>{t('barcode.fontSmall')}</option>
            <option value={FONT_SIZE.MEDIUM}>{t('barcode.fontMedium')}</option>
            <option value={FONT_SIZE.LARGE}>{t('barcode.fontLarge')}</option>
          </select>
        </label>
      </div>
    </div>
  );
}

function ExtraSettings() {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();
  const settings = () => ws.draft().settings;
  return (
    <>
      <details class="bp-editor-details">
        <summary>{t('barcode.printSetup')}</summary>
        <div class="bp-inspector-fields">
          <label class="bp-editor-field"><span>{t('barcode.printQuantity')}</span>
            <select class="bp-native-control" value={settings().qty_mode} onChange={(event) => ws.patchDraftSettings({ qty_mode: event.currentTarget.value as QtyMode })}>
              <option value={QTY_MODE.MULTIPLY}>{t('barcode.byQtyBtn')}</option><option value={QTY_MODE.SINGLE}>{t('barcode.singleBtn')}</option>
            </select>
          </label>
          <label class="bp-editor-field"><span>{t('barcode.skipUsedSlots')}</span>
            <input class="bp-native-control bp-mono" type="number" inputmode="numeric" min="0" max="50" step="1" value={settings().skip_count}
              onInput={(event) => ws.patchDraftSettings({ skip_count: Math.max(0, Math.min(50, Math.trunc(event.currentTarget.valueAsNumber) || 0)) })} />
          </label>
        </div>
      </details>
      <details class="bp-editor-details">
        <summary>{t('barcode.viewSetup')}</summary>
        <div class="bp-inspector-fields">
          <label class="bp-editor-check"><input type="checkbox" checked={settings().show_screen_border} onChange={(event) => ws.patchDraftSettings({ show_screen_border: event.currentTarget.checked })} />{t('barcode.screenDashedGrid')}</label>
          <label class="bp-editor-field"><span>{t('barcode.zoomScale')} <output class="bp-mono">{Math.round(settings().zoom * 100)}%</output></span>
            <input class="w-full" type="range" min="0.5" max="1.5" step="0.05" value={settings().zoom} onInput={(event) => ws.patchDraftSettings({ zoom: event.currentTarget.valueAsNumber })} />
          </label>
        </div>
      </details>
    </>
  );
}

export const DesignerTab: Component = () => {
  const { t } = useI18n();
  const auth = useAuth();
  const ws = useBarcodeWorkspace();
  const [selected, setSelected] = createSignal('itemName-1');
  const [inspector, setInspector] = createSignal('elements');
  const canTestPrint = useCanTestPrint();
  const [testDesign, setTestDesign] = createSignal<TestPrintDesign>();
  const selectedId = () => ws.draft().layout.some((el) => el.id === selected()) ? selected() : '';
  const selectElement = (id: string) => {
    setSelected(id);
    setInspector('elements');
  };
  return (
    <section class="bp-design-workspace no-print" aria-labelledby="bp-designer-title">
      <header class="bp-design-header">
        <div class="bp-design-ident">
          <h2 id="bp-designer-title" class="bp-section-heading">{t('barcode.designerTabTitle')}</h2>
          <p>{t('barcode.activeJobPreset')}: <strong>{ws.getEffectiveConfig().name}</strong><Show when={ws.temporaryPreset()}> <span>({t('barcode.jobOnly')})</span></Show></p>
        </div>
        <div class="bp-inline-actions bp-design-commands">
          <Show when={canTestPrint()}>
            <Button id="bp-designer-test-print" size="sm" variant="outline" disabled={ws.isSaving() || !ws.gridFits() || !ws.draftValid()}
              aria-describedby={ws.gridFits() ? undefined : 'bp-fit-error'} onClick={() => setTestDesign(ws.draft())}>{t('barcode.testPrint')}</Button>
          </Show>
          <Show when={ws.draftDirty()}><Button size="sm" variant="ghost" disabled={ws.isSaving()} onClick={ws.discardDraft}>{t('barcode.discardDraft')}</Button></Show>
          <Button size="sm" variant={ws.canSaveDraft() ? 'outline' : 'default'} disabled={ws.isSaving() || !ws.canUseDraft()} onClick={ws.useDraft}>{t('barcode.useForJob')}</Button>
          <Show when={ws.canSaveDraft()}>
            <Button size="sm" disabled={ws.isSaving() || !ws.draftFits() || !ws.draftValid()} onClick={() => void ws.saveDraft()}>{ws.isSaving() ? t('common.saving') : ws.draftKey() ? t('barcode.savePreset') : t('barcode.saveAsPreset')}</Button>
          </Show>
          <Show when={ws.draftKey() && auth.hasPermission('design:create')}>
            <Button size="sm" variant="ghost" disabled={ws.isSaving() || !ws.draftFits() || !ws.draftValid()} onClick={() => void ws.saveDraft(true)}>{t('barcode.savePresetCopy')}</Button>
          </Show>
        </div>
      </header>
      <div class="bp-draft-bar">
        <label class="bp-draft-name"><span>{t('barcode.draftName')}</span>
          <input class="bp-native-control" value={ws.draft().config.name} disabled={ws.isSaving() || !ws.canEditDraftMedia()} placeholder={t('barcode.designNamePlaceholder')}
            onInput={(event) => ws.patchDraftConfig({ name: event.currentTarget.value })} />
        </label>
        <p class="bp-draft-state" role="status">{ws.draftDirty() ? t('barcode.unsavedDraft') : t('barcode.readyToEdit')}</p>
      </div>
      <PresetStatus />
      <Show when={!ws.draftFits()}>
        <div id="bp-fit-error" class="bp-fit-error" role="alert">
          <strong>{t('barcode.designDoesNotFit')}</strong>
          <Show when={!ws.gridFits()}><p>{t('barcode.stockFitError')}</p></Show>
          <Show when={ws.overflowingElements().length}>
            <p>{t('barcode.elementFitError')}</p>
            <div class="bp-inline-actions"><For each={ws.overflowingElements().map((el) => el.id)}>{(id) => {
              const el = () => ws.draft().layout.find((entry) => entry.id === id)!;
              return <Button size="sm" variant="outline" onClick={() => selectElement(id)}>{t(ELEMENT_LABEL[el().type])}</Button>;
            }}</For></div>
          </Show>
        </div>
      </Show>
      <div class="bp-design-layout">
        <DesignerProof selectedId={selectedId()} onSelect={selectElement} />
        <section class="bp-inspector" aria-label={t('barcode.inspector')}>
          <Tabs value={inspector()} onChange={setInspector}>
            <TabsList class="bp-inspector-tabs">
              <TabsTrigger value="media">{t('barcode.stockMedia')}</TabsTrigger>
              <TabsTrigger value="barcode">{t('barcode.elemBarcode')}</TabsTrigger>
              <TabsTrigger value="elements">{t('barcode.elements')}</TabsTrigger>
            </TabsList>
            <fieldset class="bp-inspector-body" disabled={ws.isSaving()}>
              <TabsContent value="media"><MediaFields /></TabsContent>
              <TabsContent value="barcode"><BarcodeFields /></TabsContent>
              <TabsContent value="elements">
                <LabelLayoutDesigner selectedId={selectedId()} onSelect={selectElement} />
              </TabsContent>
              <ExtraSettings />
            </fieldset>
          </Tabs>
        </section>
      </div>
      <TestPrintDialog design={testDesign()} onClose={() => setTestDesign(undefined)} />
    </section>
  );
};
