import {
  affects,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  refresh,
  resolve,
  useContext,
  type ParentComponent,
} from 'solid-js';
import {
  createPageDesign,
  deletePageDesign,
  getPageDesigns,
  updatePageDesign,
} from '~/api';
import { useAuth } from '~/auth';
import {
  BARCODE_HEIGHT,
  BARCODE_SYMBOLOGY,
  FONT_SIZE,
  QTY_MODE,
} from '~/domain';
import { useI18n } from '~/i18n';
import { unwrapWarehouseResult } from '~/lib/warehouse-result';
import type {
  BarcodeHeight,
  BarcodeItem,
  BarcodePresetSettings,
  FontSize,
  LabelElement,
  LabelElementType,
  LabelLayout,
  PageDesign,
  PresetConfig,
  QtyMode,
  Symbology,
} from '~/types';

export const SERVER_PRESET_PREFIX = 'server-';

export const PRESETS = {
  'tj-108': {
    name: 'Tom & Jerry No. 108',
    paper: 'A4',
    paperWidthMM: 210,
    paperHeightMM: 297,
    labelWidthMM: 38,
    labelHeightMM: 19,
    cols: 5,
    rows: 14,
    gapXMM: 2.5,
    gapYMM: 1.5,
    marginTopMM: 6,
    marginLeftMM: 5,
    isAuditSheet: false,
  },
  'tj-121': {
    name: 'Tom & Jerry No. 121',
    paper: 'A4',
    paperWidthMM: 210,
    paperHeightMM: 297,
    labelWidthMM: 76,
    labelHeightMM: 38,
    cols: 2,
    rows: 5,
    gapXMM: 8,
    gapYMM: 15,
    marginTopMM: 23,
    marginLeftMM: 25,
    isAuditSheet: false,
  },
  'thermal-50-30': {
    name: 'Continuous Thermal 50x30mm',
    paper: 'Roll',
    paperWidthMM: 50,
    paperHeightMM: 30,
    labelWidthMM: 48,
    labelHeightMM: 28,
    cols: 1,
    rows: 1,
    gapXMM: 0,
    gapYMM: 0,
    marginTopMM: 1,
    marginLeftMM: 1,
    isAuditSheet: false,
  },
  'thermal-40-20': {
    name: 'Continuous Thermal 40x20mm',
    paper: 'Roll',
    paperWidthMM: 40,
    paperHeightMM: 20,
    labelWidthMM: 38,
    labelHeightMM: 18,
    cols: 1,
    rows: 1,
    gapXMM: 0,
    gapYMM: 0,
    marginTopMM: 1,
    marginLeftMM: 1,
    isAuditSheet: false,
  },
  'a4-audit': {
    name: 'Lembar Audit Stok Opname (A4)',
    paper: 'A4',
    paperWidthMM: 210,
    paperHeightMM: 297,
    labelWidthMM: 190,
    labelHeightMM: 15,
    cols: 1,
    rows: 18,
    gapXMM: 0,
    gapYMM: 0,
    marginTopMM: 10,
    marginLeftMM: 10,
    isAuditSheet: true,
  },
  custom: {
    name: 'Kustom Ukuran Sendiri',
    paper: 'A4',
    paperWidthMM: 210,
    paperHeightMM: 297,
    labelWidthMM: 38,
    labelHeightMM: 19,
    cols: 5,
    rows: 14,
    gapXMM: 2.5,
    gapYMM: 1.5,
    marginTopMM: 6,
    marginLeftMM: 5,
    isAuditSheet: false,
  },
} satisfies Record<string, PresetConfig>;

export const DEFAULT_BARCODE_PRESET_SETTINGS: BarcodePresetSettings = {
  symbology: BARCODE_SYMBOLOGY.CODE128,
  barcode_height: BARCODE_HEIGHT.MEDIUM,
  font_size: FONT_SIZE.MEDIUM,
  qty_mode: QTY_MODE.MULTIPLY,
  skip_count: 0,
  show_screen_border: true,
  zoom: 1,
};

export interface StatusMessage {
  type: 'success' | 'error';
  text: string;
  retry?: boolean;
}

