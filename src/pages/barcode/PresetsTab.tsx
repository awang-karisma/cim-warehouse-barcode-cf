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

  const effective = () => ws.getEffectiveConfig();
  const isEditingOrCreating = () => ws.isCreating() || ws.isEditing();

  return (
    <div class="bp-presets-stack no-print">
      <section class="bp-presets-shell" aria-labelledby="bp-presets-heading">
        <header class="bp-presets-header">
          <div class="space-y-1">
            <h2 id="bp-presets-heading" class="bp-section-heading">
              {t('barcode.presetsTabTitle')}
            </h2>
            <p class="text-sm text-muted-foreground m-0">
              {t('barcode.presetsTabDesc')}
            </p>
          </div>
          <div class="text-xs text-muted-foreground">
            {t('barcode.stickerPaperPreset')}:{' '}
            <span class="font-semibold text-foreground">
              {effective().name}
            </span>
          </div>
        </header>

        <div
          class={{
            'bp-presets-body': true,
            'bp-presets-body--editing': isEditingOrCreating(),
          }}
        >
          <div class="bp-presets-selector-col">
            <div class="space-y-2">
              <label for="bp-preset-select" class="bp-field-label">
                {t('barcode.stickerPaperPreset')}
              </label>
              <p class="text-xs leading-snug text-muted-foreground m-0">
                {t('barcode.presetContentsHelp')}
              </p>

              <Loading
                fallback={
                  <div class="w-full h-9 px-2.5 border border-border rounded bg-muted/40 text-xs flex items-center text-muted-foreground">
                    {t('common.loading')}
                  </div>
                }
              >
                <select
                  id="bp-preset-select"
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
                  class="bp-native-control font-medium"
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
                      class="h-7 px-2 text-xs"
                      onClick={() => void ws.refetchDesigns()}
                    >
                      {t('common.retry')}
                    </Button>
                  </div>
                </Show>
              </Loading>
            </div>

            <div class="bp-mono text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-3">
              <span>{effective().paper}</span>
              <span aria-hidden="true">·</span>
              <span class="whitespace-nowrap">
                {effective().paperWidthMM} × {effective().paperHeightMM} mm
              </span>
              <span aria-hidden="true">·</span>
              <span class="whitespace-nowrap">
                {effective().labelWidthMM} × {effective().labelHeightMM} mm
              </span>
              <span aria-hidden="true">·</span>
              <span class="whitespace-nowrap">
                {effective().cols} × {effective().rows}
              </span>
            </div>

            <Show
              when={auth.hasAnyPermission(
                'design:create',
                'design:update',
                'design:delete',
              )}
            >
              <div class="bp-presets-actions">
                <Show when={canUpdateDesign()}>
                  <Button
                    type="button"
                    variant={ws.isEditing() ? 'secondary' : 'outline'}
                    size="sm"
                    class="h-9 text-xs gap-1.5"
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

                <Show when={canDeleteDesign()}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-9 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 disabled:text-muted-foreground disabled:hover:bg-transparent disabled:opacity-40 gap-1.5"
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

                <Show when={canCreateDesign()}>
                  <Button
                    type="button"
                    variant={ws.isCreating() ? 'secondary' : 'outline'}
                    size="sm"
                    class="h-9 text-xs gap-1.5"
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
            </Show>

            <Show when={ws.statusMessage()}>
              <div
                class={[
                  'flex flex-wrap items-center justify-between gap-2 rounded px-3 py-2 text-xs',
                  ws.statusMessage()!.type === 'error'
                    ? 'border border-destructive/20 bg-destructive/10 text-destructive'
                    : 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
                ]}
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
          </div>

          <Show when={isEditingOrCreating()}>
            <div class="bp-presets-editor-col">
              <div class="bp-section-heading">
                {t('barcode.customDimensions')}
              </div>

              <Show
                when={
                  auth.hasAnyPermission('design:create', 'design:update') ||
                  ws.presetKey() === 'custom'
                }
              >
                <div>
                  <label for="bp-design-name" class="bp-field-label">
                    {t('barcode.designName')}
                  </label>
                  <input
                    id="bp-design-name"
                    type="text"
                    value={ws.customConfig().name}
                    onInput={(e) =>
                      ws.setCustomConfig({
                        ...ws.customConfig(),
                        name: e.currentTarget.value,
                      })
                    }
                    placeholder={t('barcode.designNamePlaceholder')}
                    class="bp-native-control"
                  />
                </div>
              </Show>

              <fieldset class="bp-fieldset">
                <legend class="bp-legend">{t('barcode.labelSize')}</legend>
                <div class="bp-pair-grid">
                  <div>
                    <label for="bp-label-width" class="bp-field-label">
                      {t('barcode.width')}
                    </label>
                    <input
                      id="bp-label-width"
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
                      class="bp-native-control bp-mono bp-tabular"
                    />
                  </div>
                  <div>
                    <label for="bp-label-height" class="bp-field-label">
                      {t('barcode.height')}
                    </label>
                    <input
                      id="bp-label-height"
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
                      class="bp-native-control bp-mono bp-tabular"
                    />
                  </div>
                </div>
              </fieldset>

              <fieldset class="bp-fieldset">
                <legend class="bp-legend">{t('barcode.gridLayout')}</legend>
                <div class="bp-pair-grid">
                  <div>
                    <label for="bp-grid-cols" class="bp-field-label">
                      {t('barcode.columns')}
                    </label>
                    <input
                      id="bp-grid-cols"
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
                      class="bp-native-control bp-mono bp-tabular"
                    />
                  </div>
                  <div>
                    <label for="bp-grid-rows" class="bp-field-label">
                      {t('barcode.rows')}
                    </label>
                    <input
                      id="bp-grid-rows"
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
                      class="bp-native-control bp-mono bp-tabular"
                    />
                  </div>
                </div>
              </fieldset>

              <fieldset class="bp-fieldset">
                <legend class="bp-legend">{t('barcode.gaps')}</legend>
                <div class="bp-pair-grid">
                  <div>
                    <label for="bp-gap-x" class="bp-field-label">
                      {t('barcode.gapX')}
                    </label>
                    <input
                      id="bp-gap-x"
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
                      class="bp-native-control bp-mono bp-tabular"
                    />
                  </div>
                  <div>
                    <label for="bp-gap-y" class="bp-field-label">
                      {t('barcode.gapY')}
                    </label>
                    <input
                      id="bp-gap-y"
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
                      class="bp-native-control bp-mono bp-tabular"
                    />
                  </div>
                </div>
              </fieldset>

              <fieldset class="bp-fieldset">
                <legend class="bp-legend">{t('barcode.margins')}</legend>
                <div class="bp-pair-grid">
                  <div>
                    <label for="bp-margin-top" class="bp-field-label">
                      {t('barcode.marginTop')}
                    </label>
                    <input
                      id="bp-margin-top"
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
                      class="bp-native-control bp-mono bp-tabular"
                    />
                  </div>
                  <div>
                    <label for="bp-margin-left" class="bp-field-label">
                      {t('barcode.marginLeft')}
                    </label>
                    <input
                      id="bp-margin-left"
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
                      class="bp-native-control bp-mono bp-tabular"
                    />
                  </div>
                </div>
              </fieldset>

              <fieldset class="bp-fieldset">
                <legend class="bp-legend">{t('barcode.paperSheet')}</legend>
                <div class="space-y-2">
                  <div>
                    <label for="bp-paper-type" class="bp-field-label">
                      {t('barcode.paper')}
                    </label>
                    <select
                      id="bp-paper-type"
                      value={selectedPaper()}
                      onChange={(e) => handlePaperChange(e.currentTarget.value)}
                      class="bp-native-control"
                    >
                      <option value="A4">A4</option>
                      <option value="A5">A5</option>
                      <option value="Letter">Letter</option>
                      <option value="Custom">Custom</option>
                      <option value="Roll">{t('barcode.paperRoll')}</option>
                    </select>
                  </div>
                  <div class="bp-pair-grid">
                    <div>
                      <label for="bp-paper-width" class="bp-field-label">
                        {t('barcode.width')}
                      </label>
                      <input
                        id="bp-paper-width"
                        type="number"
                        step="0.5"
                        min="1"
                        disabled={!isCustomPaper()}
                        value={ws.customConfig().paperWidthMM}
                        onInput={(e) =>
                          ws.setCustomConfig({
                            ...ws.customConfig(),
                            paperWidthMM:
                              parseFloat(e.currentTarget.value) || 0,
                          })
                        }
                        class="bp-native-control bp-mono bp-tabular"
                      />
                    </div>
                    <div>
                      <label for="bp-paper-height" class="bp-field-label">
                        {t('barcode.height')}
                      </label>
                      <input
                        id="bp-paper-height"
                        type="number"
                        step="0.5"
                        min="1"
                        disabled={!isCustomPaper()}
                        value={ws.customConfig().paperHeightMM}
                        onInput={(e) =>
                          ws.setCustomConfig({
                            ...ws.customConfig(),
                            paperHeightMM:
                              parseFloat(e.currentTarget.value) || 0,
                          })
                        }
                        class="bp-native-control bp-mono bp-tabular"
                      />
                    </div>
                  </div>
                </div>
              </fieldset>

              <label
                for="bp-audit-sheet"
                class="flex items-center gap-2 cursor-pointer text-sm text-foreground pt-1"
              >
                <input
                  id="bp-audit-sheet"
                  type="checkbox"
                  checked={ws.customConfig().isAuditSheet}
                  onChange={(e) =>
                    ws.setCustomConfig({
                      ...ws.customConfig(),
                      isAuditSheet: e.currentTarget.checked,
                    })
                  }
                  class="rounded border-border text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span>{t('barcode.auditSheetMode')}</span>
              </label>

              <Show
                when={auth.hasAnyPermission('design:create', 'design:update')}
              >
                <div class="pt-3 border-t border-border flex flex-wrap items-center justify-end gap-2">
                  <Show
                    when={ws.isCreating()}
                    fallback={
                      <>
                        <Show when={canCreateDesign()}>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            class="h-9 px-3 text-xs gap-1.5"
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
                            class="h-9 px-3 text-xs gap-1.5"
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
                        class="h-9 px-3 text-xs gap-1.5"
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
        </div>
      </section>
    </div>
  );
};
