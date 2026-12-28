// @vitest-environment jsdom
import { createComponent, flush } from 'solid-js';
import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PresetConfig } from '~/types';

const state = vi.hoisted(() => ({
  permissions: new Set<string>(),
  sent: [] as string[],
  queue: {
    readSelectedCopies: vi.fn(),
    queueSummary: vi.fn(),
    setSkipCount: vi.fn(),
  },
}));

vi.mock('~/i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: () => 'en' }) }));
vi.mock('~/auth', () => ({ useAuth: () => ({ hasPermission: (permission: string) => state.permissions.has(permission) }) }));
vi.mock('~/lib/print-helper', () => ({
  createPrintHelperClient: () => ({
    status: async () => ({ version: '0.1.0', printer: 'KASSEN E4602', ready: true, busy: false }),
    printZpl: async (zpl: string) => { state.sent.push(zpl); return { ok: true, printer: 'KASSEN E4602' }; },
  }),
}));
vi.mock('~/pages/barcode/PresetStatus', () => ({ PresetStatus: () => null }));
vi.mock('~/stores/barcodeWorkspace', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/stores/barcodeWorkspace')>();
  const design = (key: string) => {
    const config = (actual.PRESETS as Record<string, PresetConfig>)[key];
    return config && { config, layout: actual.createDefaultLayout(config.labelWidthMM, config.labelHeightMM), settings: { ...actual.DEFAULT_BARCODE_PRESET_SETTINGS, skip_count: 7 } };
  };
  return {
    ...actual,
    PRESETS: { ...actual.PRESETS, 'too-wide': { ...actual.PRESETS['tj-108'], name: 'Too wide', cols: 6 } },
    useBarcodeWorkspace: () => ({
      ...state.queue,
      presetKey: () => 'tj-108',
      temporaryPreset: () => false,
      getEffectiveConfig: () => actual.PRESETS['tj-108'],
      isSaving: () => false,
      serverDesigns: () => [],
      serverDesignsError: () => null,
      selectPreset: vi.fn(),
      openDraft: vi.fn(),
      setDesignToDelete: vi.fn(),
      presetDesign: (key: string) => key === 'too-wide' ? { ...design('tj-108')!, config: { ...actual.PRESETS['tj-108'], cols: 6 } } : design(key),
    }),
  };
});

import { PresetsTab } from '~/pages/barcode/PresetsTab';

const renderPresets = () => render(() => createComponent(PresetsTab, { onGoToDesigner: () => {} }));
const testPrintButton = (name: string) => screen.getByRole('button', { name: `barcode.testPrint: ${name}` });

beforeEach(() => {
  state.permissions = new Set(['design:update']);
  state.sent = [];
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  vi.stubGlobal('print', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  document.body.className = '';
  document.querySelectorAll('.test-print-root').forEach((node) => node.remove());
});

it('hides Test Print without design:create or design:update', () => {
  state.permissions = new Set(['design:read']);
  renderPresets();
  expect(screen.queryByRole('button', { name: /barcode\.testPrint/ })).toBeNull();
});

it('offers Test Print on built-in presets to preset editors, disabled when the grid does not fit', () => {
  state.permissions = new Set(['design:create']);
  renderPresets();
  expect(testPrintButton('Tom & Jerry No. 108')).not.toBeDisabled();
  expect(testPrintButton('Too wide')).toBeDisabled();
});

it('validates the count and prints every Slot of each sheet in the browser without touching the Print Queue', async () => {
  renderPresets();
  fireEvent.click(testPrintButton('Tom & Jerry No. 108'));
  const count = await screen.findByRole('spinbutton');
  expect(count).toHaveValue(1);
  const browser = screen.getByRole('button', { name: 'barcode.testPrintBrowser' });
  for (const value of ['0', '11', '1.5']) {
    fireEvent.input(count, { target: { value } });
    await flush();
    expect(browser).toBeDisabled();
  }
  fireEvent.input(count, { target: { value: '2' } });
  await flush();
  fireEvent.click(screen.getByLabelText(/barcode\.testPrintAlignment/));
  await flush();
  fireEvent.click(browser);
  await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
  expect(document.body).toHaveClass('test-print-active');
  const root = document.querySelector('.test-print-root')!;
  expect(root).toHaveAttribute('data-test-print-kind', 'alignment');
  expect(root.querySelectorAll('.print-sheet')).toHaveLength(2);
  // tj-108 is 5 × 13 Slots; Skipped Slots (7 here) are ignored.
  expect(root.querySelectorAll('[data-test-print-slot]')).toHaveLength(130);
  expect(document.getElementById('test-print-page-css')?.textContent).toContain('size: 210mm 297mm');
  window.dispatchEvent(new Event('afterprint'));
  await flush();
  expect(document.body).not.toHaveClass('test-print-active');
  expect(document.querySelector('.test-print-root')).toBeNull();
  expect(state.queue.readSelectedCopies).not.toHaveBeenCalled();
  expect(state.queue.queueSummary).not.toHaveBeenCalled();
  expect(state.queue.setSkipCount).not.toHaveBeenCalled();
});

it('renders the Layout Test with the sample in every Slot', async () => {
  renderPresets();
  fireEvent.click(testPrintButton('Continuous Thermal 50x30mm'));
  fireEvent.input(await screen.findByRole('spinbutton'), { target: { value: '2' } });
  await flush();
  fireEvent.click(screen.getByRole('button', { name: 'barcode.testPrintBrowser' }));
  await flush();
  const root = document.querySelector('.test-print-root')!;
  expect(root).toHaveAttribute('data-test-print-kind', 'layout');
  expect(root.querySelectorAll('.print-sheet')).toHaveLength(2);
  expect(root.querySelectorAll('.barcode-label')).toHaveLength(2);
  expect(root).toHaveTextContent('WH-01028');
  expect(root).toHaveTextContent('barcode.proofItemName');
});

it('prints a Label Roll through the Helper with one ZPL job per row', async () => {
  renderPresets();
  fireEvent.click(testPrintButton('Continuous Thermal 50x30mm'));
  fireEvent.input(await screen.findByRole('spinbutton'), { target: { value: '3' } });
  await flush();
  fireEvent.click(screen.getByRole('button', { name: 'barcode.helperPrint' }));
  await screen.findByText('barcode.helperSuccess');
  await waitFor(() => expect(state.sent).toHaveLength(1));
  expect(state.sent[0].match(/\^XA/g)).toHaveLength(3);
  expect(state.sent[0]).toContain('^FD5901234123457^FS');
  expect(state.queue.readSelectedCopies).not.toHaveBeenCalled();
});