export function createDefaultLayout(lblW: number, lblH: number): LabelLayout {
  const pad = 1.5;
  const aw = Math.max(1, lblW - pad * 2);
  const x = Math.min(pad, Math.max(0, lblW / 2));
  const footerY = Math.max(0, lblH - pad - 2.5);
  return [
    {
      id: 'company-1',
      type: 'company',
      x,
      y: pad,
      w: aw,
      h: 2.5,
      align: 'center',
      fontScale: 0.9,
      visible: false,
    },
    {
      id: 'itemName-1',
      type: 'itemName',
      x,
      y: pad,
      w: aw,
      h: 3.5,
      align: 'center',
      fontScale: 1,
      visible: true,
    },
    {
      id: 'barcode-1',
      type: 'barcode',
      x,
      y: 5,
      w: aw,
      h: 7,
      align: 'center',
      fontScale: 1,
      visible: true,
    },
    {
      id: 'barcodeText-1',
      type: 'barcodeText',
      x,
      y: 12,
      w: aw,
      h: 2.5,
      align: 'center',
      fontScale: 0.95,
      visible: true,
    },
    {
      id: 'sep-1',
      type: 'separator',
      x,
      y: Math.max(0, footerY - 0.5),
      w: aw,
      h: 0.3,
      align: 'center',
      fontScale: 1,
      visible: true,
    },
    {
      id: 'itemCode-1',
      type: 'itemCode',
      x,
      y: footerY,
      w: aw * 0.4,
      h: 2.5,
      align: 'left',
      fontScale: 0.85,
      visible: true,
    },
    {
      id: 'price-1',
      type: 'price',
      x: x + aw * 0.4,
      y: footerY,
      w: aw * 0.4,
      h: 2.5,
      align: 'right',
      fontScale: 0.85,
      visible: true,
    },
    {
      id: 'unit-1',
      type: 'unit',
      x: x + aw * 0.8,
      y: footerY,
      w: aw * 0.2,
      h: 2.5,
      align: 'right',
      fontScale: 0.85,
      visible: true,
    },
  ];
}

function isLabelElement(value: unknown): value is LabelElement {
  if (!value || typeof value !== 'object') return false;
  const element = value as Partial<LabelElement>;
  return (
    typeof element.id === 'string' &&
    typeof element.type === 'string' &&
    [
      'company',
      'itemName',
      'barcode',
      'barcodeText',
      'itemCode',
      'price',
      'unit',
      'separator',
      'customText',
    ].includes(element.type) &&
    [
      element.x,
      element.y,
      element.w,
      element.h,
      element.fontScale,
    ].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    (element.align === 'left' ||
      element.align === 'center' ||
      element.align === 'right') &&
    typeof element.visible === 'boolean'
  );
}

export function serializeLayout(layout: LabelLayout): string {
  return JSON.stringify(layout);
}

export function deserializeLayout(
  json: string | null | undefined,
  lblW: number,
  lblH: number,
): LabelLayout {
  if (json) {
    try {
      const parsed: unknown = JSON.parse(json);
      if (
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        parsed.every(isLabelElement)
      ) {
        return parsed;
      }
    } catch {
      // Fall through to dimension-aware default layout
    }
  }
  return createDefaultLayout(lblW, lblH);
}

export function toPresetConfig(d: PageDesign): PresetConfig {
  return {
    name: d.name,
    paper: d.paper,
    paperWidthMM: d.paper_width_mm,
    paperHeightMM: d.paper_height_mm,
    labelWidthMM: d.label_width_mm,
    labelHeightMM: d.label_height_mm,
    cols: d.cols,
    rows: d.rows,
    gapXMM: d.gap_x_mm,
    gapYMM: d.gap_y_mm,
    marginTopMM: d.margin_top_mm,
    marginLeftMM: d.margin_left_mm,
    isAuditSheet: d.is_audit_sheet,
  };
}

export function fromPresetConfig(
  cfg: PresetConfig,
  labelLayout: string | undefined,
  settings: BarcodePresetSettings,
): Omit<PageDesign, 'id' | 'created_at' | 'updated_at'> {
  return {
    name: cfg.name,
    paper: cfg.paper,
    paper_width_mm: cfg.paperWidthMM,
    paper_height_mm: cfg.paperHeightMM,
    label_width_mm: cfg.labelWidthMM,
    label_height_mm: cfg.labelHeightMM,
    cols: cfg.cols,
    rows: cfg.rows,
    gap_x_mm: cfg.gapXMM,
    gap_y_mm: cfg.gapYMM,
    margin_top_mm: cfg.marginTopMM,
    margin_left_mm: cfg.marginLeftMM,
    is_audit_sheet: cfg.isAuditSheet,
    label_layout: labelLayout,
    settings,
  };
}

