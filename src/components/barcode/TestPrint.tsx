import { createSignal, flush, For, onCleanup, Show, type Component } from 'solid-js';
import { Portal } from '@solidjs/web';
import { IconPrinter } from '~/components/icons';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { useAuth } from '~/auth';
import { useI18n } from '~/i18n';
import {
  buildTestPrintRequest,
  cornerTicks,
  parseTestPrintCount,
  planTestPrint,
  SAMPLE_LABEL_ITEM,
  TEST_PRINT_KINDS,
  TEST_PRINT_MAX_COUNT,
  testPrintAvailable,
  type TestPrintDesign,
  type TestPrintKind,
  type TestPrintPlan,
} from '~/lib/barcode-test-print';
import type { BarcodeItem } from '~/types';
import { createHelperPrintJob, HelperPrintStatus } from './HelperPrint';
import { PrintSheet, RenderedBarcodeLabel } from './PrintPreview';

/** Test Print is for preset editors: anyone who can create or update a Print Preset. */
export function useCanTestPrint() {
  const auth = useAuth();
  return () => auth.hasPermission('design:create') || auth.hasPermission('design:update');
}

const PREVIEW_PAGE_STYLE_ID = 'dynamic-print-css';
const TEST_PAGE_STYLE_ID = 'test-print-page-css';
const ACTIVE_CLASS = 'test-print-active';

interface BrowserTestPrint {
  kind: TestPrintKind;
  plan: TestPrintPlan;
  design: TestPrintDesign;
  sample: BarcodeItem;
}

/**
 * Prints a Test Print through the browser. The sheets render in a body-level
 * root that is the only thing shown while it prints, with its own @page size;
 * the Preview tab's page style is switched off meanwhile, so the two never clash.
 */
function createBrowserTestPrint() {
  const [job, setJob] = createSignal<BrowserTestPrint>();
  let previewStyle: HTMLStyleElement | null = null;
  let previewMedia: string | null = null;
  let frame: number | undefined;

  const finish = () => {
    if (typeof document === 'undefined') return;
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    window.removeEventListener('afterprint', finish);
    document.body.classList.remove(ACTIVE_CLASS);
    document.getElementById(TEST_PAGE_STYLE_ID)?.remove();
    if (previewStyle) {
      if (previewMedia === null) previewStyle.removeAttribute('media');
      else previewStyle.setAttribute('media', previewMedia);
      previewStyle = null;
    }
    setJob(undefined);
  };

  const print = (next: BrowserTestPrint) => {
    finish();
    setJob(next);
    flush();
    previewStyle = document.getElementById(PREVIEW_PAGE_STYLE_ID) as HTMLStyleElement | null;
    if (previewStyle) {
      previewMedia = previewStyle.getAttribute('media');
      previewStyle.setAttribute('media', 'not all');
    }
    const page = document.createElement('style');
    page.id = TEST_PAGE_STYLE_ID;
    page.textContent = `@page { size: ${next.plan.grid.sheetW}mm ${next.plan.grid.sheetH}mm; margin: 0; }`;
    document.head.appendChild(page);
    document.body.classList.add(ACTIVE_CLASS);
    window.addEventListener('afterprint', finish);
    // Let barcodes render before the print snapshot.
    frame = requestAnimationFrame(() => {
      frame = undefined;
      window.print();
    });
  };

  onCleanup(finish);
  return { job, print };
}

const AlignmentSlot: Component<{ width: number; height: number }> = (props) => (
  <div class="barcode-label bg-white" data-test-print-slot="" style={{ width: `${props.width}mm`, height: `${props.height}mm` }}>
    <For each={cornerTicks(props.width, props.height)}>
      {(mark) => {
        // Bars are drawn as borders, which print even when the browser drops backgrounds.
        const across = mark.w >= mark.h;
        const stroke = `${Math.min(mark.w, mark.h)}mm solid #000`;
        return (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: `${mark.x}mm`,
              top: `${mark.y}mm`,
              width: across ? `${mark.w}mm` : '0',
              height: across ? '0' : `${mark.h}mm`,
              'border-top': across ? stroke : undefined,
              'border-left': across ? undefined : stroke,
            }}
          />
        );
      }}
    </For>
  </div>
);

const TestPrintSheets: Component<{ job: BrowserTestPrint }> = (props) => (
  <Portal>
    <div class="test-print-root" data-test-print-kind={props.job.kind}>
      <For each={props.job.plan.sheets}>
        {(sheet) => (
          <PrintSheet grid={props.job.plan.grid}>
            <For each={sheet}>
              {() => (
                <Show
                  when={props.job.kind === 'layout'}
                  fallback={<AlignmentSlot width={props.job.plan.grid.lblW} height={props.job.plan.grid.lblH} />}
                >
                  <RenderedBarcodeLabel
                    item={props.job.sample}
                    layout={props.job.design.layout}
                    width={props.job.plan.grid.lblW}
                    height={props.job.plan.grid.lblH}
                    fontSize={props.job.design.settings.font_size}
                    barcodeHeight={props.job.design.settings.barcode_height}
                    symbology={props.job.design.settings.symbology}
                  />
                </Show>
              )}
            </For>
          </PrintSheet>
        )}
      </For>
    </div>
  </Portal>
);

