import 'server-only';
import {
  BARCODE_HEIGHT,
  BARCODE_SYMBOLOGY,
  DEFAULT_PAPER,
  DEFAULT_PAPER_HEIGHT_MM,
  DEFAULT_PAPER_WIDTH_MM,
  FONT_SIZE,
  MAX_SKIP_COUNT,
  MAX_ZOOM,
  MEDIA_TRACKING,
  MIN_ZOOM,
  QTY_MODE,
} from '../domain';
import type {
  BarcodePresetSettings,
  LabelLayoutPreset,
  PageDesign,
} from '../types';
import { DomainError } from './auth-repository';
import { toUtcRfc3339 } from './time';

interface PageDesignRow {
  id: number;
  name: string;
  paper: string;
  paper_width_mm: number;
  paper_height_mm: number;
  label_width_mm: number;
  label_height_mm: number;
  cols: number;
  rows: number;
  gap_x_mm: number;
  gap_y_mm: number;
  margin_top_mm: number;
  margin_left_mm: number;
  is_audit_sheet: number;
  label_layout: string | null;
  settings_json: string;
  created_at: string;
  updated_at: string;
}

export interface PageDesignInput {
  name: string;
  paper?: string;
  paper_width_mm?: number;
  paper_height_mm?: number;
  label_width_mm: number;
  label_height_mm: number;
  cols: number;
  rows: number;
  gap_x_mm?: number;
  gap_y_mm?: number;
  margin_top_mm?: number;
  margin_left_mm?: number;
  is_audit_sheet?: boolean;
  label_layout?: string | null;
  settings?: BarcodePresetSettings;
}

const VALID_SYMBOLOGIES = new Set<string>(Object.values(BARCODE_SYMBOLOGY));
const VALID_HEIGHTS = new Set<string>(Object.values(BARCODE_HEIGHT));
const VALID_FONT_SIZES = new Set<string>(Object.values(FONT_SIZE));
const VALID_QTY_MODES = new Set<string>(Object.values(QTY_MODE));
const VALID_MEDIA_TRACKING = new Set<string>(Object.values(MEDIA_TRACKING));

export function defaultBarcodePresetSettings(): BarcodePresetSettings {
  return {
    symbology: 'CODE128',
    barcode_height: 'medium',
    font_size: 'medium',
    qty_mode: 'multiply',
    media_tracking: MEDIA_TRACKING.CONTINUOUS,
    skip_count: 0,
    show_screen_border: true,
    zoom: 1,
  };
}

export function normalizeBarcodePresetSettings(raw: string): BarcodePresetSettings {
  const defaults = defaultBarcodePresetSettings();
  if (!raw || raw.trim() === '' || raw.trim() === '{}') {
    return defaults;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<BarcodePresetSettings>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return defaults;
    }
    return {
      symbology:
        typeof parsed.symbology === 'string' &&
        VALID_SYMBOLOGIES.has(parsed.symbology)
          ? parsed.symbology
          : defaults.symbology,
      barcode_height:
        typeof parsed.barcode_height === 'string' &&
        VALID_HEIGHTS.has(parsed.barcode_height)
          ? parsed.barcode_height
          : defaults.barcode_height,
      font_size:
        typeof parsed.font_size === 'string' &&
        VALID_FONT_SIZES.has(parsed.font_size)
          ? parsed.font_size
          : defaults.font_size,
      qty_mode:
        typeof parsed.qty_mode === 'string' &&
        VALID_QTY_MODES.has(parsed.qty_mode)
          ? parsed.qty_mode
          : defaults.qty_mode,
      media_tracking:
        typeof parsed.media_tracking === 'string' &&
        VALID_MEDIA_TRACKING.has(parsed.media_tracking)
          ? parsed.media_tracking
          : defaults.media_tracking,
      skip_count:
        typeof parsed.skip_count === 'number' &&
        Number.isInteger(parsed.skip_count)
          ? parsed.skip_count
          : defaults.skip_count,
      show_screen_border:
        typeof parsed.show_screen_border === 'boolean'
          ? parsed.show_screen_border
          : defaults.show_screen_border,
      zoom:
        typeof parsed.zoom === 'number' && Number.isFinite(parsed.zoom)
          ? parsed.zoom
          : defaults.zoom,
    };
  } catch {
    return defaults;
  }
}

