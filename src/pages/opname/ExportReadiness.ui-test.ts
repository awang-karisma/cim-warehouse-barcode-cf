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
  issue: vi.fn(),
  build: vi.fn(),
  locale: 'en',
}));

vi.mock('~/i18n', () => ({ useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key} ${JSON.stringify(params)}` : key, locale: () => state.locale }) }));
vi.mock('~/lib/stock-functions', () => ({
  getStockExportReadiness: state.readiness,
  getStockExportHistory: state.exportHistory,
  getStockSessionReplacementHistory: state.replacementHistory,
  previewStockSessionReplacement: state.preview,
  replaceStockSessionFromForm: state.replace,
  issueStockOpnameForm: state.issue,
  getStockExportRows: vi.fn(),
  getStockReconciliationReport: vi.fn(),
  recordStockExport: vi.fn(),
  recordStockReconciliationReport: vi.fn(),
  setStockReferenceReuse: vi.fn(),
}));
vi.mock('~/lib/opname-form', () => ({ parseStokOpnameFormWorkbook: state.parse, buildStokOpnameFormWorkbookBlob: state.build }));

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
  state.issue.mockReset();
  state.build.mockReset().mockResolvedValue(new Blob(['x']));
  state.locale = 'en';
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

describe('Stok Opname Form download', () => {
  it('renders the rows the server built for the pinned revision', async () => {
    const issued = { ...form, filename: 'stok-opname-7-revision-3.xlsx', brands: [{ itemCode: '001', brand: 'Merek A' }], rows: [{ no: 1, itemName: 'Item', itemCode: '001', quantity: '10', unit: 'pcs', physicalQty: '10', status: 'SESUAI', keterangan: '3 dari PT. A' }] };
    state.issue.mockResolvedValue({ ok: true, data: issued });
    const createObjectURL = vi.fn(() => 'blob:form');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    mount({ canExport: true, canReplace: false, canReadReadiness: true });
    const button = await waitFor(() => screen.getByText('localCount.downloadStockOpnameForm').closest('button')!);
    fireEvent.click(button);
    await waitFor(() => expect(state.build).toHaveBeenCalledWith(issued));
    expect(state.issue).toHaveBeenCalledWith(7, 3, 'nonce-3');
    expect(click).toHaveBeenCalled();
    await waitFor(() => expect(state.exportHistory).toHaveBeenCalledTimes(2));
    click.mockRestore();
  });

  it('shows a stale-form rejection and builds nothing', async () => {
    state.issue.mockResolvedValue({ ok: false, status: 409, message: 'Stok Opname Form is unavailable or the verified snapshot changed; refresh and review it' });
    mount({ canExport: true, canReplace: false, canReadReadiness: true });
    const button = await waitFor(() => screen.getByText('localCount.downloadStockOpnameForm').closest('button')!);
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('verified snapshot changed'));
    expect(state.build).not.toHaveBeenCalled();
  });
});

describe('selected item review', () => {
  const line = { id: 41, item_code: '001', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', expected_qty: '10', counted_qty: '13', proposed_reconciled_qty: '11', variance: '1', tracking_entries: [], pending_issues: [], accepted_result: null };
  const readiness = { revision: 3, verified_revision: 3, snapshot_nonce: 'nonce-3', ready: false, lines: [{
    line_id: 41, item_code: '001', item_name: 'Item', reference_total: null, reference_confirmed: false, allocations: [], confirmed_by: null, confirmed_at: null,
    blockers: ['Unresolved difference 1 pcs: check the count and pending movements or correct the Stok Opname Form', 'Check incoming identifier A against the physical count: IN-1'],
    warnings: ['New identifier: A'],
  }] };

  it.each([
    ['en', ['Unresolved difference 1 pcs: check the count and pending movements or correct the Stok Opname Form', 'Check incoming identifier A against the physical count: IN-1'], 'New identifier: A'],
    ['id', ['Selisih 1 pcs belum diselesaikan: periksa hitungan dan pergerakan tertunda atau perbaiki Formulir Stok Opname', 'Periksa nomor masuk A terhadap hitungan fisik: IN-1'], 'Nomor baru: A'],
  ])('shows blockers, warnings and remaining difference in %s', async (locale, blockers, warning) => {
    state.locale = locale;
    state.readiness.mockResolvedValue({ ok: true, data: readiness });
    render(() => createComponent(ExportReadiness, {
      session: session as never, lines: [line] as never, canWrite: false, canExport: true, canReplace: false, canReadReadiness: true,
      onRefresh: vi.fn(async () => {}), selectedLineId: 41, onData: () => {}, itemTarget: document.body,
    }));
    for (const blocker of blockers) await waitFor(() => expect(screen.getByText(`localCount.readinessBlocker: ${blocker}`)).toBeInTheDocument());
    expect(screen.getByText(warning)).toBeInTheDocument();
    expect(screen.getByText(/localCount\.reconciledQuantity: 11/)).toBeInTheDocument();
  });
});

describe('Tracking Reference suggestion', () => {
  it('records a suggestion only when the lock owner chooses it', async () => {
    const suggestion = { reference: 'SJ-1', direction: 'dispatch', entries: [{ identifier: 'B', quantity: '2', expiration_date: null }] };
    state.readiness.mockResolvedValue({ ok: true, data: { revision: 3, verified_revision: null, snapshot_nonce: 'nonce-3', ready: false, lines: [{
      line_id: 41, item_code: '001', item_name: 'Item', reference_total: '10', reference_confirmed: false, allocations: [], confirmed_by: null, confirmed_at: null,
      blockers: ['Dispatch identifiers incomplete: SJ-1'], warnings: ['Suggested from the Tracking Reference: B × 2. Record these outgoing units on SJ-1 to confirm'], suggestions: [suggestion],
    }] } });
    const line = { id: 41, item_code: '001', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', expected_qty: '10', counted_qty: '8', tracking_entries: [], pending_issues: [] };
    const onApplySuggestion = vi.fn(async () => true);
    render(() => createComponent(ExportReadiness, {
      session: { ...session, status: 'active', verified_revision: null, is_lock_owner: true } as never, lines: [line] as never, canWrite: true, canExport: false, canReplace: false, canReadReadiness: true,
      onRefresh: vi.fn(async () => {}), selectedLineId: 41, onData: () => {}, itemTarget: document.body, onApplySuggestion,
    }));
    const button = await waitFor(() => screen.getByText('localCount.applySuggestion {"reference":"SJ-1"}').closest('button')!);
    expect(onApplySuggestion).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(onApplySuggestion).toHaveBeenCalledWith(line, suggestion));
  });
});
