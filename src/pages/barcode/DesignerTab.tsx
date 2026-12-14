import type { Component } from 'solid-js';
import { LabelLayoutDesigner } from '~/components/barcode/LabelLayoutDesigner';
import { IconArrowRight } from '~/components/icons';
import { Button } from '~/components/ui/button';
import {
  BARCODE_HEIGHT,
  BARCODE_SYMBOLOGY,
  FONT_SIZE,
  QTY_MODE,
} from '~/domain';
import { useI18n } from '~/i18n';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';
import type { BarcodeHeight, FontSize, Symbology } from '~/types';

export interface DesignerTabProps {
  onGoToPresets: () => void;
}

export const DesignerTab: Component<DesignerTabProps> = (props) => {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();
  const cfg = () => ws.getEffectiveConfig();

  return (
    <div class="bp-designer-stack no-print">
      <div class="bp-ruled-band bp-media-row">
        <div class="space-y-1">
          <div class="text-sm font-semibold text-foreground">
            {t('barcode.stickerPaperPreset')}: {cfg().name}
          </div>
          <div class="bp-mono text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{cfg().paper}</span>
            <span aria-hidden="true">·</span>
            <span class="whitespace-nowrap">
              {cfg().paperWidthMM} × {cfg().paperHeightMM} mm
            </span>
            <span aria-hidden="true">·</span>
            <span class="whitespace-nowrap">
              {cfg().labelWidthMM} × {cfg().labelHeightMM} mm
            </span>
            <span aria-hidden="true">·</span>
            <span class="whitespace-nowrap">
              {cfg().cols} × {cfg().rows}
            </span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={props.onGoToPresets}
          class="h-9 gap-1.5 self-start sm:self-auto shrink-0"
        >
          <span>{t('barcode.customizeInPresets')}</span>
          <IconArrowRight class="size-3.5" />
        </Button>
      </div>

      <div class="bp-designer-grid">
        <div class="bp-designer-col">
          <section class="bp-panel" aria-labelledby="bp-symbology-heading">
            <h2 id="bp-symbology-heading" class="bp-section-heading">
              {t('barcode.symbologySizing')}
            </h2>

            <div class="space-y-3">
              <div>
                <label for="bp-symbology-select" class="sr-only">
                  {t('barcode.symbologySizing')}
                </label>
                <select
                  id="bp-symbology-select"
                  value={ws.symbology()}
                  onChange={(e) =>
                    ws.setSymbology(e.currentTarget.value as Symbology)
                  }
                  class="bp-native-control"
                >
                  <option value={BARCODE_SYMBOLOGY.CODE128}>
                    {t('barcode.code128')}
                  </option>
                  <option value={BARCODE_SYMBOLOGY.CODE39}>
                    {t('barcode.code39')}
                  </option>
                  <option value={BARCODE_SYMBOLOGY.EAN13}>
                    {t('barcode.ean13')}
                  </option>
                  <option value={BARCODE_SYMBOLOGY.QRCODE}>
                    {t('barcode.qrCode')}
                  </option>
                  <option value={BARCODE_SYMBOLOGY.DATAMATRIX}>
                    {t('barcode.dataMatrix')}
                  </option>
                </select>
              </div>

              <div class="bp-pair-grid">
                <div>
                  <label for="bp-barcode-height" class="bp-field-label">
                    {t('barcode.height')}
                  </label>
                  <select
                    id="bp-barcode-height"
                    value={ws.barcodeHeight()}
                    onChange={(e) =>
                      ws.setBarcodeHeight(e.currentTarget.value as BarcodeHeight)
                    }
                    class="bp-native-control"
                  >
                    <option value={BARCODE_HEIGHT.COMPACT}>
                      {t('barcode.heightCompact')}
                    </option>
                    <option value={BARCODE_HEIGHT.MEDIUM}>
                      {t('barcode.heightMedium')}
                    </option>
                    <option value={BARCODE_HEIGHT.LARGE}>
                      {t('barcode.heightLarge')}
                    </option>
                  </select>
                </div>

                <div>
                  <label for="bp-font-size" class="bp-field-label">
                    {t('barcode.font')}
                  </label>
                  <select
                    id="bp-font-size"
                    value={ws.fontSize()}
                    onChange={(e) =>
                      ws.setFontSize(e.currentTarget.value as FontSize)
                    }
                    class="bp-native-control"
                  >
                    <option value={FONT_SIZE.SMALL}>
                      {t('barcode.fontSmall')}
                    </option>
                    <option value={FONT_SIZE.MEDIUM}>
                      {t('barcode.fontMedium')}
                    </option>
                    <option value={FONT_SIZE.LARGE}>
                      {t('barcode.fontLarge')}
                    </option>
                  </select>
                </div>
              </div>
            </div>
          </section>

          <section class="bp-panel" aria-labelledby="bp-qty-offset-heading">
            <h2 id="bp-qty-offset-heading" class="bp-section-heading">
              {t('barcode.qtyModeOffset')}
            </h2>

            <div class="space-y-3">
              <div class="bp-pair-grid">
                <button
                  type="button"
                  aria-pressed={
                    ws.qtyMode() === QTY_MODE.MULTIPLY ? 'true' : 'false'
                  }
                  onClick={() => ws.setQtyMode(QTY_MODE.MULTIPLY)}
                  class="bp-toggle-btn truncate"
                  title={t('barcode.byQtyTooltip')}
                >
                  {t('barcode.byQtyBtn')}
                </button>
                <button
                  type="button"
                  aria-pressed={
                    ws.qtyMode() === QTY_MODE.SINGLE ? 'true' : 'false'
                  }
                  onClick={() => ws.setQtyMode(QTY_MODE.SINGLE)}
                  class="bp-toggle-btn truncate"
                  title={t('barcode.singleTooltip')}
                >
                  {t('barcode.singleBtn')}
                </button>
              </div>
              <div>
                <label for="bp-skip-slots" class="bp-field-label">
                  {t('barcode.skipUsedSlots')}
                </label>
                <input
                  id="bp-skip-slots"
                  type="number"
                  min={0}
                  max={50}
                  value={ws.skipCount()}
                  onInput={(e) =>
                    ws.setSkipCount(parseInt(e.currentTarget.value, 10) || 0)
                  }
                  class="bp-native-control bp-mono bp-tabular"
                />
              </div>
            </div>
          </section>
        </div>

        <div class="bp-designer-col">
          <section class="bp-panel" aria-labelledby="bp-layout-heading">
            <h2 id="bp-layout-heading" class="bp-section-heading">
              {t('barcode.layoutDesigner')}
            </h2>
            <div>
              <LabelLayoutDesigner />
            </div>
          </section>

          <section class="bp-panel" aria-labelledby="bp-canvas-heading">
            <h2 id="bp-canvas-heading" class="bp-section-heading">
              {t('barcode.canvasSettings')}
            </h2>

            <div class="space-y-3">
              <label
                for="bp-screen-border"
                class="flex items-center gap-2 cursor-pointer text-sm text-foreground"
              >
                <input
                  id="bp-screen-border"
                  type="checkbox"
                  checked={ws.showScreenBorder()}
                  onChange={(e) =>
                    ws.setShowScreenBorder(e.currentTarget.checked)
                  }
                  class="rounded border-border text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span>{t('barcode.screenDashedGrid')}</span>
              </label>

              <div class="space-y-1.5 pt-1">
                <div class="flex items-center justify-between text-xs text-muted-foreground">
                  <label for="bp-zoom-scale">{t('barcode.zoomScale')}</label>
                  <span class="bp-mono bp-tabular font-medium text-foreground">
                    {Math.round(ws.zoom() * 100)}%
                  </span>
                </div>
                <input
                  id="bp-zoom-scale"
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.05}
                  value={ws.zoom()}
                  onInput={(e) => ws.setZoom(parseFloat(e.currentTarget.value))}
                  class="w-full h-1.5 bg-muted rounded-lg appearance-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