function mapDesignRow(row: PageDesignRow): PageDesign {
  return {
    id: row.id,
    name: row.name,
    paper: row.paper,
    paper_width_mm: row.paper_width_mm,
    paper_height_mm: row.paper_height_mm,
    label_width_mm: row.label_width_mm,
    label_height_mm: row.label_height_mm,
    cols: row.cols,
    rows: row.rows,
    gap_x_mm: row.gap_x_mm,
    gap_y_mm: row.gap_y_mm,
    margin_top_mm: row.margin_top_mm,
    margin_left_mm: row.margin_left_mm,
    is_audit_sheet: row.is_audit_sheet === 1,
    label_layout: row.label_layout,
    settings: normalizeBarcodePresetSettings(row.settings_json),
    created_at: toUtcRfc3339(row.created_at),
    updated_at: toUtcRfc3339(row.updated_at),
  };
}

function validateLabelLayout(
  layout: string | null | undefined,
): string | null {
  if (layout === undefined || layout === null || layout === '') {
    return null;
  }
  if (typeof layout !== 'string') {
    throw new DomainError(400, 'label_layout must be a string');
  }
  try {
    JSON.parse(layout);
  } catch {
    throw new DomainError(400, 'label_layout must be valid JSON');
  }
  return layout;
}

function validateSettings(
  settings: BarcodePresetSettings | undefined,
): string {
  if (settings === undefined) {
    return JSON.stringify(defaultBarcodePresetSettings());
  }
  if (
    !settings ||
    typeof settings !== 'object' ||
    Array.isArray(settings)
  ) {
    throw new DomainError(400, 'settings must be an object');
  }
  if (
    typeof settings.symbology !== 'string' ||
    !VALID_SYMBOLOGIES.has(settings.symbology)
  ) {
    throw new DomainError(400, 'settings.symbology is invalid');
  }
  if (
    typeof settings.barcode_height !== 'string' ||
    !VALID_HEIGHTS.has(settings.barcode_height)
  ) {
    throw new DomainError(400, 'settings.barcode_height is invalid');
  }
  if (
    typeof settings.font_size !== 'string' ||
    !VALID_FONT_SIZES.has(settings.font_size)
  ) {
    throw new DomainError(400, 'settings.font_size is invalid');
  }
  if (
    typeof settings.qty_mode !== 'string' ||
    !VALID_QTY_MODES.has(settings.qty_mode)
  ) {
    throw new DomainError(400, 'settings.qty_mode is invalid');
  }
  if (
    settings.media_tracking !== undefined &&
    (typeof settings.media_tracking !== 'string' || !VALID_MEDIA_TRACKING.has(settings.media_tracking))
  ) {
    throw new DomainError(400, 'settings.media_tracking is invalid');
  }
  if (
    typeof settings.skip_count !== 'number' ||
    typeof settings.show_screen_border !== 'boolean' ||
    typeof settings.zoom !== 'number'
  ) {
    throw new DomainError(400, 'all settings fields are required');
  }
  if (
    !Number.isInteger(settings.skip_count) ||
    settings.skip_count < 0 ||
    settings.skip_count > MAX_SKIP_COUNT
  ) {
    throw new DomainError(
      400,
      `settings.skip_count must be between 0 and ${MAX_SKIP_COUNT}`,
    );
  }
  if (
    !Number.isFinite(settings.zoom) ||
    settings.zoom < MIN_ZOOM ||
    settings.zoom > MAX_ZOOM
  ) {
    throw new DomainError(
      400,
      `settings.zoom must be between ${MIN_ZOOM} and ${MAX_ZOOM}`,
    );
  }

  return JSON.stringify({
    symbology: settings.symbology,
    barcode_height: settings.barcode_height,
    font_size: settings.font_size,
    media_tracking: settings.media_tracking ?? MEDIA_TRACKING.CONTINUOUS,
    skip_count: settings.skip_count,
    show_screen_border: settings.show_screen_border,
    zoom: settings.zoom,
  });
}