function createBarcodeWorkspaceState() {
  const auth = useAuth();
  const { t } = useI18n();

  // Queue items
  const [items, setItems] = createSignal<BarcodeItem[]>([]);

  const addItem = (partial?: Partial<BarcodeItem>): void => {
    const current = items();
    const nextNum = current.length + 1;
    const newItem: BarcodeItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      selected: true,
      itemNo: partial?.itemNo || `BRG-${String(nextNum).padStart(3, '0')}`,
      itemName: partial?.itemName || `New Item ${nextNum}`,
      barcode: partial?.barcode || `899${String(Date.now()).slice(-9)}`,
      quantity: partial?.quantity ?? 1,
      unit: partial?.unit || 'Pcs',
      price: partial?.price ?? 10000,
    };
    setItems([...current, newItem]);
  };

  const replaceItems = (partials: Partial<BarcodeItem>[]): void => {
    const now = Date.now();
    const nextItems: BarcodeItem[] = partials.map((partial, idx) => ({
      id: `item-${now}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
      selected: partial.selected ?? true,
      itemNo: partial.itemNo || `BRG-${String(idx + 1).padStart(3, '0')}`,
      itemName: partial.itemName || `New Item ${idx + 1}`,
      barcode: partial.barcode || `899${String(now + idx).slice(-9)}`,
      quantity: partial.quantity ?? 1,
      unit: partial.unit || 'Pcs',
      price: partial.price ?? 10000,
    }));
    setItems(nextItems);
  };

  const updateItemField = <K extends keyof BarcodeItem>(
    id: string,
    field: K,
    value: BarcodeItem[K],
  ): void => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, [field]: value } : it)),
    );
  };

  const deleteItem = (id: string): void => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const clearItems = (): void => {
    setItems([]);
  };

  const toggleSelectAll = (checked: boolean): void => {
    setItems((prev) => prev.map((it) => ({ ...it, selected: checked })));
  };

  // Label layout
  const [labelLayout, setLabelLayout] = createSignal<LabelLayout>(
    createDefaultLayout(38, 19),
  );
  const [companyName, setCompanyName] = createSignal('WAREHOUSE');

  const updateElement = (id: string, patch: Partial<LabelElement>): void => {
    setLabelLayout((layout) =>
      layout.map((element) =>
        element.id === id ? { ...element, ...patch } : element,
      ),
    );
  };

  const addElement = (type: 'separator' | 'customText'): void => {
    const layout = labelLayout();
    const id = `${type}-${Date.now()}`;
    setLabelLayout([
      ...layout,
      {
        id,
        type,
        x: 2,
        y: 2,
        w: 20,
        h: type === 'separator' ? 0.5 : 3,
        align: 'center',
        fontScale: 1,
        visible: true,
        ...(type === 'customText' ? { customText: 'Text' } : {}),
      },
    ]);
  };

  const removeElement = (id: string): void => {
    setLabelLayout((layout) =>
      layout.filter(
        (element) =>
          element.id !== id ||
          (element.type !== 'separator' && element.type !== 'customText'),
      ),
    );
  };

  const resetLayout = (lblW: number, lblH: number): void => {
    setLabelLayout(createDefaultLayout(lblW, lblH));
  };

  const loadLayoutFromDesign = (
    design: PageDesign,
    lblW: number,
    lblH: number,
  ): void => {
    setLabelLayout(deserializeLayout(design.label_layout, lblW, lblH));
  };

  const isElementVisible = (type: LabelElementType): boolean => {
    return labelLayout().some(
      (element) => element.type === type && element.visible,
    );
  };

  // Preset config & settings
  const [presetKey, setPresetKey] = createSignal<string>('tj-108');
  const [customConfig, setCustomConfig] = createSignal<PresetConfig>({
    ...PRESETS.custom,
  });
  const [symbology, setSymbology] = createSignal<Symbology>(
    BARCODE_SYMBOLOGY.CODE128,
  );
  const [barcodeHeight, setBarcodeHeight] = createSignal<BarcodeHeight>(
    BARCODE_HEIGHT.MEDIUM,
  );
  const [fontSize, setFontSize] = createSignal<FontSize>(FONT_SIZE.MEDIUM);
  const [qtyMode, setQtyMode] = createSignal<QtyMode>(QTY_MODE.MULTIPLY);
  const [skipCount, setSkipCount] = createSignal<number>(0);
  const [showScreenBorder, setShowScreenBorder] = createSignal<boolean>(true);
  const [zoom, setZoom] = createSignal<number>(1);

  const captureBarcodePresetSettings = (): BarcodePresetSettings => ({
    symbology: symbology(),
    barcode_height: barcodeHeight(),
    font_size: fontSize(),
    qty_mode: qtyMode(),
    skip_count: skipCount(),
    show_screen_border: showScreenBorder(),
    zoom: zoom(),
  });

  const applyBarcodePresetSettings = (
    settings: BarcodePresetSettings,
  ): void => {
    setSymbology(settings.symbology);
    setBarcodeHeight(settings.barcode_height);
    setFontSize(settings.font_size);
    setQtyMode(settings.qty_mode);
    setSkipCount(settings.skip_count);
    setShowScreenBorder(settings.show_screen_border);
    setZoom(settings.zoom);
  };

  let presetDraftActive = false;
  let lastAppliedDesignSignature = '';
  const setPresetDraftActive = (active: boolean): void => {
    presetDraftActive = active;
  };

  const serverDesignsResult = createMemo(async () => {
    if (!auth.hasPermission('design:read')) {
      return { designs: [] as PageDesign[], error: null as string | null };
    }
    const res = await getPageDesigns();
    if (!res.ok) {
      return { designs: [] as PageDesign[], error: res.message };
    }
    return { designs: res.data.designs, error: null as string | null };
  });

  const serverDesigns = (): PageDesign[] => serverDesignsResult().designs;
  const serverDesignsError = (): string | null => serverDesignsResult().error;

  const refetchDesigns = async (): Promise<PageDesign[]> => {
    affects(serverDesignsResult);
    refresh(serverDesignsResult);
    const next = await resolve(() => serverDesignsResult());
    if (next.error) {
      throw new Error(next.error);
    }
    return next.designs;
  };

  const applyPageDesign = (design: PageDesign): void => {
    const cfg = toPresetConfig(design);
    setCustomConfig(cfg);
    loadLayoutFromDesign(design, cfg.labelWidthMM, cfg.labelHeightMM);
    applyBarcodePresetSettings(design.settings);
    lastAppliedDesignSignature = JSON.stringify(design);
  };

  const applyBuiltinPreset = (key: keyof typeof PRESETS): void => {
    const cfg = PRESETS[key] || PRESETS['tj-108'];
    setCustomConfig({ ...cfg });
    applyBarcodePresetSettings(DEFAULT_BARCODE_PRESET_SETTINGS);
    resetLayout(cfg.labelWidthMM, cfg.labelHeightMM);
  };

  createEffect(
    () => [presetKey(), serverDesignsResult()] as const,
    ([key, designsState]) => {
      if (!key.startsWith(SERVER_PRESET_PREFIX)) return;
      const id = Number.parseInt(key.slice(SERVER_PRESET_PREFIX.length), 10);
      const match = designsState.designs.find((design) => design.id === id);
      if (match) {
        const signature = JSON.stringify(match);
        if (!presetDraftActive && signature !== lastAppliedDesignSignature) {
          applyPageDesign(match);
        }
        return;
      }
      if (!presetDraftActive && !designsState.error) {
        setPresetKey('tj-108');
        applyBuiltinPreset('tj-108');
      }
    },
  );

  const selectPreset = (key: string): void => {
    lastAppliedDesignSignature = '';
    setPresetKey(key);
    if (key.startsWith(SERVER_PRESET_PREFIX)) {
      const id = Number.parseInt(key.slice(SERVER_PRESET_PREFIX.length), 10);
      const match = serverDesigns().find((design) => design.id === id);
      if (match) applyPageDesign(match);
      return;
    }
    applyBuiltinPreset(key as keyof typeof PRESETS);
  };

  const getEffectiveConfig = (): PresetConfig => {
    const pk = presetKey();
    if (pk === 'custom') {
      return customConfig();
    }
    if (pk.startsWith(SERVER_PRESET_PREFIX)) {
      const id = Number.parseInt(pk.slice(SERVER_PRESET_PREFIX.length), 10);
      const match = serverDesigns().find((d) => d.id === id);
      if (match) return customConfig();
      return PRESETS['tj-108'];
    }
    return PRESETS[pk as keyof typeof PRESETS] || PRESETS['tj-108'];
  };

  // Preset draft actions
  const [isEditing, setIsEditing] = createSignal(false);
  const [isCreating, setIsCreating] = createSignal(false);
  const [isSaving, setIsSaving] = createSignal(false);
  const [statusMessage, setStatusMessage] = createSignal<StatusMessage | null>(
    null,
  );
  const [designToDelete, setDesignToDelete] = createSignal<PageDesign | null>(
    null,
  );
  const [isDeletingDesign, setIsDeletingDesign] = createSignal(false);

  let previousPresetKey = 'tj-108';

  const clearStatusMessage = () => {
    setStatusMessage(null);
  };

  const startCreating = () => {
    previousPresetKey = presetKey();
    setPresetDraftActive(true);
    setIsEditing(false);
    setIsCreating(true);
    setPresetKey('custom');
    setCustomConfig({ ...getEffectiveConfig(), name: '' });
    setStatusMessage(null);
  };

  const cancelCreating = () => {
    setIsCreating(false);
    setPresetDraftActive(false);
    const fallback =
      previousPresetKey.startsWith(SERVER_PRESET_PREFIX) ||
      PRESETS[previousPresetKey as keyof typeof PRESETS]
        ? previousPresetKey
        : 'tj-108';
    selectPreset(fallback);
    setStatusMessage(null);
  };

  const startEditing = () => {
    setIsCreating(false);
    setIsEditing(true);
    setPresetDraftActive(true);
    const pk = presetKey();
    if (pk.startsWith(SERVER_PRESET_PREFIX)) {
      const id = Number.parseInt(pk.slice(SERVER_PRESET_PREFIX.length), 10);
      const design = serverDesigns().find((d) => d.id === id);
      if (design) applyPageDesign(design);
    }
    setStatusMessage(null);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    setPresetDraftActive(false);
    selectPreset(presetKey());
    setStatusMessage(null);
  };

  const retrySavedPresetRefresh = async () => {
    const id = Number.parseInt(
      presetKey().slice(SERVER_PRESET_PREFIX.length),
      10,
    );
    try {
      const designs = await refetchDesigns();
      const design = designs.find((entry) => entry.id === id);
      if (!design) {
        throw new Error('Saved preset was not returned by the refreshed list');
      }
      applyPageDesign(design);
      setPresetKey('custom');
      setPresetKey(`${SERVER_PRESET_PREFIX}${id}`);
      setIsCreating(false);
      setIsEditing(false);
      setPresetDraftActive(false);
      setStatusMessage({ type: 'success', text: t('barcode.changesSaved') });
    } catch {
      setStatusMessage({
        type: 'error',
        text: t('barcode.presetRefreshFailed'),
        retry: true,
      });
    }
  };

  const refreshAfterPresetSave = async (id: number, successText: string) => {
    setPresetKey(`${SERVER_PRESET_PREFIX}${id}`);
    setPresetDraftActive(true);
    try {
      const designs = await refetchDesigns();
      const design = designs.find((entry) => entry.id === id);
      if (!design) {
        throw new Error('Saved preset was not returned by the refreshed list');
      }
      applyPageDesign(design);
      setPresetKey('custom');
      setPresetKey(`${SERVER_PRESET_PREFIX}${id}`);
      setIsCreating(false);
      setIsEditing(false);
      setPresetDraftActive(false);
      setStatusMessage({ type: 'success', text: successText });
    } catch {
      setStatusMessage({
        type: 'error',
        text: t('barcode.presetRefreshFailed'),
        retry: true,
      });
    }
  };

  const handleSaveNewDesign = async () => {
    const cfg = customConfig();
    const name = cfg.name.trim();
    if (!name || name === PRESETS.custom.name) {
      setStatusMessage({ type: 'error', text: t('barcode.enterPresetName') });
      return;
    }
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const saved = unwrapWarehouseResult(
        await createPageDesign(
          fromPresetConfig(
            cfg,
            serializeLayout(labelLayout()),
            captureBarcodePresetSettings(),
          ),
        ),
      );
      await refreshAfterPresetSave(
        saved.id,
        t('barcode.presetSaved', { name }),
      );
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error ? err.message : t('barcode.savePresetFailed'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateDesign = async () => {
    const pk = presetKey();
    if (!pk.startsWith(SERVER_PRESET_PREFIX)) return;
    const id = Number.parseInt(pk.slice(SERVER_PRESET_PREFIX.length), 10);
    const cfg = customConfig();
    const name = cfg.name.trim();
    if (!name) {
      setStatusMessage({
        type: 'error',
        text: t('barcode.presetNameRequired'),
      });
      return;
    }
    setIsSaving(true);
    setStatusMessage(null);
    try {
      unwrapWarehouseResult(
        await updatePageDesign(
          id,
          fromPresetConfig(
            cfg,
            serializeLayout(labelLayout()),
            captureBarcodePresetSettings(),
          ),
        ),
      );
      await refreshAfterPresetSave(id, t('barcode.changesSaved'));
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error ? err.message : t('barcode.updatePresetFailed'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAsCopy = async () => {
    const cfg = customConfig();
    const baseName = cfg.name.trim() || t('barcode.customLabel');
    const name =
      baseName.includes('Copy') || baseName.includes('Salinan')
        ? `${baseName} 2`
        : `${baseName}${t('barcode.copySuffix')}`;
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const copyCfg = { ...cfg, name };
      const saved = unwrapWarehouseResult(
        await createPageDesign(
          fromPresetConfig(
            copyCfg,
            serializeLayout(labelLayout()),
            captureBarcodePresetSettings(),
          ),
        ),
      );
      await refreshAfterPresetSave(
        saved.id,
        t('barcode.copyCreated', { name }),
      );
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error ? err.message : t('barcode.createCopyFailed'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCurrentDesign = () => {
    const pk = presetKey();
    if (!pk.startsWith(SERVER_PRESET_PREFIX)) return;
    const id = Number.parseInt(pk.slice(SERVER_PRESET_PREFIX.length), 10);
    const design = serverDesigns().find((d) => d.id === id);
    if (design) {
      setDesignToDelete(design);
    }
  };

  const handleConfirmDelete = async () => {
    const target = designToDelete();
    if (!target) return;
    setIsDeletingDesign(true);
    try {
      unwrapWarehouseResult(await deletePageDesign(target.id));
      await refetchDesigns();
      setIsEditing(false);
      setIsCreating(false);
      if (presetKey() === `${SERVER_PRESET_PREFIX}${target.id}`) {
        selectPreset('tj-108');
      }
      setDesignToDelete(null);
      setStatusMessage({
        type: 'success',
        text: t('barcode.presetDeleted', { name: target.name }),
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error ? err.message : t('barcode.deletePresetFailed'),
      });
    } finally {
      setIsDeletingDesign(false);
    }
  };

  return {
    items,
    addItem,
    replaceItems,
    updateItemField,
    deleteItem,
    clearItems,
    toggleSelectAll,
    labelLayout,
    setLabelLayout,
    companyName,
    setCompanyName,
    updateElement,
    addElement,
    removeElement,
    resetLayout,
    loadLayoutFromDesign,
    isElementVisible,
    presetKey,
    setPresetKey,
    customConfig,
    setCustomConfig,
    symbology,
    setSymbology,
    barcodeHeight,
    setBarcodeHeight,
    fontSize,
    setFontSize,
    qtyMode,
    setQtyMode,
    skipCount,
    setSkipCount,
    showScreenBorder,
    setShowScreenBorder,
    zoom,
    setZoom,
    serverDesigns,
    serverDesignsError,
    refetchDesigns,
    selectPreset,
    getEffectiveConfig,
    applyPageDesign,
    setPresetDraftActive,
    isEditing,
    isCreating,
    isSaving,
    statusMessage,
    setStatusMessage,
    clearStatusMessage,
    designToDelete,
    setDesignToDelete,
    isDeletingDesign,
    startCreating,
    cancelCreating,
    startEditing,
    cancelEditing,
    retrySavedPresetRefresh,
    handleSaveNewDesign,
    handleUpdateDesign,
    handleSaveAsCopy,
    handleDeleteCurrentDesign,
    handleConfirmDelete,
  };
}

export type BarcodeWorkspaceValue = ReturnType<
  typeof createBarcodeWorkspaceState
>;

const BarcodeWorkspaceContext = createContext<BarcodeWorkspaceValue>();

export const BarcodeWorkspaceProvider: ParentComponent = (props) => {
  const value = createBarcodeWorkspaceState();
  return (
    <BarcodeWorkspaceContext value={value}>
      {props.children}
    </BarcodeWorkspaceContext>
  );
};

export function useBarcodeWorkspace(): BarcodeWorkspaceValue {
  return useContext(BarcodeWorkspaceContext);
}
