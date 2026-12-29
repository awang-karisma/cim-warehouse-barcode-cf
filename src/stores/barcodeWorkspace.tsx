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
  BARCODE_PAGE_GRANT,
  BARCODE_SYMBOLOGY,
  FONT_SIZE,
  MEDIA_TRACKING,
  QTY_MODE,
} from '~/domain';
import { useI18n } from '~/i18n';
import { draftGridFits, labelElementFits, resolvePrintGrid } from '~/lib/barcode-print-layout';
import * as v from 'valibot';
import { PageDesignPayloadSchema } from '~/lib/input-validation';
import { unwrapWarehouseResult } from '~/lib/warehouse-result';
import type {
  BarcodePresetSettings,
  LabelElement,
  LabelLayout,
  PageDesign,
  PresetConfig,
} from '~/types';
import { createBarcodeQueue } from './barcodeQueue';

export const SERVER_PRESET_PREFIX = 'server-';
export const ACTIVE_PRESET_STORAGE_KEY = 'warehouse-barcode-active-preset';

function readActivePresetKey(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(ACTIVE_PRESET_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeActivePresetKey(key: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_PRESET_STORAGE_KEY, key);
  } catch {
    // A blocked storage area must not prevent printing.
  }
}

function clearActivePresetKey(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(ACTIVE_PRESET_STORAGE_KEY);
  } catch {
    // A blocked storage area must not prevent printing.
  }
}

export function resolveActivePresetKey(storedKey: string | null, serverKeys: readonly string[]): string {
  if (storedKey && (Object.hasOwn(PRESETS, storedKey) || serverKeys.includes(storedKey))) return storedKey;
  return 'tj-108';
}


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
  },
} satisfies Record<string, PresetConfig>;

export const DEFAULT_BARCODE_PRESET_SETTINGS: BarcodePresetSettings = {
  symbology: BARCODE_SYMBOLOGY.CODE128,
  barcode_height: BARCODE_HEIGHT.MEDIUM,
  font_size: FONT_SIZE.MEDIUM,
  qty_mode: QTY_MODE.MULTIPLY,
  media_tracking: MEDIA_TRACKING.CONTINUOUS,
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
      w: aw * 0.8,
      h: 2.5,
      align: 'left',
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
      if (Array.isArray(parsed)) {
        const elements = parsed.filter((element: unknown) => !(element && typeof element === 'object' && 'type' in element && element.type === 'price'));
        if (elements.length > 0 && elements.every(isLabelElement)) return elements;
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
    label_layout: labelLayout,
    settings,
  };
}

interface PrintDesign {
  config: PresetConfig;
  layout: LabelLayout;
  settings: BarcodePresetSettings;
}

interface DesignDraft {
  key: string;
  value: PrintDesign;
  original: PrintDesign | null;
}

function builtinDesign(config: PresetConfig): PrintDesign {
  return { config, layout: createDefaultLayout(config.labelWidthMM, config.labelHeightMM), settings: DEFAULT_BARCODE_PRESET_SETTINGS };
}

function savedDesign(design: PageDesign): PrintDesign {
  const config = toPresetConfig(design);
  return { config, layout: deserializeLayout(design.label_layout, config.labelWidthMM, config.labelHeightMM), settings: design.settings };
}

