import { For, Loading, Show, type Component } from 'solid-js';
import { useAuth } from '~/auth';
import {
  IconCopy,
  IconDeviceFloppy,
  IconEdit,
  IconPlus,
  IconTrash,
  IconX,
} from '~/components/icons';
import { Button } from '~/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '~/components/ui/card';
import { useI18n } from '~/i18n';
import {
  PRESETS,
  SERVER_PRESET_PREFIX,
  useBarcodeWorkspace,
} from '~/stores/barcodeWorkspace';

export const PresetsTab: Component = () => {
  const { t } = useI18n();
  const auth = useAuth();
  const ws = useBarcodeWorkspace();

  const canCreateDesign = () => auth.hasPermission('design:create');
  const canUpdateDesign = () => auth.hasPermission('design:update');
  const canDeleteDesign = () => auth.hasPermission('design:delete');

  const selectedPaper = () => {
    const p = ws.customConfig().paper;
    if (p === 'A4' || p === 'A5' || p === 'Letter' || p === 'Roll') {
      return p;
    }
    return 'Custom';
  };

  const isCustomPaper = () =>
    selectedPaper() === 'Custom' || selectedPaper() === 'Roll';

  const handlePaperChange = (newPaper: string) => {
    const current = ws.customConfig();
    if (newPaper === 'A4') {
      ws.setCustomConfig({
        ...current,
        paper: 'A4',
        paperWidthMM: 210,
        paperHeightMM: 297,
      });
    } else if (newPaper === 'A5') {
      ws.setCustomConfig({
        ...current,
        paper: 'A5',
        paperWidthMM: 148,
        paperHeightMM: 210,
      });
    } else if (newPaper === 'Letter') {
      ws.setCustomConfig({
        ...current,
        paper: 'Letter',
        paperWidthMM: 216,
        paperHeightMM: 279,
      });
    } else if (newPaper === 'Roll') {
      ws.setCustomConfig({
        ...current,
        paper: 'Roll',
        paperWidthMM: current.labelWidthMM + current.marginLeftMM * 2,
        paperHeightMM: current.labelHeightMM + current.marginTopMM * 2,
        cols: 1,
        rows: 1,
      });
    } else {
      ws.setCustomConfig({
        ...current,
        paper: 'Custom',
      });
    }
  };

  return (
    <Card class="no-print">
      <CardHeader class="border-b pb-4">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <CardTitle class="text-base font-semibold">
              {t('barcode.presetsTabTitle')}
            </CardTitle>
            <CardDescription>{t('barcode.presetsTabDesc')}</CardDescription>
          </div>
          <div class="text-xs text-muted-foreground font-medium">
            {t('barcode.stickerPaperPreset')}:{' '}
            <span class="text-foreground font-semibold">
              {ws.getEffectiveConfig().name}
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent class="p-4 md:p-6 space-y-6 max-w-xl">
        <div class="space-y-3">
          <label class="block font-semibold text-muted-foreground text-xs uppercase tracking-wider">
            {t('barcode.stickerPaperPreset')}
          </label>
          <p class="text-xs leading-snug text-muted-foreground">
            {t('barcode.presetContentsHelp')}
          </p>
          <Loading
            fallback={
              <div class="w-full h-9 px-2.5 border rounded-md bg-muted/40 text-xs flex items-center text-muted-foreground">
                {t('common.loading')}
              </div>
            }
          >
            <select
              value={ws.presetKey()}
              onChange={(e) => {
                const nextVal = e.currentTarget.value;
                if (!nextVal || nextVal === 'custom') return;
                ws.cancelEditing();
                ws.cancelCreating();
                ws.setPresetDraftActive(false);
                ws.setStatusMessage(null);
                ws.selectPreset(nextVal);
              }}
              class="w-full h-9 text-xs px-2.5 border rounded-md bg-background font-medium"
            >
              <option value="custom" disabled class="hidden">
                {t('barcode.newPresetUnsaved')}
              </option>
              <optgroup label={t('barcode.builtinPresets')}>
                <For
                  each={Object.entries(PRESETS).filter(
                    ([k]) => k !== 'custom',
                  )}
                >
                  {([k, p]) => <option value={k}>{p.name}</option>}
                </For>
              </optgroup>
              <Show when={ws.serverDesigns().length > 0}>
                <optgroup label={t('barcode.customPresets')}>
                  <For each={ws.serverDesigns()}>
                    {(d) => (
                      <option value={`${SERVER_PRESET_PREFIX}${d.id}`}>
                        {d.name}
                      </option>
                    )}
                  </For>
                </optgroup>
              </Show>
            </select>

            <Show when={ws.serverDesignsError()}>
              <div class="flex items-center justify-between gap-2 rounded border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
                <span>{t('barcode.presetRefreshFailed')}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-6 px-2 text-xs"
                  onClick={() => void ws.refetchDesigns()}
                >
                  {t('common.retry')}
                </Button>
              </div>
            </Show>
          </Loading>

          <Show
            when={auth.hasAnyPermission(
              'design:create',
              'design:update',
              'design:delete',
            )}
          >
            <div class="pt-1">
              <div class="grid grid-cols-3 gap-2">
                <Show when={canUpdateDesign()} fallback={<div />}>
                  <Button
                    type="button"
                    variant={ws.isEditing() ? 'secondary' : 'outline'}
                    size="sm"
                    class="w-full h-8 text-xs gap-1 px-1"
                    disabled={
                      !ws.presetKey().startsWith(SERVER_PRESET_PREFIX) ||
                      ws.isCreating()
                    }
                    onClick={() => {
                      if (ws.isEditing()) ws.cancelEditing();
                      else ws.startEditing();
                    }}
                    title={
                      !ws.presetKey().startsWith(SERVER_PRESET_PREFIX)
                        ? t('barcode.builtinCannotEdit')
                        : ws.isEditing()
                          ? t('barcode.closePresetEditor')
                          : t('barcode.editCustomPreset')
                    }
                  >
                    <Show
                      when={ws.isEditing()}
                      fallback={<IconEdit class="size-3.5" />}
                    >
                      <IconX class="size-3.5" />
                    </Show>
                    <span>
                      {ws.isEditing()
                        ? t('common.cancel')
                        : t('barcode.editPreset')}
                    </span>
                  </Button>
                </Show>

                <Show when={canDeleteDesign()} fallback={<div />}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    class="w-full h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 disabled:text-muted-foreground disabled:hover:bg-transparent disabled:opacity-40 gap-1 px-1"
                    disabled={
                      !ws.presetKey().startsWith(SERVER_PRESET_PREFIX) ||
                      ws.isCreating()
                    }
                    onClick={ws.handleDeleteCurrentDesign}
                    title={
                      !ws.presetKey().startsWith(SERVER_PRESET_PREFIX)
                        ? t('barcode.builtinCannotDelete')
                        : t('barcode.deleteCustomPreset')
                    }
                  >
                    <IconTrash class="size-3.5" />
                    <span>{t('common.delete')}</span>
                  </Button>
                </Show>

                <Show when={canCreateDesign()} fallback={<div />}>
                  <Button
                    type="button"
                    variant={ws.isCreating() ? 'secondary' : 'outline'}
                    size="sm"
                    class="w-full h-8 text-xs gap-1 px-1"
                    onClick={() => {
                      if (ws.isCreating()) ws.cancelCreating();
                      else ws.startCreating();
                    }}
                    title={
                      ws.isCreating()
                        ? t('barcode.cancelNewPreset')
                        : t('barcode.createNewPreset')
                    }
                  >
                    <Show
                      when={ws.isCreating()}
                      fallback={<IconPlus class="size-3.5" />}
                    >
                      <IconX class="size-3.5" />
                    </Show>
                    <span>
                      {ws.isCreating()
                        ? t('common.cancel')
                        : t('barcode.newPreset')}
                    </span>
                  </Button>
                </Show>
              </div>
            </div>
          </Show>
        </div>

        <Show when={ws.statusMessage()}>
          <div
            class={`flex flex-wrap items-center justify-between gap-2 rounded px-3 py-2 text-xs ${
              ws.statusMessage()!.type === 'error'
                ? 'border border-destructive/20 bg-destructive/10 text-destructive'
                : 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            }`}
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

        <Show when={ws.isCreating() || ws.isEditing()}>
          <div class="space-y-4 pt-4 border-t border-border">
            <div class="flex items-center justify-between gap-1">
              <span class="font-semibold text-muted-foreground uppercase tracking-wider text-xs">
                {t('barcode.customDimensions')}
              </span>
            </div>

            <Show
              when={
                auth.hasAnyPermission('design:create', 'design:update') ||
                ws.presetKey() === 'custom'
              }
            >
              <div>
                <label class="block text-muted-foreground text-xs mb-1">
                  {t('barcode.designName')}
                </label>
                <input
                  type="text"
                  value={ws.customConfig().name}
                  onInput={(e) =>
                    ws.setCustomConfig({
                      ...ws.customConfig(),
                      name: e.currentTarget.value,
                    })
                  }
                  placeholder={t('barcode.designNamePlaceholder')}
                  class="w-full px-3 py-1.5 border rounded-md bg-background text-xs"
                />
              </div>
            </Show>

            <div>
              <div class="text-muted-foreground text-xs font-medium mb-1.5">
                {t('barcode.labelSize')}
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.width')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={ws.customConfig().labelWidthMM}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        labelWidthMM: parseFloat(e.currentTarget.value) || 1,
                      })
                    }
                    class="w-full px-2.5 py-1.5 border rounded-md bg-background text-xs"
                  />
                </div>
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.height')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={ws.customConfig().labelHeightMM}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        labelHeightMM: parseFloat(e.currentTarget.value) || 1,
                      })
                    }
                    class="w-full px-2.5 py-1.5 border rounded-md bg-background text-xs"
                  />
                </div>
              </div>
            </div>

            <div>
              <div class="text-muted-foreground text-xs font-medium mb-1.5">
                {t('barcode.gridLayout')}
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.columns')}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={ws.customConfig().cols}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        cols: parseInt(e.currentTarget.value, 10) || 1,
                      })
                    }
                    class="w-full px-2.5 py-1.5 border rounded-md bg-background text-xs"
                  />
                </div>
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.rows')}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={ws.customConfig().rows}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        rows: parseInt(e.currentTarget.value, 10) || 1,
                      })
                    }
                    class="w-full px-2.5 py-1.5 border rounded-md bg-background text-xs"
                  />
                </div>
              </div>
            </div>

            <div>
              <div class="text-muted-foreground text-xs font-medium mb-1.5">
                {t('barcode.gaps')}
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.gapX')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={ws.customConfig().gapXMM}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        gapXMM: parseFloat(e.currentTarget.value) || 0,
                      })
                    }
                    class="w-full px-2.5 py-1.5 border rounded-md bg-background text-xs"
                  />
                </div>
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.gapY')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={ws.customConfig().gapYMM}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        gapYMM: parseFloat(e.currentTarget.value) || 0,
                      })
                    }
                    class="w-full px-2.5 py-1.5 border rounded-md bg-background text-xs"
                  />
                </div>
              </div>
            </div>

            <div>
              <div class="text-muted-foreground text-xs font-medium mb-1.5">
                {t('barcode.margins')}
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.marginTop')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={ws.customConfig().marginTopMM}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        marginTopMM: parseFloat(e.currentTarget.value) || 0,
                      })
                    }
                    class="w-full px-2.5 py-1.5 border rounded-md bg-background text-xs"
                  />
                </div>
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.marginLeft')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={ws.customConfig().marginLeftMM}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        marginLeftMM: parseFloat(e.currentTarget.value) || 0,
                      })
                    }
                    class="w-full px-2.5 py-1.5 border rounded-md bg-background text-xs"
                  />
                </div>
              </div>
            </div>

            <div>
              <div class="text-muted-foreground text-xs font-medium mb-1.5">
                {t('barcode.paperSheet')}
              </div>
              <div class="grid grid-cols-3 gap-2">
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.paper')}
                  </label>
                  <select
                    value={selectedPaper()}
                    onChange={(e) => handlePaperChange(e.currentTarget.value)}
                    class="w-full px-2 py-1.5 border rounded-md bg-background text-xs"
                  >
                    <option value="A4">A4</option>
                    <option value="A5">A5</option>
                    <option value="Letter">Letter</option>
                    <option value="Custom">Custom</option>
                    <option value="Roll">{t('barcode.paperRoll')}</option>
                  </select>
                </div>
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.width')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    disabled={!isCustomPaper()}
                    value={ws.customConfig().paperWidthMM}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        paperWidthMM: parseFloat(e.currentTarget.value) || 0,
                      })
                    }
                    class="w-full px-2 py-1.5 border rounded-md bg-background text-xs disabled:opacity-50 disabled:bg-muted/50 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label class="block text-muted-foreground text-[10px] mb-0.5">
                    {t('barcode.height')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    disabled={!isCustomPaper()}
                    value={ws.customConfig().paperHeightMM}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        paperHeightMM: parseFloat(e.currentTarget.value) || 0,
                      })
                    }
                    class="w-full px-2 py-1.5 border rounded-md bg-background text-xs disabled:opacity-50 disabled:bg-muted/50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>
            </div>

            <label class="flex items-center gap-2 cursor-pointer text-xs text-muted-foreground pt-1">
              <input
                type="checkbox"
                checked={ws.customConfig().isAuditSheet}
                onChange={(e) =>
                  ws.setCustomConfig({
                    ...ws.customConfig(),
                    isAuditSheet: e.currentTarget.checked,
                  })
                }
                class="rounded border-border text-primary"
              />
              <span>{t('barcode.auditSheetMode')}</span>
            </label>

            <Show
              when={auth.hasAnyPermission('design:create', 'design:update')}
            >
              <div class="pt-3 border-t border-border flex items-center justify-end gap-2">
                <Show
                  when={ws.isCreating()}
                  fallback={
                    <>
                      <Show when={canCreateDesign()}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          class="h-8 px-2.5 text-xs gap-1"
                          disabled={ws.isSaving()}
                          onClick={() => void ws.handleSaveAsCopy()}
                          title={t('barcode.saveAsCopyTitle')}
                        >
                          <IconCopy class="size-3.5" />
                          <span>{t('barcode.createCopy')}</span>
                        </Button>
                      </Show>
                      <Show when={canUpdateDesign()}>
                        <Button
                          type="button"
                          size="sm"
                          class="h-8 px-3 text-xs gap-1"
                          disabled={ws.isSaving()}
                          onClick={() => void ws.handleUpdateDesign()}
                          title={t('barcode.saveChangesTitle')}
                        >
                          <IconDeviceFloppy class="size-3.5" />
                          <span>
                            {ws.isSaving()
                              ? t('common.saving')
                              : t('common.save')}
                          </span>
                        </Button>
                      </Show>
                    </>
                  }
                >
                  <Show when={canCreateDesign()}>
                    <Button
                      type="button"
                      size="sm"
                      class="h-8 px-3 text-xs gap-1"
                      disabled={ws.isSaving()}
                      onClick={() => void ws.handleSaveNewDesign()}
                      title={t('barcode.saveReusablePresetTitle')}
                    >
                      <IconDeviceFloppy class="size-3.5" />
                      <span>
                        {ws.isSaving()
                          ? t('common.saving')
                          : t('barcode.savePreset')}
                      </span>
                    </Button>
                  </Show>
                </Show>
              </div>
            </Show>
          </div>
        </Show>
      </CardContent>
    </Card>
  );
};
