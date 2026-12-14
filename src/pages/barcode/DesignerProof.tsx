import { createSignal, For, onSettled, Show } from 'solid-js';
import { ELEMENT_LABEL } from '~/components/barcode/LabelLayoutDesigner';
import { RenderedBarcodeLabel } from '~/components/barcode/PrintPreview';
import { useI18n } from '~/i18n';
import { labelElementFits } from '~/lib/barcode-print-layout';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';
import type { BarcodeItem, LabelElement } from '~/types';

const PX_PER_MM = 96 / 25.4;
const SAMPLE: BarcodeItem = {
  id: 0, selected: true, itemNo: 'WH-01028', itemName: 'Sample item',
  barcode: '5901234123457', quantity: 1, unit: 'Pcs',
};

export function DesignerProof(props: { selectedId: string; onSelect: (id: string) => void }) {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();
  const [view, setView] = createSignal<'label' | 'stock'>('label');
  const [available, setAvailable] = createSignal(240);
  const grid = ws.draftGrid;
  const stock = () => grid().isAudit || view() === 'stock';
  const stockLabel = () => ws.draft().config.paper === 'Roll' ? t('barcode.rollProof') : t('barcode.sheetProof');
  const w = () => stock() ? grid().sheetW : grid().lblW;
  const h = () => stock() ? grid().sheetH : grid().lblH;
  const dimensionsValid = () => Number.isFinite(w()) && Number.isFinite(h()) && w() > 0 && h() > 0;
  const scale = () => Math.min(available() / w(), (stock() ? 370 : 280) / h(), stock() ? 12 : 18);
  const mm = (value: number) => `${value * scale()}px`;
  let stage: HTMLDivElement | undefined;
  onSettled(() => {
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => setAvailable(Math.max(1, entry.contentRect.width)));
    observer.observe(stage);
    return () => observer.disconnect();
  });
  const elementById = (id: string) => ws.draft().layout.find((el) => el.id === id);
  const renderable = (el: LabelElement | undefined) => !!el && [el.x, el.y, el.w, el.h].every(Number.isFinite) && el.w > 0 && el.h > 0;
  const bounds = (el: LabelElement) => ({ left: mm(el.x), top: mm(el.y), width: mm(el.w), height: mm(el.h) });
  const sample = () => ({ ...SAMPLE, itemName: t('barcode.proofItemName') });
  let pointer: { id: number; el: LabelElement; resize: boolean; x: number; y: number; scale: number } | undefined;
  const start = (event: PointerEvent & { currentTarget: HTMLButtonElement }, el: LabelElement, resize = false) => {
    if (event.button !== 0 || ws.isSaving()) return;
    props.onSelect(el.id);
    if (event.pointerType === 'touch') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer = { id: event.pointerId, el, resize, x: event.clientX, y: event.clientY, scale: scale() };
  };
  const move = (event: PointerEvent) => {
    if (pointer?.id !== event.pointerId) return;
    const { el, resize, x, y, scale: pxPerMm } = pointer;
    const dx = (event.clientX - x) / pxPerMm;
    const dy = (event.clientY - y) / pxPerMm;
    if (!dx && !dy) return;
    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value * 100) / 100));
    ws.patchDraftElement(el.id, resize ? {
      w: clamp(el.w + dx, 0.1, grid().lblW - el.x),
      h: clamp(el.h + dy, 0.1, grid().lblH - el.y),
    } : {
      x: clamp(el.x + dx, 0, grid().lblW - el.w),
      y: clamp(el.y + dy, 0, grid().lblH - el.h),
    });
  };
  const stop = (event: PointerEvent) => {
    if (pointer?.id === event.pointerId) pointer = undefined;
  };
  const stockGridDrawable = () => [grid().mLeft, grid().mTop, grid().gapX, grid().gapY].every((value) => Number.isFinite(value) && value >= 0) &&
    [grid().lblW, grid().lblH, grid().cols, grid().rowsPerSheet].every((value) => Number.isFinite(value) && value > 0);
  return (
    <section class="bp-proof" aria-labelledby="bp-proof-title">
      <div class="bp-proof-toolbar">
        <div><h3 id="bp-proof-title" class="bp-section-heading">{t('barcode.designProof')}</h3>
          <p class="bp-proof-hint">{stock() ? t('barcode.stockProofHint') : t('barcode.proofSampleOnly')}</p></div>
        <div class="bp-proof-switch" role="group" aria-label={t('barcode.designProof')}>
          <button type="button" class="bp-toggle-btn" disabled={grid().isAudit} aria-pressed={!stock() ? 'true' : 'false'} onClick={() => setView('label')}>{t('barcode.labelProof')}</button>
          <button type="button" class="bp-toggle-btn" aria-pressed={stock() ? 'true' : 'false'} onClick={() => setView('stock')}>{stockLabel()}</button>
        </div>
      </div>
      <div class="bp-proof-surface">
        <div ref={stage} class="bp-proof-stage">
          <Show when={dimensionsValid()} fallback={<p class="text-sm text-muted-foreground">{t('barcode.invalidGeometry')}</p>}>
            <figure class="bp-proof-figure" style={{ width: mm(w()) }}>
              <div class="bp-proof-ruler bp-mono"><span>{w()} mm</span></div>
              <div class="bp-proof-paper" style={{ width: mm(w()), height: mm(h()) }}>
                <Show when={!stock()} fallback={
                  <Show when={!grid().isAudit} fallback={<div class="bp-audit-proof"><strong>{t('barcode.auditSheetTitle')}</strong><span>{t('barcode.slotsAudit')}</span></div>}>
                    <svg class="bp-stock-map" viewBox={`0 0 ${w()} ${h()}`} aria-hidden="true">
                      <Show when={stockGridDrawable()}>
                        <defs><pattern id="bp-stock-cells" patternUnits="userSpaceOnUse" x={grid().mLeft} y={grid().mTop} width={grid().lblW + grid().gapX} height={grid().lblH + grid().gapY}>
                          <rect x="0.25" y="0.25" width={Math.max(0, grid().lblW - 0.5)} height={Math.max(0, grid().lblH - 0.5)} />
                        </pattern></defs>
                        <rect fill="url(#bp-stock-cells)" x={grid().mLeft} y={grid().mTop}
                          width={Math.min(w(), grid().cols * (grid().lblW + grid().gapX) - grid().gapX)}
                          height={Math.min(h(), grid().rowsPerSheet * (grid().lblH + grid().gapY) - grid().gapY)} />
                      </Show>
                    </svg>
                  </Show>
                }>
                  <div class="bp-proof-art" style={{ transform: `scale(${scale() / PX_PER_MM})` }} aria-hidden="true">
                    <RenderedBarcodeLabel item={sample()} layout={ws.draft().layout} width={grid().lblW} height={grid().lblH}
                      symbology={ws.draft().settings.symbology} barcodeHeight={ws.draft().settings.barcode_height} fontSize={ws.draft().settings.font_size} />
                  </div>
                  <div class="bp-proof-guides" onPointerMove={move} onLostPointerCapture={stop} onPointerUp={stop} onPointerCancel={stop}>
                    <For each={ws.draft().layout.map((el) => el.id)}>
                      {(id) => {
                        const el = () => elementById(id)!;
                        return <Show when={renderable(el()) && (el().visible || props.selectedId === id)}>
                          <button type="button" class={['bp-proof-element', { 'bp-proof-overflow': !labelElementFits(el(), grid().lblW, grid().lblH) }]}
                            style={bounds(el())} aria-label={t(ELEMENT_LABEL[el().type])} aria-pressed={props.selectedId === id ? 'true' : 'false'}
                            disabled={ws.isSaving()} onClick={() => props.onSelect(id)} onPointerDown={(event) => start(event, el())} />
                          <Show when={props.selectedId === id}>
                            <button type="button" class="bp-proof-handle" aria-label={t('barcode.resizeElement')} tabindex={-1}
                              disabled={ws.isSaving()} style={{ left: mm(el().x + el().w), top: mm(el().y + el().h) }} onPointerDown={(event) => start(event, el(), true)} />
                          </Show>
                        </Show>;
                      }}
                    </For>
                  </div>
                </Show>
              </div>
              <figcaption class="bp-proof-measure bp-mono">{w()} &times; {h()} mm</figcaption>
            </figure>
          </Show>
        </div>
      </div>
      <div class="bp-proof-footer bp-mono">
        <Show when={stock() && !grid().isAudit} fallback={<span>{grid().isAudit ? t('barcode.slotsAudit') : t('barcode.proofSelectHint')}</span>}>
          <span>{t('barcode.perSheet', { cols: grid().cols, rows: grid().rowsPerSheet })}</span>
          <span>{t('barcode.margins')}: {grid().mLeft} / {grid().mTop}</span>
          <span>{t('barcode.gaps')}: {grid().gapX} / {grid().gapY}</span>
        </Show>
      </div>
    </section>
  );
}