function validateDesignInput(input: PageDesignInput) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new DomainError(400, 'design payload is required');
  }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) {
    throw new DomainError(400, 'name cannot be empty');
  }

  const label_width_mm = input.label_width_mm;
  const label_height_mm = input.label_height_mm;
  if (typeof label_width_mm !== 'number' || !Number.isFinite(label_width_mm) || label_width_mm <= 0) {
    throw new DomainError(400, 'label_width_mm must be greater than 0');
  }
  if (typeof label_height_mm !== 'number' || !Number.isFinite(label_height_mm) || label_height_mm <= 0) {
    throw new DomainError(400, 'label_height_mm must be greater than 0');
  }

  const cols = input.cols;
  const rows = input.rows;
  if (typeof cols !== 'number' || !Number.isInteger(cols) || cols < 1) {
    throw new DomainError(400, 'cols must be at least 1');
  }
  if (typeof rows !== 'number' || !Number.isInteger(rows) || rows < 1) {
    throw new DomainError(400, 'rows must be at least 1');
  }

  let paper_width_mm = input.paper_width_mm ?? 0;
  let paper_height_mm = input.paper_height_mm ?? 0;
  if (typeof paper_width_mm !== 'number' || !Number.isFinite(paper_width_mm) || paper_width_mm < 0) {
    throw new DomainError(400, 'paper_width_mm cannot be negative');
  }
  if (typeof paper_height_mm !== 'number' || !Number.isFinite(paper_height_mm) || paper_height_mm < 0) {
    throw new DomainError(400, 'paper_height_mm cannot be negative');
  }
  if (paper_width_mm === 0) paper_width_mm = DEFAULT_PAPER_WIDTH_MM;
  if (paper_height_mm === 0) paper_height_mm = DEFAULT_PAPER_HEIGHT_MM;

  const paper =
    (typeof input.paper === 'string' ? input.paper.trim() : '') ||
    DEFAULT_PAPER;

  const gap_x_mm = input.gap_x_mm ?? 0;
  const gap_y_mm = input.gap_y_mm ?? 0;
  const margin_top_mm = input.margin_top_mm ?? 0;
  const margin_left_mm = input.margin_left_mm ?? 0;
  if (
    typeof gap_x_mm !== 'number' ||
    !Number.isFinite(gap_x_mm) ||
    gap_x_mm < 0 ||
    typeof gap_y_mm !== 'number' ||
    !Number.isFinite(gap_y_mm) ||
    gap_y_mm < 0 ||
    typeof margin_top_mm !== 'number' ||
    !Number.isFinite(margin_top_mm) ||
    margin_top_mm < 0 ||
    typeof margin_left_mm !== 'number' ||
    !Number.isFinite(margin_left_mm) ||
    margin_left_mm < 0
  ) {
    throw new DomainError(400, 'Gaps and margins must be non-negative');
  }

  const is_audit_sheet = input.is_audit_sheet ? 1 : 0;
  const label_layout = validateLabelLayout(input.label_layout);
  const settings_json = validateSettings(input.settings);

  return {
    name,
    paper,
    paper_width_mm,
    paper_height_mm,
    label_width_mm,
    label_height_mm,
    cols,
    rows,
    gap_x_mm,
    gap_y_mm,
    margin_top_mm,
    margin_left_mm,
    is_audit_sheet,
    label_layout,
    settings_json,
  };
}

export async function listDesigns(db: D1Database): Promise<PageDesign[]> {
  const res = await db
    .prepare(
      `SELECT id, name, paper, paper_width_mm, paper_height_mm, label_width_mm, label_height_mm,
              cols, rows, gap_x_mm, gap_y_mm, margin_top_mm, margin_left_mm, is_audit_sheet,
              label_layout, settings_json, created_at, updated_at
       FROM page_designs
       ORDER BY lower(name) ASC, id ASC`,
    )
    .all<PageDesignRow>();
  return (res.results ?? []).map(mapDesignRow);
}

export async function createDesign(
  db: D1Database,
  input: PageDesignInput,
): Promise<number> {
  const v = validateDesignInput(input);
  const row = await db
    .prepare(
      `INSERT INTO page_designs (
         name, paper, paper_width_mm, paper_height_mm, label_width_mm, label_height_mm,
         cols, rows, gap_x_mm, gap_y_mm, margin_top_mm, margin_left_mm, is_audit_sheet,
         label_layout, settings_json
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING id`,
    )
    .bind(
      v.name,
      v.paper,
      v.paper_width_mm,
      v.paper_height_mm,
      v.label_width_mm,
      v.label_height_mm,
      v.cols,
      v.rows,
      v.gap_x_mm,
      v.gap_y_mm,
      v.margin_top_mm,
      v.margin_left_mm,
      v.is_audit_sheet,
      v.label_layout,
      v.settings_json,
    )
    .first<{ id: number }>();
  if (!row) throw new Error('Failed to create design');
  return row.id;
}

