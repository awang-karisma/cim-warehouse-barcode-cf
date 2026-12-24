import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createLabelLayoutPreset, createPageDesign, deleteLabelLayoutPreset, deletePageDesign,
  getLabelLayoutPresets, getPageDesigns, updateLabelLayoutPreset, updatePageDesign,
} from '../api';
import { ALL_PERMISSIONS, BARCODE_PAGE_GRANT, PERMISSION_PAGES } from '../domain';
import { handleBarcodeQueueSync } from './barcode-queue-sync';
import type { WorkerBindings } from './env';
import type * as GoogleAuth from './google-auth';
import type * as WarehouseSession from './warehouse-session';
import type * as AuthRepository from './auth-repository';

const state = vi.hoisted(() => ({ permissions: [] as string[], calls: 0 }));
vi.mock('@solidjs/web', () => ({ getRequestEvent: () => ({
  request: new Request('https://warehouse.example/', { method: 'POST' }),
  locals: { warehouseBindings: { DB: {} } }, response: { headers: new Headers() },
}) }));
vi.mock('./google-auth', async (original) => ({
  ...await original<typeof GoogleAuth>(),
  isAuthBypassEnabled: () => false,
  isGoogleAuthConfigured: () => true,
}));
vi.mock('./warehouse-session', async (original) => ({
  ...await original<typeof WarehouseSession>(),
  readSession: async () => ({ email: 'user@example.com' }),
}));
vi.mock('./auth-repository', async (original) => ({
  ...await original<typeof AuthRepository>(),
  resolveAuthUser: async () => ({ email: 'user@example.com', role: 'user', permissions: state.permissions }),
}));
vi.mock('./design-repository', () => {
  const run = async () => { state.calls++; return []; };
  return { listDesigns: run, createDesign: run, updateDesign: run, deleteDesign: run,
    listPresets: run, createPreset: run, updatePreset: run, deletePreset: run };
});

const design = {
  name: 'test', paper: 'A4', paper_width_mm: 210, paper_height_mm: 297,
  label_width_mm: 10, label_height_mm: 10, cols: 1, rows: 1,
  gap_x_mm: 0, gap_y_mm: 0, margin_top_mm: 0, margin_left_mm: 0, is_audit_sheet: false,
  settings: { symbology: 'CODE128', barcode_height: 'medium', font_size: 'medium', qty_mode: 'single', media_tracking: 'continuous', skip_count: 0, show_screen_border: false, zoom: 1 },
} as const;
const preset = { name: 'test', label_layout: '{}' };
const operations = [
  ['design:read', () => getPageDesigns()],
  ['design:create', () => createPageDesign(design)],
  ['design:update', () => updatePageDesign(1, design)],
  ['design:delete', () => deletePageDesign(1)],
  ['preset:read', () => getLabelLayoutPresets()],
  ['preset:create', () => createLabelLayoutPreset(preset)],
  ['preset:update', () => updateLabelLayoutPreset(1, preset)],
  ['preset:delete', () => deleteLabelLayoutPreset(1)],
] as const;

beforeEach(() => { state.permissions = []; state.calls = 0; });

describe('barcode page permissions', () => {
  it.each(operations)('%s requires both the page and action grants', async (permission, call) => {
    state.permissions = [permission];
    expect(await call()).toMatchObject({ ok: false, status: 403 });
    state.permissions = [BARCODE_PAGE_GRANT];
    expect(await call()).toMatchObject({ ok: false, status: 403 });
    expect(state.calls).toBe(0);
    state.permissions = [BARCODE_PAGE_GRANT, permission];
    expect(await call()).toMatchObject({ ok: true });
    expect(state.calls).toBe(1);
  });

  it('keeps cloud queue available with the page grant alone', async () => {
    const first = vi.fn(async () => null);
    const bindings = { DB: { prepare: () => ({ bind: () => ({ first }) }) } } as unknown as WorkerBindings;
    const request = new Request('https://warehouse.example/_warehouse/barcode-queue-sync');
    state.permissions = ['design:read'];
    expect((await handleBarcodeQueueSync(request, bindings)).status).toBe(403);
    expect(first).not.toHaveBeenCalled();
    state.permissions = [BARCODE_PAGE_GRANT];
    expect((await handleBarcodeQueueSync(request, bindings)).status).toBe(200);
    expect(first).toHaveBeenCalledOnce();
  });

  it('registers each resource once, with page activation as an existing grant', () => {
    const resources = PERMISSION_PAGES.flatMap((page) => [...page.resources]);
    const activations = PERMISSION_PAGES.flatMap((page) => 'activation' in page ? [page.activation] : []);
    const barcode = PERMISSION_PAGES.find((page) => page.id === 'barcode');
    expect(new Set(resources).size).toBe(resources.length);
    expect(activations.every((grant) => ALL_PERMISSIONS.includes(grant))).toBe(true);
    expect(barcode).toMatchObject({ activation: BARCODE_PAGE_GRANT });
    expect(barcode?.resources).toEqual(expect.arrayContaining(['label_print_manual', 'design', 'preset']));
  });
  it('rejects unknown media tracking values at the API seam', async () => {
    state.permissions = [BARCODE_PAGE_GRANT, 'design:create'];
    const invalid = {
      ...design,
      settings: { ...design.settings, media_tracking: 'invalid' },
    } as unknown as Parameters<typeof createPageDesign>[0];
    expect(await createPageDesign(invalid)).toMatchObject({ ok: false, status: 400 });
    expect(state.calls).toBe(0);
  });
});

