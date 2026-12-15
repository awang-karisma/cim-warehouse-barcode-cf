import { createMemo, Match, Repeat, Show, Switch, type Component } from 'solid-js';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { resolvePrintGrid } from '~/lib/barcode-print-layout';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';

export interface QueuePrintPlanProps {
  selectedCount: number;
  labelCount: number;
  onGoToPreview: () => void;
}

type PlanState =
  | {
      kind: 'audit';
      presetName: string;
      dimText: string;
    }
  | {
      kind: 'unavailable';
      presetName: string;
      dimText: string;
    }
  | {
      kind: 'grid';
      presetName: string;
      dimText: string;
      cols: number;
      rowsPerSheet: number;
      labelsPerSheet: number;
      skipped: number;
      filled: number;
      empty: number;
      showDiagram: boolean;
    };

export const QueuePrintPlan: Component<QueuePrintPlanProps> = (props) => {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();

  const plan = createMemo<PlanState>(() => {
    const cfg = ws.getEffectiveConfig();
    const grid = resolvePrintGrid(cfg);
    const dimText = grid.isAudit
      ? `${grid.sheetW} × ${grid.sheetH} mm`
      : `${grid.lblW} × ${grid.lblH} mm`;

    if (grid.isAudit) {
      return {
        kind: 'audit',
        presetName: cfg.name,
        dimText,
      };
    }

    const skip = ws.skipCount();
    const labelCount = props.labelCount;

    const validDimensions =
      Number.isFinite(grid.sheetW) &&
      grid.sheetW > 0 &&
      Number.isFinite(grid.sheetH) &&
      grid.sheetH > 0 &&
      Number.isFinite(grid.lblW) &&
      grid.lblW > 0 &&
      Number.isFinite(grid.lblH) &&
      grid.lblH > 0;

    const validCounts =
      Number.isSafeInteger(grid.cols) &&
      grid.cols > 0 &&
      Number.isSafeInteger(grid.rowsPerSheet) &&
      grid.rowsPerSheet > 0 &&
      Number.isSafeInteger(grid.labelsPerSheet) &&
      grid.labelsPerSheet > 0 &&
      Number.isSafeInteger(skip) &&
      skip >= 0 &&
      Number.isSafeInteger(labelCount) &&
      labelCount >= 0;

    if (!validDimensions || !validCounts) {
      return {
        kind: 'unavailable',
        presetName: cfg.name,
        dimText,
      };
    }

    const skipped = Math.min(skip, grid.labelsPerSheet);
    const filled = Math.min(labelCount, grid.labelsPerSheet - skipped);
    const empty = grid.labelsPerSheet - skipped - filled;
    const showDiagram =
      grid.labelsPerSheet <= 120 && grid.cols <= 20 && grid.rowsPerSheet <= 20;

    return {
      kind: 'grid',
      presetName: cfg.name,
      dimText,
      cols: grid.cols,
      rowsPerSheet: grid.rowsPerSheet,
      labelsPerSheet: grid.labelsPerSheet,
      skipped,
      filled,
      empty,
      showDiagram,
    };
  });

  const gridPlan = () => {
    const current = plan();
    return current.kind === 'grid' ? current : undefined;
  };

  const hasDiagram = () => Boolean(gridPlan()?.showDiagram);

  return (
    <section class="bp-plan-pane" aria-labelledby="bp-print-plan-heading">
      <h2 id="bp-print-plan-heading" class="bp-section-heading">
        {t('barcode.printPlan')}
      </h2>

      <div
        class={{
          'bp-plan-body': true,
          'bp-plan-body--with-map': hasDiagram(),
        }}
      >
        <div class="bp-plan-facts">
          <div class="bp-plan-preset">{plan().presetName}</div>
          <div class="bp-plan-metrics">
            <span class="bp-mono bp-plan-dim">{plan().dimText}</span>
            <span class="bp-tabular">
              {t('barcode.selectedRows', { count: props.selectedCount })}
            </span>
            <span class="bp-tabular">
              {t('barcode.totalLabels', { count: props.labelCount })}
            </span>
          </div>
        </div>
        <Show when={gridPlan()}>
          {(gp) => (
            <Show when={gp().showDiagram}>
              <div
                class="bp-slot-map"
                dir="ltr"
                aria-hidden="true"
                style={{
                  'grid-template-columns': `repeat(${gp().cols}, minmax(0, 1fr))`,
                  'grid-template-rows': `repeat(${gp().rowsPerSheet}, minmax(0, 1fr))`,
                }}
              >
                <Repeat count={gp().labelsPerSheet}>
                  {(index) => (
                    <div
                      class="bp-slot-cell"
                      data-slot={
                        index < gp().skipped
                          ? 'skipped'
                          : index < gp().skipped + gp().filled
                            ? 'filled'
                            : 'empty'
                      }
                    />
                  )}
                </Repeat>
              </div>
            </Show>
          )}
        </Show>
      </div>

      <div class="bp-plan-footer">
        <Switch>
          <Match when={gridPlan()}>
            {(gp) => (
              <>
                <p class="bp-slot-caption">{t('barcode.firstPageSlotMap')}</p>
                <div class="bp-slot-legend">
                  <span class="bp-legend-item bp-mono">
                    <Show when={gp().showDiagram}>
                      <span
                        class="bp-legend-swatch"
                        data-slot="skipped"
                        aria-hidden="true"
                      />
                    </Show>
                    <span>
                      {t('barcode.slotsSkipped', { count: gp().skipped })}
                    </span>
                  </span>
                  <span class="bp-legend-item bp-mono">
                    <Show when={gp().showDiagram}>
                      <span
                        class="bp-legend-swatch"
                        data-slot="filled"
                        aria-hidden="true"
                      />
                    </Show>
                    <span>
                      {t('barcode.slotsFilled', { count: gp().filled })}
                    </span>
                  </span>
                  <span class="bp-legend-item bp-mono">
                    <Show when={gp().showDiagram}>
                      <span
                        class="bp-legend-swatch"
                        data-slot="empty"
                        aria-hidden="true"
                      />
                    </Show>
                    <span>
                      {t('barcode.slotsEmpty', { count: gp().empty })}
                    </span>
                  </span>
                </div>
              </>
            )}
          </Match>
          <Match when={plan().kind === 'audit'}>
            <p class="bp-plan-notice">{t('barcode.slotsAudit')}</p>
          </Match>
          <Match when={plan().kind === 'unavailable'}>
            <p class="bp-plan-notice">{t('barcode.slotsUnavailable')}</p>
          </Match>
        </Switch>

        <div class="bp-plan-actions">
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={props.onGoToPreview}
            disabled={props.labelCount === 0 || !ws.queueReady() || ws.queueBusy()}
            class="bp-plan-cta"
          >
            {t('barcode.openPrintPreview')}
          </Button>
        </div>
      </div>
    </section>
  );
};
