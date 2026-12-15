import { createEffect, type Component } from 'solid-js';
import { useBeforeLeave, useSearchParams } from '@solidjs/router';
import { LabelPrintRouteGuard } from '~/components/barcode/LabelPrintRouteGuard';
import {
  IconLayout2,
  IconPrinter,
  IconScan,
  IconTemplate,
} from '~/components/icons';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '~/components/ui/alert-dialog';
import { Button } from '~/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { useI18n } from '~/i18n';
import { useBarcodeWorkspace } from '~/stores/barcodeWorkspace';
import { DesignerTab } from './barcode/DesignerTab';
import { PresetsTab } from './barcode/PresetsTab';
import { PreviewTab } from './barcode/PreviewTab';
import { QueueTab } from './barcode/QueueTab';
import './barcode/workspace.css';
import './barcode/designer.css';
const VALID_TABS = ['queue', 'designer', 'presets', 'preview'] as const;
type TabKey = (typeof VALID_TABS)[number];

export const Barcode: Component = () => (
  <LabelPrintRouteGuard>
    <BarcodeWorkspace />
  </LabelPrintRouteGuard>
);

const BarcodeWorkspace: Component = () => {
  const { t } = useI18n();
  const ws = useBarcodeWorkspace();
  const [search, setSearch] = useSearchParams<{ tab?: string }>();

  useBeforeLeave((event) => {
    const destination = typeof event.to === 'number'
      ? window.location.pathname
      : new URL(event.to, window.location.href).pathname;
    if (event.defaultPrevented || destination === event.from.pathname) return;
    if (ws.isSaving() || (ws.draftDirty() && !window.confirm(t('barcode.discardDraftConfirm')))) {
      event.preventDefault();
    } else {
      ws.clearDraft();
    }
  });

  createEffect(() => ws.draftDirty(), (dirty) => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  });

  const activeTab = (): TabKey => {
    const tab = search.tab;
    if (tab && (VALID_TABS as readonly string[]).includes(tab)) {
      return tab as TabKey;
    }
    return 'queue';
  };

  const handleTabChange = (value: string) => {
    const nextTab = (VALID_TABS as readonly string[]).includes(value)
      ? value
      : 'queue';
    setSearch({ tab: nextTab });
  };

  return (
    <div class="barcode-print-root barcode-workspace">
      <header class="no-print bp-page-header">
        <h1 class="bp-page-title">{t('nav.barcodePrinter')}</h1>
      </header>

      <Tabs value={activeTab()} onChange={handleTabChange} class="bp-tabs">
        <TabsList class="no-print bp-tabs-list">
          <TabsTrigger value="queue" class="bp-tabs-trigger">
            <IconScan class="size-4 shrink-0" />
            <span>{t('barcode.queueTab')}</span>
          </TabsTrigger>
          <TabsTrigger value="designer" class="bp-tabs-trigger">
            <IconLayout2 class="size-4 shrink-0" />
            <span>{t('barcode.designerTab')}</span>
          </TabsTrigger>
          <TabsTrigger value="presets" class="bp-tabs-trigger">
            <IconTemplate class="size-4 shrink-0" />
            <span>{t('barcode.presetsTab')}</span>
          </TabsTrigger>
          <TabsTrigger value="preview" class="bp-tabs-trigger">
            <IconPrinter class="size-4 shrink-0" />
            <span>{t('barcode.previewTab')}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="queue" class="mt-0 bp-tabs-content">
          <QueueTab onGoToPreview={() => handleTabChange('preview')} />
        </TabsContent>

        <TabsContent value="designer" class="mt-0 bp-tabs-content">
          <DesignerTab />
        </TabsContent>

        <TabsContent value="presets" class="mt-0 bp-tabs-content">
          <PresetsTab onGoToDesigner={() => handleTabChange('designer')} />
        </TabsContent>

        <TabsContent value="preview" class="mt-0 bp-tabs-content">
          <PreviewTab />
        </TabsContent>
      </Tabs>
      <AlertDialog
        open={!!ws.designToDelete()}
        onOpenChange={(open) => {
          if (!open) ws.setDesignToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{t('barcode.deleteDialogTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('barcode.deleteDialogDesc', {
              name: ws.designToDelete()?.name ?? '',
            })}
          </AlertDialogDescription>
          <div class="flex flex-col sm:flex-row sm:justify-end gap-2 mt-4">
            <Button
              variant="outline"
              size="sm"
              disabled={ws.isDeletingDesign()}
              onClick={() => ws.setDesignToDelete(null)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={ws.isDeletingDesign()}
              onClick={() => void ws.handleConfirmDelete()}
            >
              {ws.isDeletingDesign() ? t('common.deleting') : t('common.delete')}
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
