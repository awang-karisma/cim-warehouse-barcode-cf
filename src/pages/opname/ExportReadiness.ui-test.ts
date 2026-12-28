// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createComponent } from 'solid-js';
import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library';

const state = vi.hoisted(() => ({
  readiness: vi.fn(),
  exportHistory: vi.fn(),
  replacementHistory: vi.fn(),
  preview: vi.fn(),
  replace: vi.fn(),
  parse: vi.fn(),
}));

vi.mock('~/i18n', () => ({ useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key} ${JSON.stringify(params)}` : key, locale: () => 'en' }) }));
vi.mock('~/lib/stock-functions', () => ({
  getStockExportReadiness: state.readiness,
  getStockExportHistory: state.exportHistory,
  getStockSessionReplacementHistory: state.replacementHistory,
  previewStockSessionReplacement: state.preview,
  replaceStockSessionFromForm: state.replace,
  issueStockOpnameForm: vi.fn(),
  getStockExportRows: vi.fn(),
  getStockReconciliationReport: vi.fn(),
  recordStockExport: vi.fn(),
  recordStockReconciliationReport: vi.fn(),
  setStockReferenceReuse: vi.fn(),
}));
vi.mock('~/lib/opname-form', () => ({ parseStokOpnameFormWorkbook: state.parse, buildStokOpnameFormWorkbookBlob: vi.fn() }));

import { ExportReadiness } from './ExportReadiness';

const session = { id: 7, status: 'verified', revision: 3, verified_revision: 3, warehouse_name: 'WH', snapshot_at: '2026-01-01', snapshot_nonce: 'nonce-3' };
const form = { companyName: 'WH', sessionDate: '2026-01-01', identity: { sessionId: '7', revision: 3, itemCodes: ['001'], signature: 'sig', snapshotNonce: 'nonce-3' }, rows: [] };
const value = (resultQty: string, status: string, keterangan: string | null) => ({ itemCode: '001', itemName: 'Item', unit: 'pcs', expectedQty: '10', physicalQty: '13', trackingType: 'none', tracking: [], expiration: [], notes: null, resultQty, status, keterangan });
const preview = {
  sessionId: 7, revision: 3, changedCount: 1, rowsHash: 'hash', previousAccurateDownloads: 2, warning: 'server warning',
  before: [{ ...value('11', 'TIDAK SESUAI', null), movements: [{ direction: 'receipt', reference: 'SJ', quantity: '2' }] }],
  after: [value('13', 'SESUAI', 'Diterima')],
};

function mount(permissions: { canExport: boolean; canReplace: boolean; canReadReadiness: boolean }, onRefresh = vi.fn(async () => {})) {
  render(() => createComponent(ExportReadiness, {
    session: session as never, lines: [], canWrite: false, ...permissions, onRefresh, selectedLineId: null, onData: () => {}, itemTarget: undefined,
  }));
  return onRefresh;
}

async function upload() {
  const input = await waitFor(() => {
    const element = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!element) throw new Error('file input not rendered yet');
    return element;
  });
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'renamed.xlsx')] });
  fireEvent.change(input);
}

beforeEach(() => {
  state.readiness.mockReset().mockResolvedValue({ ok: true, data: { revision: 3, verified_revision: 3, snapshot_nonce: 'nonce-3', ready: true, lines: [] } });
  state.exportHistory.mockReset().mockResolvedValue({ ok: true, data: [] });
  state.replacementHistory.mockReset().mockResolvedValue({ ok: true, data: [] });
  state.preview.mockReset().mockResolvedValue({ ok: true, data: preview });
  state.replace.mockReset().mockResolvedValue({ ok: true, data: { ...preview, toRevision: 4 } });
  state.parse.mockReset().mockResolvedValue(form);
});
afterEach(() => cleanup());

describe('Session Replacement dialog', () => {
  it('offers Replace from Form with opname:replace alone, without loading export readiness', async () => {
    mount({ canExport: false, canReplace: true, canReadReadiness: false });
    await waitFor(() => expect(screen.getByText('localCount.replaceFromForm')).toBeInTheDocument());
    expect(state.readiness).not.toHaveBeenCalled();
    expect(screen.queryByText('localCount.downloadAccurate')).toBeNull();
  });

  it('hides Replace from Form without opname:replace', async () => {
    mount({ canExport: true, canReplace: false, canReadReadiness: true });
    await waitFor(() => expect(screen.getByText('localCount.downloadAccurate')).toBeInTheDocument());
    expect(screen.queryByText('localCount.replaceFromForm')).toBeNull();
  });

  it('shows before/after values, warnings and prior downloads, and requires the typed session ID', async () => {
    const onRefresh = mount({ canExport: false, canReplace: true, canReadReadiness: false });
    await upload();
    await waitFor(() => expect(screen.getByText('localCount.replaceTitle')).toBeInTheDocument());
    expect(screen.getByText('localCount.replaceWarning')).toBeInTheDocument();
    expect(screen.getByText('localCount.replacePriorDownloads {"count":2}')).toBeInTheDocument();
    expect(screen.getByText('localCount.replaceMovementsRetained {"count":1}')).toBeInTheDocument();
    expect(screen.getByText('11 pcs')).toBeInTheDocument();
    expect(screen.getByText('13 pcs')).toBeInTheDocument();
    expect(screen.getByText('TIDAK SESUAI')).toBeInTheDocument();
    expect(screen.getByText('Diterima')).toBeInTheDocument();
    const confirm = screen.getByText('localCount.replaceConfirm').closest('button')!;
    expect(confirm).toBeDisabled();
    const field = screen.getByLabelText('localCount.replaceTypeSessionId {"id":7}');
    fireEvent.input(field, { target: { value: '8' } });
    expect(confirm).toBeDisabled();
    fireEvent.input(field, { target: { value: '7' } });
    await waitFor(() => expect(confirm).not.toBeDisabled());
    fireEvent.click(confirm);
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith(7, form, { typedSessionId: '7', revision: 3, nonce: 'nonce-3', rowsHash: 'hash' }));
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
    expect(screen.getByText('localCount.replaceDone {"revision":4}')).toBeInTheDocument();
  });

  it('lists every rejected row with its Excel row and code and leaves the result untouched', async () => {
    state.preview.mockResolvedValue({ ok: false, status: 400, message: 'Session replacement form is invalid', details: [{ row: 5, code: '002', message: 'Every row must be marked SESUAI' }, { code: '003', message: 'Item is missing from form' }] });
    mount({ canExport: true, canReplace: true, canReadReadiness: true });
    await upload();
    await waitFor(() => expect(screen.getByText('localCount.replaceInvalidTitle')).toBeInTheDocument());
    expect(screen.getByText('localCount.replaceRowError {"row":5,"code":"002","message":"Every row must be marked SESUAI"}')).toBeInTheDocument();
    expect(screen.getByText('localCount.replaceCodeError {"code":"003","message":"Item is missing from form"}')).toBeInTheDocument();
    expect(state.replace).not.toHaveBeenCalled();
  });

  it('reports an unreadable workbook without calling the server', async () => {
    state.parse.mockRejectedValue(new Error('Identity sheet is incomplete'));
    mount({ canExport: false, canReplace: true, canReadReadiness: false });
    await upload();
    await waitFor(() => expect(screen.getByText('localCount.replaceUnreadable {"message":"Identity sheet is incomplete"}')).toBeInTheDocument());
    expect(state.preview).not.toHaveBeenCalled();
  });
});