function createBarcodeWorkspaceState() {
  const auth = useAuth();
  const { t } = useI18n();
  const queue = createBarcodeQueue(auth);
  const storedPresetKey = readActivePresetKey();
  const initialPresetKey = resolveActivePresetKey(storedPresetKey, []);
  const [active, setActive] = createSignal({ key: initialPresetKey, temporary: false, value: builtinDesign(PRESETS[initialPresetKey as keyof typeof PRESETS]) });
  const [editor, setEditor] = createSignal<DesignDraft>();
  const [statusMessage, setStatusMessage] = createSignal<StatusMessage | null>(null);
  const [isSaving, setIsSaving] = createSignal(false);
  const [designToDelete, setDesignToDelete] = createSignal<PageDesign | null>(null);
  const [isDeletingDesign, setIsDeletingDesign] = createSignal(false);
  let saving = false;
  let deleting = false;

  const serverDesignsResult = createMemo(async () => {
    if (!auth.hasPermission(BARCODE_PAGE_GRANT) || !auth.hasPermission('design:read')) return { designs: [] as PageDesign[], error: null };
    const res = await getPageDesigns();
    return res.ok ? { designs: res.data.designs, error: null } : { designs: [] as PageDesign[], error: res.message };
  });
  const serverDesigns = () => serverDesignsResult().designs;
  const serverDesignsError = () => serverDesignsResult().error;
  const refetchDesigns = async () => {
    affects(serverDesignsResult);
    refresh(serverDesignsResult);
    const next = await resolve(() => serverDesignsResult());
    if (next.error) throw new Error(next.error);
  };

  const findDesign = (key: string): PrintDesign | undefined => {
    if (key.startsWith(SERVER_PRESET_PREFIX)) {
      const design = serverDesigns().find((entry) => `${SERVER_PRESET_PREFIX}${entry.id}` === key);
      return design && savedDesign(design);
    }
    if (Object.hasOwn(PRESETS, key)) return builtinDesign(PRESETS[key as keyof typeof PRESETS]);
  };
  const selectPreset = (key: string) => {
    const value = findDesign(key);
    if (value) {
      setActive({ key, temporary: false, value });
      writeActivePresetKey(key);
    }
  };

  let restoredStoredPreset = false;
  createEffect(
    () => serverDesignsResult(),
    (result) => {
      if (restoredStoredPreset || !result) return;
      restoredStoredPreset = true;
      if (!storedPresetKey) return;
      const key = resolveActivePresetKey(storedPresetKey, result.designs.map((design) => `${SERVER_PRESET_PREFIX}${design.id}`));
      if (key === storedPresetKey) selectPreset(key);
      else clearActivePresetKey();
    },
  );

  const draft = () => editor()?.value ?? active().value;
  const draftKey = () => editor()?.key ?? (active().key.startsWith(SERVER_PRESET_PREFIX) ? active().key : '');
  const draftDirty = () => {
    const current = editor();
    return !!current && current.value !== current.original;
  };
  const canSaveDraft = () => auth.hasPermission(draftKey() ? 'design:update' : 'design:create');
  const canEditDraftMedia = () => canSaveDraft() || auth.hasPermission('design:create');
  const draftGrid = createMemo(() => resolvePrintGrid(draft().config));
  const gridFits = createMemo(() => draftGridFits(draft().config, draftGrid()));
  const overflowingElements = createMemo(() => {
    const grid = draftGrid();
    return draft().layout.filter((el) =>
      ![el.x, el.y, el.w, el.h, el.fontScale].every(Number.isFinite) || el.fontScale <= 0 ||
      (el.visible && !labelElementFits(el, grid.lblW, grid.lblH)),
    );
  });
  const draftFits = () => gridFits() && overflowingElements().length === 0;
  const draftValidationError = () => {
    const value = draft();
    const input = fromPresetConfig({ ...value.config, rows: draftGrid().rowsPerSheet }, serializeLayout(value.layout), value.settings);
    const result = v.safeParse(PageDesignPayloadSchema, input);
    return result.success ? undefined : result.issues[0]?.message ?? t('barcode.savePresetFailed');
  };
  const draftValid = () => !draftValidationError();
  const canUseDraft = () => draft() !== active().value && draftFits() && draftValid();

  const clearDraft = () => {
    setEditor(undefined);
    setStatusMessage(null);
  };
  const mayDiscard = () => !draftDirty() || window.confirm(t('barcode.discardDraftConfirm'));
  const discardDraft = () => {
    if (!saving && mayDiscard()) clearDraft();
  };
  const openDraft = (key: string | null, mode: 'edit' | 'copy' | 'new') => {
    if (saving || !auth.hasPermission(mode === 'edit' ? 'design:update' : 'design:create')) return false;
    if (mode === 'edit' && !key?.startsWith(SERVER_PRESET_PREFIX)) return false;
    if (mode === 'edit' && editor()?.key === key) return true;
    const source = key ? findDesign(key) : active().value;
    if (!source || !mayDiscard()) return false;
    const value = mode === 'edit' ? source : {
      ...source,
      config: { ...source.config, name: mode === 'copy' ? `${source.config.name}${t('barcode.copySuffix')}` : '' },
    };
    setEditor({ key: mode === 'edit' ? key! : '', value, original: mode === 'edit' ? source : null });
    setStatusMessage(null);
    return true;
  };

  const updateDraft = (update: (value: PrintDesign) => PrintDesign) => {
    if (saving) return;
    const key = draftKey();
    const activeValue = active().value;
    setEditor((current) => ({ ...(current ?? { key, original: activeValue }), value: update(current?.value ?? activeValue) }));
    setStatusMessage(null);
  };
  const patchDraftConfig = (patch: Partial<PresetConfig>) => {
    if (canEditDraftMedia()) updateDraft((value) => ({ ...value, config: { ...value.config, ...patch } }));
  };
  const patchDraftSettings = (patch: Partial<BarcodePresetSettings>) => {
    updateDraft((value) => ({ ...value, settings: { ...value.settings, ...patch } }));
  };
  const setDraftLayout = (layout: LabelLayout) => updateDraft((value) => ({ ...value, layout }));
  const patchDraftElement = (id: string, patch: Partial<LabelElement>) => {
    updateDraft((value) => ({ ...value, layout: value.layout.map((element) => element.id === id ? { ...element, ...patch } : element) }));
  };
  const addDraftElement = (type: 'separator' | 'customText') => {
    const id = `${type}-${crypto.randomUUID()}`;
    const { labelWidthMM, labelHeightMM } = draft().config;
    const w = Math.min(20, Math.max(0.1, labelWidthMM));
    const h = Math.min(type === 'separator' ? 0.5 : 3, Math.max(0.1, labelHeightMM));
    const element: LabelElement = { id, type, x: Math.min(2, Math.max(0, labelWidthMM - w)), y: Math.min(2, Math.max(0, labelHeightMM - h)), w, h, align: 'center', fontScale: 1, visible: true };
    updateDraft((value) => ({ ...value, layout: [...value.layout, element] }));
    return id;
  };
  const removeDraftElement = (id: string) => {
    updateDraft((value) => ({ ...value, layout: value.layout.filter((el) => el.id !== id || (el.type !== 'separator' && el.type !== 'customText')) }));
  };

  const useDraft = () => {
    if (saving || !canUseDraft()) return;
    const value = draft();
    const name = value.config.name.trim() || t('barcode.customLabel');
    const applied = name === value.config.name ? value : { ...value, config: { ...value.config, name } };
    setActive({ key: draftKey(), temporary: true, value: applied });
    setStatusMessage({ type: 'success', text: t('barcode.draftApplied') });
  };
  const retrySavedPresetRefresh = async () => {
    try {
      await refetchDesigns();
      setStatusMessage(null);
    } catch {
      setStatusMessage({ type: 'error', text: t('barcode.presetListFailed'), retry: true });
    }
  };
  const saveDraft = async (asCopy = false) => {
    const key = asCopy ? '' : draftKey();
    const updating = key.startsWith(SERVER_PRESET_PREFIX);
    if (saving || deleting || !draftFits() || !draftValid() || !auth.hasPermission(updating ? 'design:update' : 'design:create')) return;
    const draftValue = draft();
    const validationError = draftValidationError();
    if (validationError) {
      setStatusMessage({ type: 'error', text: validationError });
      return;
    }
    const baseName = draftValue.config.name.trim();
    const name = asCopy ? `${baseName}${t('barcode.copySuffix')}` : baseName;
    const value = { ...draftValue, config: { ...draftValue.config, rows: draftGrid().rowsPerSheet, name } };
    const input = fromPresetConfig(value.config, serializeLayout(value.layout), value.settings);
    saving = true;
    setIsSaving(true);
    setStatusMessage(null);
    try {
      let savedKey = key;
      if (updating) {
        unwrapWarehouseResult(await updatePageDesign(Number(key.slice(SERVER_PRESET_PREFIX.length)), input));
        // The operator may have chosen another preset while saving.
        if (active().key === key) setActive({ key, temporary: false, value });
      } else {
        const { id } = unwrapWarehouseResult(await createPageDesign(input));
        savedKey = `${SERVER_PRESET_PREFIX}${id}`;
      }
      setEditor({ key: savedKey, value, original: value });
      try {
        await refetchDesigns();
        setStatusMessage({ type: 'success', text: t('barcode.presetSaved', { name }) });
      } catch {
        setStatusMessage({ type: 'error', text: t('barcode.presetRefreshFailed'), retry: true });
      }
    } catch (err: unknown) {
      setStatusMessage({ type: 'error', text: err instanceof Error ? err.message : t('barcode.savePresetFailed') });
    } finally {
      saving = false;
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    const target = designToDelete();
    if (!target || deleting || saving || !auth.hasPermission('design:delete')) return;
    deleting = true;
    setIsDeletingDesign(true);
    try {
      unwrapWarehouseResult(await deletePageDesign(target.id));
      const key = `${SERVER_PRESET_PREFIX}${target.id}`;
      setDesignToDelete(null);
      if (active().key === key) selectPreset('tj-108');
      setEditor((current) => current?.key === key ? { ...current, key: '', original: null } : current);
      try {
        await refetchDesigns();
        setStatusMessage({ type: 'success', text: t('barcode.presetDeleted', { name: target.name }) });
      } catch {
        setStatusMessage({ type: 'error', text: t('barcode.presetListFailed'), retry: true });
      }
    } catch (err: unknown) {
      setStatusMessage({ type: 'error', text: err instanceof Error ? err.message : t('barcode.deletePresetFailed') });
    } finally {
      deleting = false;
      setIsDeletingDesign(false);
    }
  };

  return {
    ...queue,
    getEffectiveConfig: () => active().value.config,
    presetKey: () => active().key,
    temporaryPreset: () => active().temporary,
    labelLayout: () => active().value.layout,
    symbology: () => active().value.settings.symbology,
    barcodeHeight: () => active().value.settings.barcode_height,
    fontSize: () => active().value.settings.font_size,
    mediaTracking: () => active().value.settings.media_tracking,
    qtyMode: () => active().value.settings.qty_mode,
    skipCount: () => active().value.settings.skip_count,
    showScreenBorder: () => active().value.settings.show_screen_border,
    zoom: () => active().value.settings.zoom,
    selectPreset,
    presetDesign: findDesign,
    serverDesigns,
    serverDesignsError,
    retrySavedPresetRefresh,
    canSaveDraft,
    draft,
    draftKey,
    draftDirty,
    draftGrid,
    gridFits,
    draftFits,
    overflowingElements,
    draftValid,
    draftValidationError,
    canEditDraftMedia,
    canUseDraft,
    openDraft,
    discardDraft,
    clearDraft,
    useDraft,
    saveDraft,
    patchDraftConfig,
    patchDraftSettings,
    setDraftLayout,
    patchDraftElement,
    addDraftElement,
    removeDraftElement,
    isSaving,
    statusMessage,
    clearStatusMessage: () => setStatusMessage(null),
    designToDelete,
    setDesignToDelete,
    isDeletingDesign,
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