export async function updateDesign(
  db: D1Database,
  id: number,
  input: PageDesignInput,
): Promise<void> {
  const v = validateDesignInput(input);
  const res = await db
    .prepare(
      `UPDATE page_designs
       SET name = ?, paper = ?, paper_width_mm = ?, paper_height_mm = ?,
           label_width_mm = ?, label_height_mm = ?, cols = ?, rows = ?,
           gap_x_mm = ?, gap_y_mm = ?, margin_top_mm = ?, margin_left_mm = ?,
           is_audit_sheet = ?, label_layout = ?, settings_json = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
    )
    .bind(
      v.name,
      v.paper,
      v.paper_width_mm,
      v.paper_height_mm,
      v.label_width_mm,
      v.label_height_mm,
      v.cols,
      v.rows,
      v.gap_x_mm,
      v.gap_y_mm,
      v.margin_top_mm,
      v.margin_left_mm,
      v.is_audit_sheet,
      v.label_layout,
      v.settings_json,
      id,
    )
    .run();
  if ((res.meta?.changes ?? 0) === 0) {
    throw new DomainError(404, `page design ${id} not found`);
  }
}

export async function deleteDesign(db: D1Database, id: number): Promise<void> {
  const res = await db
    .prepare(`DELETE FROM page_designs WHERE id = ?`)
    .bind(id)
    .run();
  if ((res.meta?.changes ?? 0) === 0) {
    throw new DomainError(404, `page design ${id} not found`);
  }
}

export async function listPresets(
  db: D1Database,
): Promise<LabelLayoutPreset[]> {
  const res = await db
    .prepare(
      `SELECT id, name, label_layout, created_at, updated_at
       FROM label_layout_presets
       ORDER BY lower(name) ASC, id ASC`,
    )
    .all<LabelLayoutPreset>();
  return (res.results ?? []).map((p) => ({
    ...p,
    created_at: toUtcRfc3339(p.created_at),
    updated_at: toUtcRfc3339(p.updated_at),
  }));
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Error && err.message.toLowerCase().includes('unique');
}

export async function createPreset(
  db: D1Database,
  input: { name: string; label_layout: string },
): Promise<number> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new DomainError(400, 'preset payload is required');
  }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new DomainError(400, 'name cannot be empty');
  const layout = validateLabelLayout(input.label_layout);
  if (!layout) throw new DomainError(400, 'label_layout must be valid JSON');

  try {
    const row = await db
      .prepare(
        `INSERT INTO label_layout_presets (name, label_layout) VALUES (?, ?) RETURNING id`,
      )
      .bind(name, layout)
      .first<{ id: number }>();
    if (!row) throw new Error('Failed to create preset');
    return row.id;
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new DomainError(409, 'Preset name already exists');
    }
    throw err;
  }
}

export async function updatePreset(
  db: D1Database,
  id: number,
  input: { name: string; label_layout: string },
): Promise<void> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new DomainError(400, 'preset payload is required');
  }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new DomainError(400, 'name cannot be empty');
  const layout = validateLabelLayout(input.label_layout);
  if (!layout) throw new DomainError(400, 'label_layout must be valid JSON');

  try {
    const res = await db
      .prepare(
        `UPDATE label_layout_presets
         SET name = ?, label_layout = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
      )
      .bind(name, layout, id)
      .run();
    if ((res.meta?.changes ?? 0) === 0) {
      throw new DomainError(404, `label layout preset ${id} not found`);
    }
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new DomainError(409, 'Preset name already exists');
    }
    throw err;
  }
}

export async function deletePreset(db: D1Database, id: number): Promise<void> {
  const res = await db
    .prepare(`DELETE FROM label_layout_presets WHERE id = ?`)
    .bind(id)
    .run();
  if ((res.meta?.changes ?? 0) === 0) {
    throw new DomainError(404, `label layout preset ${id} not found`);
  }
}