/** The dialog's body. It mounts with the dialog, so kind and count start fresh each time. */
const TestPrintForm: Component<{ design: TestPrintDesign; onClose: () => void }> = (props) => {
  const { t } = useI18n();
  const helper = createHelperPrintJob();
  const browser = createBrowserTestPrint();
  const [kind, setKind] = createSignal<TestPrintKind>('layout');
  const [countInput, setCountInput] = createSignal('1');
  const count = () => parseTestPrintCount(countInput());
  const roll = () => props.design.config.paper === 'Roll';
  const available = () => testPrintAvailable(props.design.config);
  const ready = () => available() && count() !== undefined;
  const sample = (): BarcodeItem => ({ ...SAMPLE_LABEL_ITEM, itemName: t('barcode.proofItemName') });

  const printInBrowser = () => {
    const n = count();
    if (!available() || n === undefined) return;
    browser.print({ kind: kind(), plan: planTestPrint(props.design.config, n), design: props.design, sample: sample() });
  };
  const printWithHelper = () => {
    const n = count();
    if (!available() || n === undefined) return;
    void helper.print(buildTestPrintRequest(kind(), props.design, n, sample()));
  };

  return (
    <>
      <DialogHeader class="pr-8 text-left">
        <DialogTitle>{t('barcode.testPrintTitle', { name: props.design.config.name || t('barcode.customLabel') })}</DialogTitle>
        <DialogDescription>{t('barcode.testPrintIntro')}</DialogDescription>
      </DialogHeader>
      <fieldset class="space-y-2" disabled={helper.busy()}>
        <legend class="text-sm font-medium">{t('barcode.testPrintKind')}</legend>
        <For each={TEST_PRINT_KINDS}>
          {(value) => (
            <label class="flex items-start gap-2 rounded-md border border-border p-2 text-sm">
              <input type="radio" name="test-print-kind" value={value} class="mt-1" checked={kind() === value} onChange={() => setKind(value)} />
              <span>
                <span class="block font-medium">{t(value === 'layout' ? 'barcode.testPrintLayout' : 'barcode.testPrintAlignment')}</span>
                <span class="block text-xs text-muted-foreground">{t(value === 'layout' ? 'barcode.testPrintLayoutDesc' : 'barcode.testPrintAlignmentDesc')}</span>
              </span>
            </label>
          )}
        </For>
        <label class="block text-sm">
          <span class="font-medium">{roll() ? t('barcode.testPrintRows') : t('barcode.testPrintSheets')}</span>
          <input
            id="test-print-count"
            class="mt-1 block h-9 w-24 rounded-md border border-input bg-background px-2 tabular-nums"
            type="number"
            inputmode="numeric"
            min="1"
            max={TEST_PRINT_MAX_COUNT}
            step="1"
            value={countInput()}
            aria-invalid={count() === undefined ? 'true' : undefined}
            aria-describedby="test-print-count-hint"
            onInput={(event) => setCountInput(event.currentTarget.value)}
          />
          <span id="test-print-count-hint" class={['mt-1 block text-xs', count() === undefined ? 'text-destructive' : 'text-muted-foreground']}>
            {count() === undefined ? t('barcode.testPrintCountInvalid') : t('barcode.testPrintCountHint', { max: TEST_PRINT_MAX_COUNT })}
          </span>
        </label>
      </fieldset>
      <Show when={!available()}>
        <p class="text-sm text-destructive" role="alert">{t('barcode.stockFitError')}</p>
      </Show>
      <p class="text-xs text-muted-foreground">{t('barcode.testPrintPlainPaperTip')}</p>
      <p class="text-xs text-muted-foreground">{t('barcode.testPrintQueueUntouched')}</p>
      <Show when={roll()}>
        <HelperPrintStatus job={helper} browserPrintLabel={t('barcode.testPrintBrowser')} onBrowserPrint={printInBrowser} />
      </Show>
      <DialogFooter class="flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
        <Button type="button" variant="outline" size="sm" onClick={() => props.onClose()}>{t('common.close')}</Button>
        <Button type="button" variant={roll() ? 'outline' : 'default'} size="sm" disabled={!ready() || helper.busy()} onClick={printInBrowser}>
          <IconPrinter class="mr-1.5 size-4" />{t('barcode.testPrintBrowser')}
        </Button>
        <Show when={roll() && helper.canPrint()}>
          <Button type="button" size="sm" disabled={!ready() || helper.busy()} onClick={printWithHelper}>
            <IconPrinter class="mr-1.5 size-4" />{t('barcode.helperPrint')}
          </Button>
        </Show>
      </DialogFooter>
      <Show when={browser.job()}>{(job) => <TestPrintSheets job={job()} />}</Show>
    </>
  );
};

/** Test Print dialog for one Print Preset or the Designer draft; open while `design` is set. */
export const TestPrintDialog: Component<{ design: TestPrintDesign | undefined; onClose: () => void }> = (props) => (
  <Dialog open={!!props.design} onOpenChange={(open) => { if (!open) props.onClose(); }}>
    <DialogContent id="test-print-dialog" class="max-w-lg">
      <Show when={props.design}>{(design) => <TestPrintForm design={design()} onClose={props.onClose} />}</Show>
    </DialogContent>
  </Dialog>
);
