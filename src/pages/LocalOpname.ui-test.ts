// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createComponent, createSignal, flush } from 'solid-js';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library';
import type { CountingStep as CountingStepComponent } from './opname/CountingStep';
import type { TrackingStep as TrackingStepComponent } from './opname/TrackingStep';
import type { ReferenceReview as ReferenceReviewComponent } from './opname/ReferenceReview';
import ConsoleLanding from '~/routes/index';

const state = vi.hoisted(() => ({
  permissions: new Set(['opname:read', 'opname:write', 'opname:review']),
  creator: 'OWNER@example.com',
  email: 'owner@example.com',
  lockOwner: false,
  status: 'active' as 'active' | 'submitted' | 'verified' | 'completed',
  lines: [] as Array<{ id: number; item_code: string; item_name: string; unit: string; tracking_type: 'unknown' | 'lot'; counted_qty: string; expected_qty: string; variance: string; tracking_entries: Array<{ identifier: string; quantity: string }>; pending_issues: Array<{ reference: string; quantity: string; approved_by: string; approved_at: string }> }>,
  remove: vi.fn(),
  submit: vi.fn(),
  reconcile: vi.fn(),
  replaceTracking: vi.fn(),
  verify: vi.fn(),
  returnSession: vi.fn(),
  reference: vi.fn(),
  readiness: vi.fn(),
  exportHistory: vi.fn(),
  replacementHistory: vi.fn(async () => ({ ok: true, data: [] })),
  exportRows: vi.fn(),
  recordExport: vi.fn(),
  report: vi.fn(),
  recordReport: vi.fn(),
  referenceReuse: vi.fn(),
  navigate: vi.fn(),
  toastError: vi.fn(),
  scan: vi.fn(),
  record: vi.fn(),
}));

vi.mock('@solidjs/router', () => ({ useNavigate: () => state.navigate }));
vi.mock('~/auth', () => ({
  useAuth: () => ({
    user: () => ({ email: state.email }),
    hasPermission: (permission: string) => state.permissions.has(permission),
    hasAnyPermission: (...permissions: string[]) => permissions.some((permission) => state.permissions.has(permission)),
  }),
}));
vi.mock('~/i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: () => 'en' }) }));
vi.mock('~/stores/barcodeWorkspace', () => ({ useBarcodeWorkspace: () => ({ queueSummary: () => ({ rowCount: 0 }) }) }));
vi.mock('~/components/ui/toast', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: state.toastError, info: vi.fn() } }));
vi.mock('~/lib/stock-functions', () => ({
  listStockSessions: vi.fn(async () => ({ ok: true, data: { items: [], has_more: false } })),
  getStockSession: vi.fn(async (id: number) => ({ ok: true, data: { id, warehouse_name: id === 1 ? 'Warehouse' : 'Warehouse 2', status: state.status, created_by: state.creator, locked_by: 'Other', is_lock_owner: state.lockOwner, can_review: true, revision: 1, source_filename: 'stock.xlsx', lines: state.lines } })),
  getStockReconciliationSession: state.reconcile,
  submitStockSession: state.submit,
  verifyStockSession: state.verify,
  returnStockSession: state.returnSession,
  replaceStockTrackingEntries: state.replaceTracking,
  scanStockSession: state.scan,
  recordStockTracking: state.record,
  getStockReferenceReview: state.reference,
  getStockExportReadiness: state.readiness,
  getStockExportHistory: state.exportHistory,
  getStockSessionReplacementHistory: state.replacementHistory,
  getStockExportRows: state.exportRows,
  getStockReconciliationReport: state.report,
  recordStockExport: state.recordExport,
  recordStockReconciliationReport: state.recordReport,
  setStockReferenceReuse: state.referenceReuse,
  deleteStockSession: state.remove,
}));
vi.mock('./opname/SessionStep', () => ({
  SessionStep: (props: { onSelectSession: (id: number) => void }) => {
    const container = document.createElement('div');
    for (const id of [1, 2]) {
      const button = document.createElement('button');
      button.textContent = id === 1 ? 'Open session' : 'Open session 2';
      button.addEventListener('click', () => props.onSelectSession(id));
      container.appendChild(button);
    }
    return container;
  },
}));
vi.mock('./opname/TrackingStep', () => ({ TrackingStep: (props: { onSubmit: () => void; onVerify: () => void; onReturn: (edit: boolean) => void; onSaveTrackingEntries: (line: typeof state.lines[number], entries: { identifier: string; quantity: string }[], expected: []) => void }) => {
  const container = document.createElement('div');
  const submit = document.createElement('button'); submit.textContent = 'Trigger submit'; submit.addEventListener('click', () => props.onSubmit());
  const verify = document.createElement('button'); verify.textContent = 'Trigger verify'; verify.addEventListener('click', () => props.onVerify());
  const returned = document.createElement('button'); returned.textContent = 'Trigger return'; returned.addEventListener('click', () => props.onReturn(false));
  const save = document.createElement('button'); save.textContent = 'Save lot'; save.addEventListener('click', () => props.onSaveTrackingEntries(state.lines[0], [{ identifier: 'LOT-1', quantity: '1' }], []));
  container.appendChild(save);
  container.appendChild(submit); container.appendChild(verify); container.appendChild(returned);
  return container;
} }));
vi.mock('./opname/ReferenceReview', () => ({ ReferenceReview: () => null }));

import { LocalOpname } from './LocalOpname';

async function openSession() {
  render(() => createComponent(LocalOpname, {}));
  fireEvent.click(screen.getByText('Open session'));
  await waitFor(() => expect(screen.getByText('Warehouse')).toBeInTheDocument());
}

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
  state.permissions = new Set(['opname:read', 'opname:write', 'opname:review']);
  state.creator = 'OWNER@example.com';
  state.email = 'owner@example.com';
  state.lockOwner = false;
  state.status = 'active';
  state.lines = [];
  state.navigate.mockReset();
  state.toastError.mockReset();
  state.remove.mockReset().mockResolvedValue({ ok: true, data: undefined });
  state.submit.mockReset();
  state.verify.mockReset();
  state.returnSession.mockReset();
  state.replaceTracking.mockReset();
  state.scan.mockReset();
  state.record.mockReset();
  state.reconcile.mockReset().mockImplementation(async (id: number) => ({ ok: true, data: { id, warehouse_name: id === 1 ? 'Warehouse' : 'Warehouse 2', status: state.status, created_by: state.creator, locked_by: 'Other', is_lock_owner: state.lockOwner, can_review: true, revision: 1, snapshot_nonce: 'nonce-1', source_filename: 'stock.xlsx', lines: state.lines } }));
  state.reference.mockReset();
  state.readiness.mockReset().mockResolvedValue({ ok: true, data: { revision: 1, verified_revision: null, snapshot_nonce: 'nonce-1', ready: false, lines: [] } });
  state.exportHistory.mockReset().mockResolvedValue({ ok: true, data: [] });
  state.exportRows.mockReset();
  state.recordExport.mockReset();
  state.report.mockReset();
  state.recordReport.mockReset();
  state.referenceReuse.mockReset();
});
afterEach(cleanup);

describe('lifecycle concurrency', () => {
  it('saves ordinary tracking and returns without a reason over the JSON-only transport', async () => {
    state.lockOwner = true;
    state.lines = [{ id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'PCS', tracking_type: 'lot', counted_qty: '1', expected_qty: '1', variance: '0', tracking_entries: [], pending_issues: [] }];
    const requireJson = (args: unknown[]) => {
      if (args.includes(undefined)) throw new Error('Undefined positional argument');
    };
    state.replaceTracking.mockImplementation((...args) => {
      requireJson(args);
      return { ok: true, data: { ...state.lines[0], tracking_entries: args[3] } };
    });
    await openSession();
    fireEvent.click(within(screen.getByRole('navigation')).getByText('localCount.step3Title'));
    fireEvent.click(await screen.findByText('Save lot'));
    await waitFor(() => expect(state.replaceTracking).toHaveBeenCalledOnce());
    expect(state.toastError).not.toHaveBeenCalled();
    cleanup();
    state.status = 'submitted';
    state.returnSession.mockImplementation((...args) => {
      requireJson(args);
      state.status = 'active';
      return { ok: true, data: { session: { id: 1, warehouse_name: 'Warehouse', created_by: state.creator, status: 'active', revision: 2, lines: state.lines } } };
    });
    await openSession();
    fireEvent.click(await screen.findByText('Trigger return'));
    await waitFor(() => expect(state.returnSession).toHaveBeenCalledOnce());
    expect(state.toastError).not.toHaveBeenCalled();
  });
  it('downloads the generated workbook only after recording its verified snapshot', async () => {
    state.status = 'verified';
    state.permissions.add('opname:export');
    state.readiness.mockResolvedValue({ ok: true, data: { revision: 1, verified_revision: 1, snapshot_nonce: 'nonce-1', ready: true, lines: [] } });
    state.exportRows.mockResolvedValue({ ok: true, data: { filename: 'accurate.xlsx', rows: [['Item', '001', 'PCS', '0', 'TIDAK', '', '', '']] } });
    state.recordExport.mockResolvedValue({ ok: true, data: true });
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:workbook');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      await openSession();
      fireEvent.click(await screen.findByText('localCount.downloadAccurate'));
      await waitFor(() => expect(click).toHaveBeenCalledOnce());
      expect(state.exportRows).toHaveBeenCalledWith(1, 1, 'nonce-1');
      expect(state.recordExport).toHaveBeenCalledWith(1, 1, 'nonce-1');
      expect(state.recordExport.mock.invocationCallOrder[0]).toBeLessThan(click.mock.invocationCallOrder[0]);
      expect(createUrl).toHaveBeenCalledWith(expect.any(Blob));
    } finally { createUrl.mockRestore(); revokeUrl.mockRestore(); click.mockRestore(); }
  });
  it('downloads a reconciliation report even when Accurate Import is blocked', async () => {
    state.status = 'verified';
    state.permissions.add('opname:export');
    state.readiness.mockResolvedValue({ ok: true, data: { revision: 1, verified_revision: 1, snapshot_nonce: 'nonce-1', ready: false, lines: [] } });
    state.report.mockResolvedValue({ ok: true, data: { filename: 'reconciliation.xlsx', revision: 1, snapshot_nonce: 'nonce-1', metadata: { warehouse_name: 'Warehouse', cutoff: '2026-01-01', source_filename: 'stock.xlsx', revision: 1, verified_by: 'reviewer', verified_at: '2026-01-01' }, rows: [] } });
    state.recordReport.mockResolvedValue({ ok: true, data: true });
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:report');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      await openSession();
      fireEvent.click(within(screen.getByRole('navigation')).getByText('localCount.step3Title'));
      expect(screen.getByText('localCount.downloadAccurate')).toBeDisabled();
      fireEvent.click(await screen.findByText('localCount.downloadReconciliationReport'));
      await waitFor(() => expect(click).toHaveBeenCalledOnce());
      expect(state.report).toHaveBeenCalledWith(1, 1, 'nonce-1');
      expect(state.recordReport).toHaveBeenCalledWith(1, 1, 'nonce-1');
      expect(state.recordReport.mock.invocationCallOrder[0]).toBeLessThan(click.mock.invocationCallOrder[0]);
    } finally { createUrl.mockRestore(); revokeUrl.mockRestore(); click.mockRestore(); }
  });
  it('shows itemized tracking blockers separately from verification', async () => {
    state.status = 'verified';
    state.lines = [{ id: 11, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'unknown', counted_qty: '1', expected_qty: '1', variance: '0', tracking_entries: [], pending_issues: [] }];
    state.readiness.mockResolvedValue({ ok: true, data: { revision: 1, verified_revision: 1, ready: false, lines: [{ line_id: 11, item_code: 'ITEM', item_name: 'Item', reference_total: null, reference_confirmed: false, allocations: [], blockers: ['Tracking Type is unclassified'], warnings: [] }] } });
    await openSession();
    expect(await screen.findByText('localCount.verifiedTrackingIncomplete')).toBeInTheDocument();
    expect(screen.getByText(/Tracking Type is unclassified/)).toBeInTheDocument();
  });
  it('confirms reference reuse and its unit only in an editable locked session', async () => {
    state.lockOwner = true;
    state.lines = [{ id: 11, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', counted_qty: '1', expected_qty: '1', variance: '0', tracking_entries: [], pending_issues: [] }];
    const line = { line_id: 11, item_code: 'ITEM', item_name: 'Item', reference_total: '1', reference_confirmed: false, allocations: [], blockers: ['Physical identifiers do not cover Physical Quantity'], warnings: [] };
    const confirmed = { ok: true, data: { revision: 1, verified_revision: null, snapshot_nonce: 'nonce-1', ready: false, lines: [{ ...line, reference_confirmed: true, confirmed_by: 'owner@example.com', blockers: [], allocations: [{ identifier: 'LOT-1', quantity: '1', provenance: 'reference' }] }] } };
    state.readiness.mockResolvedValueOnce({ ok: true, data: { revision: 1, verified_revision: null, snapshot_nonce: 'nonce-1', ready: false, lines: [line] } }).mockResolvedValue(confirmed);
    state.referenceReuse.mockResolvedValue(confirmed);
    await openSession();
    fireEvent.click(within(screen.getByRole('navigation')).getByText('localCount.step3Title'));
    fireEvent.click(await screen.findByText('localCount.confirmReferenceUnit'));
    await screen.findByText('localCount.referenceConfirmed');
    expect(state.referenceReuse).toHaveBeenCalledWith(1, 11, '', true, 'pcs', 'nonce-1');
    expect(screen.getByText(/LOT-1/)).toBeInTheDocument();
  });
  it('refreshes changed evidence after a conflict without repeating the decision', async () => {
    state.lockOwner = true;
    state.lines = [{ id: 11, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', counted_qty: '1', expected_qty: '1', variance: '0', tracking_entries: [], pending_issues: [] }];
    let nonce = 'nonce-1';
    state.reconcile.mockImplementation(async (id: number) => ({ ok: true, data: { id, warehouse_name: 'Warehouse', status: 'active', created_by: state.creator, locked_by: state.email, is_lock_owner: true, can_review: true, revision: 1, snapshot_nonce: nonce, source_filename: 'stock.xlsx', lines: state.lines } }));
    state.readiness.mockImplementation(async () => ({ ok: true, data: { revision: 1, verified_revision: null, snapshot_nonce: nonce, ready: false, lines: [{ line_id: 11, item_code: 'ITEM', item_name: 'Item', reference_total: '1', reference_confirmed: false, allocations: [], blockers: [], warnings: [] }] } }));
    state.referenceReuse.mockImplementation(async () => { nonce = 'nonce-2'; return { ok: false, status: 409, message: 'Session changed' }; });
    await openSession();
    fireEvent.click(within(screen.getByRole('navigation')).getByText('localCount.step3Title'));
    fireEvent.click(await screen.findByText('localCount.confirmReferenceUnit'));
    await screen.findByText('localCount.referenceEvidenceChanged');
    expect(state.referenceReuse).toHaveBeenCalledTimes(1);
    expect(state.referenceReuse).toHaveBeenCalledWith(1, 11, '', true, 'pcs', 'nonce-1');
    expect(state.reconcile.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
  it('disables confirmation when the displayed session and readiness have different snapshots', async () => {
    state.lockOwner = true;
    state.lines = [{ id: 11, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', counted_qty: '1', expected_qty: '1', variance: '0', tracking_entries: [], pending_issues: [] }];
    state.readiness.mockResolvedValue({ ok: true, data: { revision: 1, verified_revision: null, snapshot_nonce: 'nonce-2', ready: false, lines: [{ line_id: 11, item_code: 'ITEM', item_name: 'Item', reference_total: '1', reference_confirmed: false, allocations: [], blockers: [], warnings: [] }] } });
    await openSession();
    fireEvent.click(within(screen.getByRole('navigation')).getByText('localCount.step3Title'));
    const confirm = await screen.findByText('localCount.confirmReferenceUnit');
    expect(confirm).toBeDisabled();
    expect(screen.getByText('localCount.refreshReadiness')).toBeInTheDocument();
    expect(state.referenceReuse).not.toHaveBeenCalled();
  });
  it('submits the visible revision once and does not replace a newly selected session when it resolves', async () => {
    state.lockOwner = true;
    const { promise, resolve } = Promise.withResolvers<unknown>();
    state.submit.mockReturnValue(promise);
    await openSession();
    fireEvent.click(within(screen.getByRole('navigation')).getByText('localCount.step3Title'));
    await screen.findByText('Trigger submit');
    const readsBeforeSubmit = state.reconcile.mock.calls.length;
    fireEvent.click(screen.getByText('Trigger submit'));
    fireEvent.click(screen.getByText('Trigger submit'));
    expect(state.submit).toHaveBeenCalledTimes(1);
    expect(state.submit).toHaveBeenCalledWith(1, '', 1);
    expect(state.reconcile).toHaveBeenCalledTimes(readsBeforeSubmit);
    fireEvent.click(screen.getByText('localCount.step1Title'));
    fireEvent.click(await screen.findByText('Open session 2'));
    await screen.findByText('Warehouse 2');
    resolve({ ok: true, data: { id: 1, status: 'submitted', revision: 1 } });
    await promise;
    await Promise.resolve();
    await waitFor(() => expect(screen.getByText('Warehouse 2')).toBeInTheDocument());
    expect(screen.queryByText('Warehouse')).not.toBeInTheDocument();
  });
  it('prevents return and duplicate verification while verification is in flight', async () => {
    state.status = 'submitted';
    const { promise, resolve } = Promise.withResolvers<unknown>();
    state.verify.mockReturnValue(promise);
    await openSession();
    await screen.findByText('Trigger verify');
    fireEvent.click(screen.getByText('Trigger verify'));
    fireEvent.click(screen.getByText('Trigger verify'));
    fireEvent.click(screen.getByText('Trigger return'));
    expect(state.verify).toHaveBeenCalledTimes(1);
    expect(state.returnSession).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('localCount.step1Title'));
    fireEvent.click(await screen.findByText('Open session 2'));
    await screen.findByText('Warehouse 2');
    resolve({ ok: true, data: { id: 1, status: 'verified', revision: 1 } });
    await promise;
    await Promise.resolve();
    expect(screen.getByText('Warehouse 2')).toBeInTheDocument();
  });
});
describe('reference review isolation', () => {
  it('ignores a delayed response from the previous session', async () => {
    const { ReferenceReview } = await vi.importActual<{ ReferenceReview: typeof ReferenceReviewComponent }>('./opname/ReferenceReview');
    const first = Promise.withResolvers<unknown>();
    const second = Promise.withResolvers<unknown>();
    state.reference.mockImplementation((id: number) => id === 1 ? first.promise : second.promise);
    const [id, setId] = createSignal(1);
    const onIssues = vi.fn();
    render(() => createComponent(ReferenceReview, { get sessionId() { return id(); }, onIssues }));
    await waitFor(() => expect(state.reference).toHaveBeenCalledWith(1));
    setId(2);
    flush();
    await waitFor(() => expect(state.reference).toHaveBeenCalledWith(2));
    second.resolve({ ok: true, data: { comparisons: [], provenance: [] } });
    await waitFor(() => expect(onIssues).toHaveBeenCalledWith(2, new Set()));
    first.resolve({ ok: true, data: { comparisons: [{ itemCode: 'OLD', issues: ['mismatch'] }], provenance: [] } });
    await first.promise;
    await Promise.resolve();
    expect(onIssues).not.toHaveBeenCalledWith(1, new Set(['OLD']));
    expect(screen.queryByText('OLD')).not.toBeInTheDocument();
  });
});
describe('review and safe export', () => {
  it('submits incomplete counting but blocks an undrained queue', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const submit = vi.fn();
    const props = {
      session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false },
      lines: [{ id: 1, item_code: 'ZERO', item_name: 'Zero item', unit: 'pcs', tracking_type: 'unknown', counted_qty: null, expected_qty: '1', variance: null, tracking_entries: [], pending_issues: [] }],
      canWrite: true, canReview: false, canTakeOver: false, canExport: true, submitBlocked: true, referenceIssueCodes: new Set(), selectedLineId: null, onSubmit: submit,
    };
    render(() => createComponent(TrackingStep as never, props as never));
    expect(screen.queryByText('localCount.download')).not.toBeInTheDocument();
    expect(screen.getByText('localCount.submitForReview')).toBeDisabled();
    cleanup();
    props.submitBlocked = false;
    render(() => createComponent(TrackingStep as never, props as never));
    fireEvent.click(screen.getByText('localCount.submitForReview'));
    expect(submit).toHaveBeenCalledOnce();
  });
  it('shows authorized return actions and blocks verification only on unresolved quantities', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const returned = vi.fn().mockResolvedValue(true);
    const props = { session: { id: 1, status: 'submitted', is_lock_owner: false }, lines: [{ id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'unknown', counted_qty: null, expected_qty: '2', quantity_status: 'missing_count', tracking_entries: [], pending_issues: [] }], canWrite: false, canReview: true, canTakeOver: false, canExport: false, referenceIssueCodes: new Set(), selectedLineId: null, onReturn: returned };
    render(() => createComponent(TrackingStep as never, props as never));
    expect(screen.getByText('localCount.verifySession')).toBeDisabled();
    expect(screen.queryByText('localCount.returnAndEdit')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('localCount.returnForCorrection'));
    fireEvent.input(await screen.findByLabelText('localCount.returnReason'), { target: { value: 'Correct receipt' } });
    flush();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('common.confirm'));
    expect(returned).toHaveBeenCalledWith(false, 'Correct receipt', undefined);
  });
  it('does not display unsubmitted tracking drafts after the session freezes', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const [status, setStatus] = createSignal<'active' | 'submitted'>('active');
    const props = {
      get session() { return { id: 1, revision: 1, status: status(), is_lock_owner: true, blind_mode: false }; },
      lines: [{ id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', counted_qty: '1', expected_qty: '1', variance: '0', tracking_entries: [], pending_issues: [] }],
      canWrite: true, canReview: false, canTakeOver: false, canExport: false, submitBlocked: false, referenceIssueCodes: new Set(), selectedLineId: 1,
      onSaveTrackingEntries: vi.fn(), onValidationError: vi.fn(),
    };
    render(() => createComponent(TrackingStep as never, props as never));
    await waitFor(() => expect(screen.getByText('localCount.noIdentifiersYet')).toBeInTheDocument());
    fireEvent.input(screen.getByPlaceholderText('localCount.identifierPlaceholder'), { target: { value: 'DRAFT-1' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'localCount.addEntry' })[0]);
    flush();
    setStatus('submitted');
    flush();
    expect(screen.queryByText('DRAFT-1')).not.toBeInTheDocument();
  });
  it('warns before returning a revision with a generated Accurate workbook and allows cancellation', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    state.exportHistory.mockResolvedValue({ ok: true, data: [{ id: 7, revision: 3, output_type: 'accurate_import', actor: 'reviewer', created_at: '2026-01-01' }] });
    const returned = vi.fn().mockResolvedValue(true);
    const props = { session: { id: 1, revision: 3, status: 'verified', is_lock_owner: false }, lines: [], canWrite: false, canReview: true, canTakeOver: false, canExport: false, referenceIssueCodes: new Set(), selectedLineId: null, onReturn: returned };
    render(() => createComponent(TrackingStep as never, props as never));
    fireEvent.click(screen.getByText('localCount.returnForCorrection'));
    expect(await screen.findByText('localCount.exportReturnWarning')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('common.cancel'));
    expect(returned).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByText('localCount.returnForCorrection'));
    expect(await screen.findByText('localCount.exportReturnWarning')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('common.confirm'));
    await waitFor(() => expect(returned).toHaveBeenCalledWith(false, undefined, 7));
  });
  it('includes matched receipts and reference issues in Needs Review and filters them independently', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const line = (id: number, code: string) => ({ id, item_code: code, item_name: code, unit: 'pcs', tracking_type: 'none', counted_qty: '1', expected_qty: '1', variance: '0', quantity_status: 'matched', tracking_entries: [], pending_issues: [] });
    const receipt = { ...line(2, 'RECEIPT'), quantity_status: 'reconciled_by_dispatch', pending_issues: [{ reference: 'SJ', quantity: '1', recipient: 'Clinic', tracking_entries: [] }] };
    const props = { session: { id: 1, status: 'submitted', is_lock_owner: false }, lines: [line(1, 'MATCHED'), receipt, line(3, 'REFERENCE')], canWrite: false, canReview: false, canTakeOver: false, canExport: false, referenceIssueCodes: new Set(['REFERENCE']), submitBlocked: false, selectedLineId: 1 };
    render(() => createComponent(TrackingStep as never, props as never));
    expect(screen.getByRole('button', { name: /RECEIPT/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /REFERENCE/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /MATCHED/ })).not.toBeInTheDocument();
    expect(screen.queryByText('MATCHED')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('localCount.reviewFilter_dispatches'));
    flush();
    expect(screen.getByRole('button', { name: /RECEIPT/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /REFERENCE/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('localCount.reviewFilter_discrepancies'));
    flush();
    expect(screen.getByRole('button', { name: /REFERENCE/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /RECEIPT/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('localCount.reviewFilter_all'));
    flush();
    expect(screen.getByRole('button', { name: /MATCHED/ })).toBeInTheDocument();
  });
  it('lets counting staff enter a receipt for an uncounted unclassified item', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const save = vi.fn().mockResolvedValue(true);
    const props = {
      session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false },
      lines: [{ id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'unknown', counted_qty: null, expected_qty: '1', variance: null, tracking_entries: [], pending_issues: [] }],
      canWrite: true, canReview: false, canTakeOver: false, canExport: false, submitBlocked: false, referenceIssueCodes: new Set(),
      selectedLineId: 1, onSavePendingIssues: save, onValidationError: vi.fn(),
    };
    render(() => createComponent(TrackingStep as never, props as never));
    expect(screen.getByLabelText('localCount.dispatchRecipient')).toBeInTheDocument();
    fireEvent.input(screen.getByLabelText('localCount.dispatchRefLabel'), { target: { value: 'SJ-01' } });
    fireEvent.input(screen.getByLabelText('localCount.dispatchRecipient'), { target: { value: 'Clinic' } });
    fireEvent.input(screen.getByLabelText('localCount.dispatchQuantity'), { target: { value: '2' } });
    flush();
    fireEvent.click(screen.getByText('localCount.addEntry'));
    flush();
    fireEvent.click(screen.getByRole('button', { name: 'localCount.editDispatch' }));
    flush();
    fireEvent.input(screen.getByLabelText('localCount.dispatchQuantity'), { target: { value: '3' } });
    flush();
    fireEvent.click(screen.getByText('localCount.applyDispatchEdit'));
    flush();
    fireEvent.click(screen.getByText('localCount.savePending'));
    await waitFor(() => expect(save).toHaveBeenCalledWith(props.lines[0], [expect.objectContaining({ reference: 'SJ-01', quantity: '3', recipient: 'Clinic' })]));
  });
  it('shows a proposed fully dispatched quantity separately from missing tracking', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const props = {
      session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false },
      lines: [{ id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'unknown', counted_qty: null, expected_qty: '10', variance: '0', proposed_dispatch_qty: '10', proposed_reconciled_qty: '10', quantity_status: 'fully_dispatched', tracking_entries: [], pending_issues: [{ reference: 'SJ', quantity: '10', recipient: 'Clinic', tracking_entries: [] }] }],
      canWrite: true, canReview: false, canTakeOver: false, canExport: false, submitBlocked: false, referenceIssueCodes: new Set(), selectedLineId: 1,
    };
    render(() => createComponent(TrackingStep as never, props as never));
    expect(screen.getAllByText('localCount.quantity_fully_dispatched').length).toBeGreaterThan(0);
    expect(screen.getAllByText('localCount.proposedReconciled').length).toBeGreaterThan(0);
    expect(screen.getAllByText('localCount.unclassified').length).toBeGreaterThan(0);
    expect(screen.queryByText('localCount.statusMissingCount')).not.toBeInTheDocument();
  });
});

describe('stock session deletion', () => {
  it('requires both confirmations for an unfinished session and respects cancellation', async () => {
    await openSession();
    fireEvent.click(screen.getByText('localCount.deleteSession'));
    expect(await screen.findByText('localCount.deleteUnfinishedTitle')).toBeInTheDocument();
    fireEvent.click(screen.getByText('common.cancel'));
    expect(state.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('localCount.deleteSession'));
    const continueButton = await screen.findByText('localCount.deleteContinue');
    continueButton.focus();
    expect(continueButton).toHaveFocus();
    fireEvent.click(continueButton);
    expect(await screen.findByText('localCount.deleteConfirmTitle')).toBeInTheDocument();
    expect(screen.getByText('common.cancel')).toHaveFocus();
    fireEvent.click(screen.getByText('common.cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(state.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('localCount.deleteSession'));
    fireEvent.click(await screen.findByText('localCount.deleteContinue'));
    expect(await screen.findByText('localCount.deleteConfirmTitle')).toBeInTheDocument();
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(within(dialog).getByText('localCount.deleteSession'));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith(1, 'active'));
    await waitFor(() => expect(screen.queryByText('Warehouse')).not.toBeInTheDocument());
  });
  it('requires two confirmations for a submitted session', async () => {
    state.status = 'submitted';
    await openSession();
    fireEvent.click(screen.getByText('localCount.deleteSession'));
    expect(await screen.findByText('localCount.deleteUnfinishedTitle')).toBeInTheDocument();
    fireEvent.click(screen.getByText('localCount.deleteContinue'));
    await screen.findByText('localCount.deleteConfirmTitle');
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('localCount.deleteSession'));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith(1, 'submitted'));
  });

  it.each(['completed', 'verified'] as const)('asks only once for a %s session', async (status) => {
    state.status = status;
    await openSession();
    fireEvent.click(screen.getByText('localCount.deleteSession'));
    expect(await screen.findByText('localCount.deleteConfirmTitle')).toBeInTheDocument();
    expect(screen.queryByText('localCount.deleteUnfinishedTitle')).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('localCount.deleteSession'));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith(1, status));
  });

  it('refreshes after a status conflict and requires a new confirmation', async () => {
    state.status = 'completed';
    await openSession();
    fireEvent.click(screen.getByText('localCount.deleteSession'));
    await screen.findByText('localCount.deleteConfirmTitle');
    state.status = 'active';
    state.remove.mockResolvedValueOnce({ ok: false, status: 409, message: 'Status changed' });
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('localCount.deleteSession'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('localCount.lifecycle_active')).toBeInTheDocument());
    expect(state.toastError).toHaveBeenCalledWith(
      'localCount.deleteStatusChanged',
      'localCount.toastErrorTitle',
    );
    expect(state.remove).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('localCount.deleteSession'));
    expect(await screen.findByText('localCount.deleteUnfinishedTitle')).toBeInTheDocument();
    expect(state.remove).toHaveBeenCalledTimes(1);
  });

  it('does not submit twice while deletion is pending', async () => {
    state.status = 'completed';
    state.remove.mockImplementation(() => new Promise(() => {}));
    await openSession();
    fireEvent.click(screen.getByText('localCount.deleteSession'));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByText('localCount.deleteSession');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(state.remove).toHaveBeenCalledTimes(1);
  });

  it('hides deletion for a foreign session without delete-all', async () => {
    state.creator = 'other@example.com';
    await openSession();
    expect(screen.queryByText('localCount.deleteSession')).not.toBeInTheDocument();
  });

  it('allows deleting a foreign visible session with delete-all', async () => {
    state.creator = 'other@example.com';
    state.permissions.add('opname:delete-all');
    await openSession();
    expect(screen.getByText('localCount.deleteSession')).toBeInTheDocument();
  });

  it('opens the workspace with view-all alone', async () => {
    state.permissions = new Set(['opname:read-all']);
    await openSession();
    expect(screen.getByText('localCount.deleteSession')).toBeInTheDocument();
  });

  it('redirects the console landing to stock opname with view-all alone', async () => {
    state.permissions = new Set(['opname:read-all']);
    render(() => createComponent(ConsoleLanding, {}));
    await waitFor(() => expect(state.navigate).toHaveBeenCalledWith('/opname', { replace: true }));
  });

  it('requires write and override-lock, not review, for an active takeover', async () => {
    await openSession();
    expect(screen.queryByText('localCount.takeover')).not.toBeInTheDocument();
  });

  it('shows takeover with write and override-lock for another browser', async () => {
    state.permissions.add('opname:override-lock');
    await openSession();
    expect(screen.getByText('localCount.takeover')).toBeInTheDocument();
  });

  it('does not offer takeover without write or for completed sessions', async () => {
    state.permissions.delete('opname:write');
    state.permissions.add('opname:override-lock');
    await openSession();
    expect(screen.queryByText('localCount.takeover')).not.toBeInTheDocument();
    cleanup();
    state.permissions.add('opname:write');
    state.status = 'completed';
    await openSession();
    expect(screen.queryByText('localCount.takeover')).not.toBeInTheDocument();
  });
});

describe('step lock notices', () => {
  it.each(['CountingStep', 'TrackingStep'] as const)(
    '%s only offers takeover when the workspace permits it',
    async (step) => {
      const component = step === 'CountingStep'
        ? (await vi.importActual<{ CountingStep: typeof CountingStepComponent }>('./opname/CountingStep')).CountingStep
        : (await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep')).TrackingStep;
      const session = { id: 1, status: 'active', locked_by: 'owner@example.com', is_lock_owner: false };
      const props = {
        session, lines: [], canWrite: true, canReview: true, canTakeOver: false,
        canPrint: false, scanQueue: [], scanStopped: false, events: [], selectedLineId: null,
        canExport: false, submitBlocked: false, referenceIssueCodes: new Set(),
      };
      Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
      const show = () => render(() => createComponent(component as never, props as never));
      show();
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.queryByText('localCount.takeover')).not.toBeInTheDocument();
      cleanup();
      props.canTakeOver = true;
      show();
      expect(screen.getByText('localCount.takeover')).toBeInTheDocument();
      cleanup();
      props.canTakeOver = false;
      show();
      expect(screen.queryByText('localCount.takeover')).not.toBeInTheDocument();
    },
  );
});

describe('optional tracking during counting', () => {
  it('shows missing applicable expiration as an issue on a fully identified item', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const props = {
      session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false },
      lines: [{ id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', expiration_required: true, counted_qty: '1', expected_qty: '1', variance: '0', tracking_entries: [{ identifier: 'LOT', quantity: '1', expiration_date: null }], pending_issues: [] }],
      canWrite: true, canReview: false, canTakeOver: false, canExport: false, referenceIssueCodes: new Set(), submitBlocked: false, selectedLineId: 1,
    };
    render(() => createComponent(TrackingStep as never, props as never));
    expect((await screen.findAllByText('localCount.expirationMissing')).length).toBeGreaterThan(0);
    expect(screen.queryAllByText('localCount.statusReady')).toHaveLength(0);
  });

  it('lets the operator explicitly use complete identifiers as the physical count', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const save = vi.fn().mockResolvedValue(true);
    const line = { id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', counted_qty: null, expected_qty: '2', variance: null, tracking_entries: [{ identifier: 'LOT', quantity: '2', expiration_date: null }], pending_issues: [] };
    const props = { session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false }, lines: [line], canWrite: true, canReview: false, canTakeOver: false, canExport: false, referenceIssueCodes: new Set(), submitBlocked: false, selectedLineId: 1, onSaveTrackingEntries: save };
    render(() => createComponent(TrackingStep as never, props as never));
    fireEvent.click(await screen.findByText('localCount.saveAsCompleteTracking'));
    await waitFor(() => expect(save).toHaveBeenCalledWith(line, line.tracking_entries, line.tracking_entries, { mode: 'derive', expected_count: null }));
  });

  it('edits date allocations for untracked goods without changing the count', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const save = vi.fn().mockResolvedValue(true);
    const line = { id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'none', expiration_required: true, counted_qty: '3', expected_qty: '3', variance: '0', tracking_entries: [], expiration_entries: [], pending_issues: [] };
    const props = { session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false }, lines: [line], canWrite: true, canReview: false, canTakeOver: false, canExport: false, referenceIssueCodes: new Set(), submitBlocked: false, selectedLineId: 1, onSaveExpirationEntries: save };
    render(() => createComponent(TrackingStep as never, props as never));
    fireEvent.input(await screen.findByLabelText('localCount.expirationAllocations'), { target: { value: '2028-01-31,2' } });
    await waitFor(() => expect(screen.getByLabelText('localCount.expirationAllocations')).toHaveValue('2028-01-31,2'));
    fireEvent.click(screen.getByText('localCount.saveExpirationAllocations'));
    await waitFor(() => expect(save).toHaveBeenCalledWith(line, [{ expiration_date: '2028-01-31', quantity: '2' }], []));
  });
  it('flags a Lot recorded on a None item as a tracking mismatch and lets the operator remove it', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const save = vi.fn().mockResolvedValue(true);
    const line = { id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'none', expiration_required: false, counted_qty: '3', expected_qty: '3', variance: '0', tracking_entries: [{ identifier: 'LOT-A', quantity: '2', expiration_date: '2028-01-31' }], expiration_entries: [], pending_issues: [] };
    const props = { session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false }, lines: [line], canWrite: true, canReview: false, canTakeOver: false, canExport: false, referenceIssueCodes: new Set(), submitBlocked: false, selectedLineId: 1, onSaveTrackingEntries: save };
    render(() => createComponent(TrackingStep as never, props as never));
    expect((await screen.findAllByText('localCount.statusTrackingMismatch')).length).toBeGreaterThan(0);
    expect(screen.getByText('localCount.trackingMismatchNotice')).toBeInTheDocument();
    expect(screen.queryByText('localCount.trackingNotRequired')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('localCount.removeMismatchedIdentifiers'));
    await waitFor(() => expect(save).toHaveBeenCalledWith(line, [], line.tracking_entries));
  });
});

describe('Last Scan card', () => {
  const lotLine = { id: 1, item_code: 'ITEM', item_name: 'Item name', unit: 'pcs', tracking_type: 'lot', expiration_required: true, counted_qty: '4', expected_qty: '5', variance: null, tracking_entries: [], expiration_entries: [], pending_issues: [] };

  async function renderCard(options: { blind?: boolean; save?: ReturnType<typeof vi.fn> } = {}) {
    const { CountingStep } = await vi.importActual<{ CountingStep: typeof CountingStepComponent }>('./opname/CountingStep');
    const [lastScan, setLastScan] = createSignal<{ sessionId: number; seq: number; code: string; qty: string; lineId: number | null; status: 'queued' | 'counted' | 'failed' } | null>(null);
    const save = options.save ?? vi.fn().mockResolvedValue({ ok: true });
    const validation = vi.fn();
    const submit = vi.fn().mockReturnValue(true);
    const props = {
      session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: options.blind ?? false },
      lines: [lotLine], canWrite: true, canReview: false, canTakeOver: false, canPrint: false,
      scanQueue: [], scanStopped: false, events: [], onSubmitScans: submit, onSaveLastScan: save, onValidationError: validation, onGoToTracking: vi.fn(),
      get lastScan() { return lastScan(); },
    };
    render(() => createComponent(CountingStep as never, props as never));
    const scan = (seq: number, qty = '2') => { setLastScan({ sessionId: 1, seq, code: 'item', qty, lineId: 1, status: 'counted' }); flush(); };
    return {
      save, submit, scan, validation, props,
      qty: screen.getByLabelText('common.qty') as HTMLInputElement,
      scanInput: screen.getByPlaceholderText('localCount.scan') as HTMLInputElement,
      lot: screen.getByLabelText('localCount.lastScanLot') as HTMLInputElement,
      ed: screen.getByLabelText('localCount.lastScanExpiration') as HTMLInputElement,
    };
  }

  it('reserves disabled fields before the first scan and loops Tab between qty and scan', async () => {
    const card = await renderCard();
    expect(screen.getByText('localCount.lastScanEmpty')).toBeInTheDocument();
    expect(card.lot).toBeDisabled();
    expect(card.ed).toBeDisabled();
    card.qty.focus();
    fireEvent.keyDown(card.qty, { key: 'Tab' });
    expect(document.activeElement).toBe(card.scanInput);
    fireEvent.keyDown(card.scanInput, { key: 'Tab' });
    expect(document.activeElement).toBe(card.qty);
  });

  it('shows the scanned item and loops Tab only through qty, scan, Lot and ED', async () => {
    const card = await renderCard();
    card.scan(1);
    await waitFor(() => expect(card.lot).toBeEnabled());
    const section = screen.getByRole('region', { name: 'localCount.lastScanTitle' });
    expect(within(section).getByTestId('last-scan-code')).toHaveTextContent('ITEM');
    expect(within(section).getByText('Item name')).toBeInTheDocument();
    expect(within(section).getByTestId('last-scan-qty')).toHaveTextContent('+2');
    expect(within(section).getByTestId('last-scan-running')).toHaveTextContent('4 pcs');
    expect(within(section).getByText('Lot')).toBeInTheDocument();
    expect(within(section).getByText('localCount.lastScanEdRequired')).toBeInTheDocument();
    card.qty.focus();
    for (const next of [card.scanInput, card.lot, card.ed, card.qty]) {
      fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
      expect(document.activeElement).toBe(next);
    }
    fireEvent.keyDown(card.qty, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(card.ed);
  });

  it('moves from Lot to ED on Enter, then saves both as an attach and returns to scan', async () => {
    const card = await renderCard();
    card.scan(7);
    await waitFor(() => expect(card.lot).toBeEnabled());
    card.lot.focus();
    fireEvent.input(card.lot, { target: { value: 'LOT-1' } }); flush();
    fireEvent.keyDown(card.lot, { key: 'Enter' });
    expect(document.activeElement).toBe(card.ed);
    expect(card.save).not.toHaveBeenCalled();
    fireEvent.input(card.ed, { target: { value: '31122028' } }); flush();
    expect(card.ed).toHaveValue('31/12/2028');
    fireEvent.keyDown(card.ed, { key: 'Enter' });
    expect(card.save).toHaveBeenCalledWith(7, { lot: 'LOT-1', expiration_date: '2028-12-31' });
    expect(document.activeElement).toBe(card.scanInput);
    expect(await screen.findByText('localCount.lastScanSaved')).toBeInTheDocument();
    expect(card.lot).toHaveValue('LOT-1');
  });

  it('saves nothing on Tab or clicking away, and rejects an impossible ED', async () => {
    const card = await renderCard();
    card.scan(1);
    await waitFor(() => expect(card.lot).toBeEnabled());
    card.lot.focus();
    fireEvent.input(card.lot, { target: { value: 'LOT-1' } }); flush();
    fireEvent.keyDown(card.lot, { key: 'Tab' });
    fireEvent.input(card.ed, { target: { value: '310228' } }); flush();
    fireEvent.keyDown(card.ed, { key: 'Tab' });
    fireEvent.blur(card.ed);
    fireEvent.click(document.body);
    expect(card.save).not.toHaveBeenCalled();
    card.ed.focus();
    fireEvent.keyDown(card.ed, { key: 'Enter' });
    expect(card.save).not.toHaveBeenCalled();
    expect(await screen.findByText('localCount.lastScanInvalidDate')).toBeInTheDocument();
  });

  it('keeps the typed values and shows the server message when a save fails', async () => {
    const card = await renderCard({ save: vi.fn().mockResolvedValue({ ok: false, message: 'tracking type must be Lot or Serial' }) });
    card.scan(1);
    await waitFor(() => expect(card.lot).toBeEnabled());
    fireEvent.input(card.lot, { target: { value: 'LOT-1' } }); flush();
    fireEvent.input(card.ed, { target: { value: '010128' } }); flush();
    fireEvent.keyDown(card.ed, { key: 'Enter' });
    expect(await screen.findByText('tracking type must be Lot or Serial')).toBeInTheDocument();
    expect(card.lot).toHaveValue('LOT-1');
    expect(card.ed).toHaveValue('01/01/28');
  });

  it('clears Lot and ED for a new scan', async () => {
    const card = await renderCard();
    card.scan(1);
    await waitFor(() => expect(card.lot).toBeEnabled());
    fireEvent.input(card.lot, { target: { value: 'LOT-1' } }); flush();
    fireEvent.input(card.ed, { target: { value: '0101' } }); flush();
    await waitFor(() => expect(card.lot).toHaveValue('LOT-1'));
    card.scan(2);
    await waitFor(() => expect(card.lot).toHaveValue(''));
    expect(card.ed).toHaveValue('');
  });

  it('fills Lot and ED from a GS1 code in the scan input without counting it', async () => {
    const card = await renderCard();
    card.scan(3);
    await waitFor(() => expect(card.lot).toBeEnabled());
    card.scanInput.focus();
    fireEvent.input(card.scanInput, { target: { value: ']C10109501101530003' + '17280300' + '10LOT-9' + '\x1d21SN1' } }); flush();
    fireEvent.keyDown(card.scanInput, { key: 'Enter' }); flush();
    expect(card.submit).not.toHaveBeenCalled();
    expect(card.scanInput).toHaveValue('');
    await waitFor(() => expect(card.lot).toHaveValue('LOT-9'));
    expect(card.ed).toHaveValue('31/03/2028');
    expect(document.activeElement).toBe(card.ed);
    expect(card.save).not.toHaveBeenCalled();
    fireEvent.keyDown(card.ed, { key: 'Enter' });
    expect(card.save).toHaveBeenCalledWith(3, { lot: 'LOT-9', expiration_date: '2028-03-31' });
  });

  it('asks to scan an item first when a GS1 code arrives with no Last Scan', async () => {
    const card = await renderCard();
    fireEvent.input(card.scanInput, { target: { value: '(01)09501101530003(17)280315(10)LOT-9' } }); flush();
    fireEvent.keyDown(card.scanInput, { key: 'Enter' }); flush();
    expect(card.submit).not.toHaveBeenCalled();
    expect(await screen.findByText('localCount.gs1ScanItemFirst')).toBeInTheDocument();
    expect(card.scanInput).toHaveValue('');
    expect(card.lot).toHaveValue('');
  });

  it('keeps the card values when a GS1 code carries no Lot, serial or expiry', async () => {
    const card = await renderCard();
    card.scan(3);
    await waitFor(() => expect(card.lot).toBeEnabled());
    fireEvent.input(card.lot, { target: { value: 'LOT-KEEP' } }); flush();
    fireEvent.input(card.scanInput, { target: { value: '(01)09501101530003(11)280315' } }); flush();
    fireEvent.keyDown(card.scanInput, { key: 'Enter' }); flush();
    expect(card.submit).not.toHaveBeenCalled();
    expect(await screen.findByText('localCount.gs1NoTrackingData')).toBeInTheDocument();
    expect(card.lot).toHaveValue('LOT-KEEP');
  });

  it('replaces a GS1 code typed into Lot with its parsed Lot and ED', async () => {
    const card = await renderCard();
    card.scan(4);
    await waitFor(() => expect(card.lot).toBeEnabled());
    card.lot.focus();
    fireEvent.input(card.lot, { target: { value: '010950110153000317280315' + '21SN-77' } }); flush();
    fireEvent.keyDown(card.lot, { key: 'Enter' }); flush();
    await waitFor(() => expect(card.lot).toHaveValue('SN-77'));
    expect(card.ed).toHaveValue('15/03/2028');
    expect(document.activeElement).toBe(card.ed);
    expect(card.save).not.toHaveBeenCalled();
    expect(card.submit).not.toHaveBeenCalled();
  });

  it('keeps a plain Lot typed into the Lot field', async () => {
    const card = await renderCard();
    card.scan(5);
    await waitFor(() => expect(card.lot).toBeEnabled());
    card.lot.focus();
    fireEvent.input(card.lot, { target: { value: '8991234567895' } }); flush();
    fireEvent.keyDown(card.lot, { key: 'Enter' }); flush();
    expect(card.lot).toHaveValue('8991234567895');
    expect(card.ed).toHaveValue('');
    expect(document.activeElement).toBe(card.ed);
  });

  it('keeps the running count in Blind Mode, like the line list', async () => {
    const card = await renderCard({ blind: true });
    card.scan(1);
    await waitFor(() => expect(screen.getByTestId('last-scan-qty')).toHaveTextContent('+2'));
    expect(screen.getByTestId('last-scan-running')).toBeInTheDocument();
  });

  describe('scanner bursts in Lot and ED', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
    afterEach(() => { vi.useRealTimers(); });

    /** Types `text` (then Enter unless told not to), one key every `gapMs`; jsdom stamps events with the faked Date.now. */
    function typeKeys(el: HTMLInputElement, text: string, gapMs: number, enter = true) {
      for (const ch of text) {
        vi.advanceTimersByTime(gapMs);
        fireEvent.keyDown(el, { key: ch });
        fireEvent.input(el, { target: { value: el.value + ch } }); flush();
      }
      if (!enter) return;
      vi.advanceTimersByTime(gapMs);
      fireEvent.keyDown(el, { key: 'Enter' }); flush();
    }

    it('counts a burst typed into Lot as a new scan, discarding the unsaved Lot with a warning', async () => {
      const card = await renderCard();
      card.scan(1);
      await waitFor(() => expect(card.lot).toBeEnabled());
      fireEvent.input(card.qty, { target: { value: '3' } }); flush();
      card.lot.focus();
      typeKeys(card.lot, 'LOT', 150, false);
      vi.advanceTimersByTime(1000);
      typeKeys(card.lot, 'item', 8);
      expect(card.submit).toHaveBeenCalledWith([{ code: 'item', qty: '3' }]);
      expect(card.save).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(card.scanInput);
      expect(card.lot).toHaveValue('');
      expect(card.qty).toHaveValue('1');
      expect(screen.getByText('localCount.lastScanLotNotSaved')).toBeInTheDocument();
      card.scan(2);
      expect(card.lot).toHaveValue('');
      expect(screen.getByText('localCount.lastScanLotNotSaved')).toBeInTheDocument();
    });

    it('keeps slow typing of an item code as the Lot and moves to ED', async () => {
      const card = await renderCard();
      card.scan(1);
      await waitFor(() => expect(card.lot).toBeEnabled());
      card.lot.focus();
      typeKeys(card.lot, 'ITEM', 120);
      expect(card.submit).not.toHaveBeenCalled();
      expect(card.lot).toHaveValue('ITEM');
      expect(document.activeElement).toBe(card.ed);
      expect(screen.queryByText('localCount.lastScanLotNotSaved')).not.toBeInTheDocument();
    });

    it('leaves a fast burst that matches no item code as ordinary Lot input', async () => {
      const card = await renderCard();
      card.scan(1);
      await waitFor(() => expect(card.lot).toBeEnabled());
      card.lot.focus();
      typeKeys(card.lot, 'LOT-123', 8);
      expect(card.submit).not.toHaveBeenCalled();
      expect(card.lot).toHaveValue('LOT-123');
      expect(document.activeElement).toBe(card.ed);
    });

    it('counts a burst typed into ED the same way, from raw keys despite the digit mask', async () => {
      const card = await renderCard();
      card.scan(1);
      await waitFor(() => expect(card.lot).toBeEnabled());
      fireEvent.input(card.lot, { target: { value: 'LOT-1' } }); flush();
      card.ed.focus();
      typeKeys(card.ed, '31', 150, false);
      vi.advanceTimersByTime(1000);
      typeKeys(card.ed, 'ITEM', 8);
      expect(card.submit).toHaveBeenCalledWith([{ code: 'ITEM', qty: '1' }]);
      expect(card.save).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(card.scanInput);
      expect(card.lot).toHaveValue('');
      expect(card.ed).toHaveValue('');
      expect(screen.getByText('localCount.lastScanLotNotSaved')).toBeInTheDocument();
    });
  });

  describe('Lot that already has a different ED', () => {
    const conflict = { identifier: 'LOT-1', existing_expiration_date: '2028-01-31', existing_quantity: '3', expiration_date: '2028-12-31' };
    const conflictSave = () => vi.fn()
      .mockResolvedValueOnce({ ok: false, message: 'localCount.lastScanLotExpirationConflict', conflict })
      .mockResolvedValue({ ok: true });

    async function openConflict() {
      const card = await renderCard({ save: conflictSave() });
      card.scan(5);
      await waitFor(() => expect(card.lot).toBeEnabled());
      card.lot.focus();
      fireEvent.input(card.lot, { target: { value: 'LOT-1' } }); flush();
      fireEvent.input(card.ed, { target: { value: '31122028' } }); flush();
      fireEvent.keyDown(card.ed, { key: 'Enter' });
      const dialog = await screen.findByRole('alertdialog');
      const keep = within(dialog).getByRole('button', { name: 'localCount.lotConflictKeep' });
      await waitFor(() => expect(document.activeElement).toBe(keep));
      return { ...card, dialog, keep };
    }

    it('shows the item, the Lot, the existing ED with its units and the new ED, focusing Keep existing', async () => {
      const card = await openConflict();
      expect(within(card.dialog).getByText('localCount.lotConflictTitle')).toBeInTheDocument();
      expect(within(card.dialog).getByTestId('lot-conflict-item-code')).toHaveTextContent('ITEM');
      expect(within(card.dialog).getByTestId('lot-conflict-item-name')).toHaveTextContent('Item name');
      expect(within(card.dialog).getByTestId('lot-conflict-lot')).toHaveTextContent('LOT-1');
      expect(within(card.dialog).getByTestId('lot-conflict-existing')).toHaveTextContent('31/01/2028');
      expect(within(card.dialog).getByTestId('lot-conflict-units')).toHaveTextContent('localCount.lotConflictExistingUnits');
      expect(within(card.dialog).getByTestId('lot-conflict-new')).toHaveTextContent('31/12/2028');
      expect(within(card.dialog).getByRole('button', { name: 'localCount.lotConflictReplace' })).toBeInTheDocument();
      expect(within(card.dialog).getByRole('button', { name: 'common.cancel' })).toBeInTheDocument();
      expect(card.save).toHaveBeenCalledOnce();
    });

    it('Keep existing saves again with the stored ED and returns focus to the scan input', async () => {
      const card = await openConflict();
      fireEvent.click(card.keep);
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(card.save).toHaveBeenLastCalledWith(5, { lot: 'LOT-1', expiration_date: '2028-12-31', expiration_choice: 'keep' });
      expect(await screen.findByText('localCount.lastScanSaved')).toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(card.scanInput));
    });

    it('Replace ED saves again replacing the Lot ED', async () => {
      const card = await openConflict();
      fireEvent.click(within(card.dialog).getByRole('button', { name: 'localCount.lotConflictReplace' }));
      await waitFor(() => expect(card.save).toHaveBeenLastCalledWith(5, { lot: 'LOT-1', expiration_date: '2028-12-31', expiration_choice: 'replace' }));
      expect(await screen.findByText('localCount.lastScanSaved')).toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(card.scanInput));
    });

    it('Cancel saves nothing, keeps the typed values and focuses Lot', async () => {
      const card = await openConflict();
      fireEvent.click(within(card.dialog).getByRole('button', { name: 'common.cancel' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(card.save).toHaveBeenCalledOnce();
      expect(card.lot).toHaveValue('LOT-1');
      expect(card.ed).toHaveValue('31/12/2028');
      await waitFor(() => expect(document.activeElement).toBe(card.lot));
      expect(screen.getByText('localCount.lastScanConflictCancelled')).toBeInTheDocument();
    });

    it('Enter keeps the existing ED and Esc cancels', async () => {
      const card = await openConflict();
      fireEvent.keyDown(card.keep, { key: 'Enter' });
      await waitFor(() => expect(card.save).toHaveBeenLastCalledWith(5, expect.objectContaining({ expiration_choice: 'keep' })));
      card.save.mockResolvedValueOnce({ ok: false, message: 'localCount.lastScanLotExpirationConflict', conflict });
      card.lot.focus();
      fireEvent.keyDown(card.ed, { key: 'Enter' });
      const dialog = await screen.findByRole('alertdialog');
      await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'localCount.lotConflictKeep' })));
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(card.save).toHaveBeenCalledTimes(3);
      await waitFor(() => expect(document.activeElement).toBe(card.lot));
      expect(card.lot).toHaveValue('LOT-1');
    });

    it('blocks scanner input while open, with a visible error, then still lets the operator choose', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        const card = await openConflict();
        const winKeys = vi.fn();
        window.addEventListener('keydown', winKeys);
        for (const ch of 'ITEM*') {
          vi.advanceTimersByTime(8);
          fireEvent.keyDown(document.activeElement!, { key: ch });
        }
        vi.advanceTimersByTime(8);
        fireEvent.keyDown(document.activeElement!, { key: 'Enter' }); flush();
        window.removeEventListener('keydown', winKeys);
        expect(winKeys).not.toHaveBeenCalled();
        expect(within(card.dialog).getByText('localCount.lotConflictScannerBlocked')).toHaveAttribute('role', 'alert');
        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
        expect(card.submit).not.toHaveBeenCalled();
        expect(card.save).toHaveBeenCalledOnce();
        expect(card.scanInput).toHaveValue('');
        expect(card.qty).toHaveValue('1');
        expect(card.lot).toHaveValue('LOT-1');
        // Keys that get past the focus trap are refused too.
        fireEvent.keyDown(card.scanInput, { key: '*' });
        fireEvent.keyDown(card.scanInput, { key: 'Enter' });
        expect(card.submit).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1000);
        fireEvent.keyDown(card.keep, { key: 'Enter' });
        await waitFor(() => expect(card.save).toHaveBeenLastCalledWith(5, expect.objectContaining({ expiration_choice: 'keep' })));
        expect(card.submit).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('queues the save behind its scan as an attach and moves the units on a correction', async () => {
    state.lockOwner = true;
    state.lines = [{ ...lotLine, counted_qty: '1', expected_qty: '5', variance: '0', tracking_type: 'lot', tracking_entries: [] }] as never;
    let finishScan!: () => void;
    state.scan.mockImplementation(() => new Promise((resolve) => {
      finishScan = () => resolve({ ok: true, data: { ...state.lines[0], counted_qty: '3' } });
    }));
    state.record.mockImplementation(async (_s: number, _l: number, _t: string, entry: { identifier: string; quantity: string; expiration_date: string | null }) => ({
      ok: true, data: { ...state.lines[0], counted_qty: '3', tracking_entries: [{ identifier: entry.identifier, quantity: entry.quantity, expiration_date: entry.expiration_date }] },
    }));
    state.replaceTracking.mockImplementation(async (_s: number, _l: number, _t: string, entries: unknown[]) => ({ ok: true, data: { ...state.lines[0], counted_qty: '3', tracking_entries: entries } }));
    await openSession();
    const scanInput = await screen.findByPlaceholderText('localCount.scan');
    fireEvent.input(screen.getByLabelText('common.qty'), { target: { value: '2' } }); flush();
    fireEvent.input(scanInput, { target: { value: 'ITEM' } }); flush();
    fireEvent.keyDown(scanInput, { key: 'Enter' });
    const lot = screen.getByLabelText('localCount.lastScanLot');
    const ed = screen.getByLabelText('localCount.lastScanExpiration');
    await waitFor(() => expect(lot).toBeEnabled());
    expect(screen.getByLabelText('common.qty')).toHaveValue('1');
    fireEvent.input(lot, { target: { value: 'LOT-1' } }); flush();
    fireEvent.input(ed, { target: { value: '31122028' } }); flush();
    fireEvent.keyDown(ed, { key: 'Enter' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(state.record).not.toHaveBeenCalled();
    finishScan();
    await waitFor(() => expect(state.record).toHaveBeenCalledWith(1, 1, expect.anything(), { identifier: 'LOT-1', quantity: '2', mode: 'attach', expiration_date: '2028-12-31' }));
    expect(state.scan).toHaveBeenCalledOnce();
    expect(await screen.findByText('localCount.lastScanSaved')).toBeInTheDocument();

    fireEvent.input(lot, { target: { value: 'LOT-2' } }); flush();
    fireEvent.keyDown(ed, { key: 'Enter' });
    await waitFor(() => expect(state.replaceTracking).toHaveBeenCalledWith(1, 1, expect.anything(),
      [{ identifier: 'LOT-2', quantity: '2', expiration_date: '2028-12-31' }],
      [{ identifier: 'LOT-1', quantity: '2', expiration_date: '2028-12-31' }]));
    expect(state.record).toHaveBeenCalledOnce();
    expect(state.scan).toHaveBeenCalledOnce();
  });

  describe('Lot ED conflict through the scan queue', () => {
    const held = { identifier: 'LOT-1', quantity: '3', expiration_date: '2028-01-31' };

    async function scanAndSave(lotValue: string, edDigits: string) {
      const lot = screen.getByLabelText('localCount.lastScanLot');
      const ed = screen.getByLabelText('localCount.lastScanExpiration');
      fireEvent.input(lot, { target: { value: lotValue } }); flush();
      fireEvent.input(ed, { target: { value: edDigits } }); flush();
      fireEvent.keyDown(ed, { key: 'Enter' });
    }

    async function countOne(trackingEntries: unknown[]) {
      state.lockOwner = true;
      state.lines = [{ ...lotLine, counted_qty: '3', expected_qty: '5', variance: '0', tracking_entries: trackingEntries }] as never;
      state.scan.mockImplementation(async () => ({ ok: true, data: { ...state.lines[0], counted_qty: '5' } }));
      state.record.mockImplementation(async (_s: number, _l: number, _t: string, entry: { identifier: string; quantity: string; expiration_date: string | null }) => ({
        ok: true, data: { ...state.lines[0], counted_qty: '5', tracking_entries: [...state.lines[0].tracking_entries, { identifier: entry.identifier, quantity: entry.quantity, expiration_date: entry.expiration_date }] },
      }));
      state.replaceTracking.mockImplementation(async (_s: number, _l: number, _t: string, entries: unknown[]) => ({ ok: true, data: { ...state.lines[0], counted_qty: '5', tracking_entries: entries } }));
      await openSession();
      const scanInput = await screen.findByPlaceholderText('localCount.scan');
      fireEvent.input(screen.getByLabelText('common.qty'), { target: { value: '2' } }); flush();
      fireEvent.input(scanInput, { target: { value: 'ITEM' } }); flush();
      fireEvent.keyDown(scanInput, { key: 'Enter' });
      await waitFor(() => expect(screen.getByTestId('last-scan-running')).toHaveTextContent('5 pcs'));
      return scanInput;
    }

    it('Keep existing attaches the scan with the stored ED', async () => {
      const scanInput = await countOne([held]);
      await scanAndSave('LOT-1', '31122028');
      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByTestId('lot-conflict-existing')).toHaveTextContent('31/01/2028');
      expect(within(dialog).getByTestId('lot-conflict-new')).toHaveTextContent('31/12/2028');
      expect(state.record).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole('button', { name: 'localCount.lotConflictKeep' }));
      await waitFor(() => expect(state.record).toHaveBeenCalledWith(1, 1, expect.anything(), { identifier: 'LOT-1', quantity: '2', mode: 'attach', expiration_date: '2028-01-31' }));
      expect(state.replaceTracking).not.toHaveBeenCalled();
      expect(await screen.findByText('localCount.lastScanSaved')).toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(scanInput));
      expect(state.scan).toHaveBeenCalledOnce();
    });

    it('Replace ED changes it for all units of the Lot plus this scan in one guarded replace', async () => {
      await countOne([held]);
      await scanAndSave('LOT-1', '31122028');
      const dialog = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'localCount.lotConflictReplace' }));
      await waitFor(() => expect(state.replaceTracking).toHaveBeenCalledWith(1, 1, expect.anything(),
        [{ identifier: 'LOT-1', quantity: '5', expiration_date: '2028-12-31' }],
        [held]));
      expect(state.record).not.toHaveBeenCalled();
      expect(await screen.findByText('localCount.lastScanSaved')).toBeInTheDocument();
    });

    it('shows the popup when a correction moves the units onto a Lot with a different ED', async () => {
      await countOne([held]);
      await scanAndSave('LOT-2', '');
      await waitFor(() => expect(state.record).toHaveBeenCalledWith(1, 1, expect.anything(), { identifier: 'LOT-2', quantity: '2', mode: 'attach', expiration_date: null }));
      expect(await screen.findByText('localCount.lastScanSaved')).toBeInTheDocument();
      await scanAndSave('LOT-1', '31122028');
      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByTestId('lot-conflict-lot')).toHaveTextContent('LOT-1');
      fireEvent.click(within(dialog).getByRole('button', { name: 'localCount.lotConflictReplace' }));
      await waitFor(() => expect(state.replaceTracking).toHaveBeenCalledWith(1, 1, expect.anything(),
        [{ identifier: 'LOT-1', quantity: '5', expiration_date: '2028-12-31' }],
        [held, { identifier: 'LOT-2', quantity: '2', expiration_date: null }]));
    });

    it('turns the server conflict on a stale line into the same popup after reloading', async () => {
      await countOne([]);
      state.record.mockImplementationOnce(async () => {
        state.lines = [{ ...state.lines[0], counted_qty: '5', tracking_entries: [held] }] as never;
        return { ok: false, status: 409, message: 'This Lot already has a different Expiration Date in this session' };
      });
      await scanAndSave('LOT-1', '31122028');
      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByTestId('lot-conflict-existing')).toHaveTextContent('31/01/2028');
      expect(within(dialog).getByTestId('lot-conflict-units')).toBeInTheDocument();
      expect(state.record).toHaveBeenCalledOnce();
      fireEvent.click(within(dialog).getByRole('button', { name: 'localCount.lotConflictKeep' }));
      await waitFor(() => expect(state.record).toHaveBeenLastCalledWith(1, 1, expect.anything(), { identifier: 'LOT-1', quantity: '2', mode: 'attach', expiration_date: '2028-01-31' }));
    });
  });

  it('rejects an ED without a Lot on a Lot item beside the card, keeping the typed values and the count', async () => {
    state.lockOwner = true;
    state.lines = [{ ...lotLine, counted_qty: '1', expected_qty: '5', variance: '0' }] as never;
    state.scan.mockImplementation(async () => ({ ok: true, data: { ...state.lines[0], counted_qty: '2' } }));
    await openSession();
    const scanInput = await screen.findByPlaceholderText('localCount.scan');
    fireEvent.input(scanInput, { target: { value: 'ITEM' } }); flush();
    fireEvent.keyDown(scanInput, { key: 'Enter' });
    const lot = screen.getByLabelText('localCount.lastScanLot');
    const ed = screen.getByLabelText('localCount.lastScanExpiration');
    await waitFor(() => expect(screen.getByTestId('last-scan-running')).toHaveTextContent('2 pcs'));
    fireEvent.input(ed, { target: { value: '31122028' } }); flush();
    fireEvent.keyDown(ed, { key: 'Enter' });
    const section = screen.getByRole('region', { name: 'localCount.lastScanTitle' });
    expect(await within(section).findByText('localCount.lastScanLotRequired')).toHaveAttribute('role', 'alert');
    expect(lot).toHaveValue('');
    expect(ed).toHaveValue('31/12/2028');
    expect(state.record).not.toHaveBeenCalled();
    expect(state.scan).toHaveBeenCalledOnce();
    expect(screen.getByTestId('last-scan-running')).toHaveTextContent('2 pcs');
  });
});

describe('camera dialog Lot/ED per captured code', () => {
  const lotLine = { id: 1, item_code: 'ITEM', item_name: 'Item name', unit: 'pcs', tracking_type: 'lot', expiration_required: true, counted_qty: '0', expected_qty: '5', variance: '0', tracking_entries: [], expiration_entries: [], pending_issues: [] };
  const serialLine = { ...lotLine, id: 2, item_code: 'SER', item_name: 'Serial item', tracking_type: 'serial' };
  /** GS1 DataMatrix as ZXing returns it: FNC1 in first position becomes a leading GS. GTIN 09501101530003, ED 31/12/2028, Lot ABC. */
  const gs1 = '\x1d01095011015300031728123110ABC';
  let codes: string[] = [];
  const detect = vi.fn(async () => {
    const code = codes.shift();
    return code === undefined ? [] : [{ rawValue: code }];
  });
  const restore: Array<() => void> = [];
  const stub = (target: object, key: string, value: unknown) => {
    const previous = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { configurable: true, writable: true, value });
    restore.push(() => (previous ? Object.defineProperty(target, key, previous) : delete (target as Record<string, unknown>)[key]));
  };

  beforeEach(() => {
    codes = [];
    detect.mockClear();
    stub(window, 'isSecureContext', true);
    stub(navigator, 'mediaDevices', { getUserMedia: async () => ({ getTracks: () => [] }) });
    stub(HTMLMediaElement.prototype, 'play', async () => {});
    const readyState = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'readyState');
    Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get: () => 4 });
    restore.push(() => readyState && Object.defineProperty(HTMLMediaElement.prototype, 'readyState', readyState));
    stub(HTMLCanvasElement.prototype, 'getContext', () => ({ drawImage: () => {} }));
    stub(HTMLDialogElement.prototype, 'showModal', function (this: HTMLDialogElement) { this.setAttribute('open', ''); });
    stub(HTMLDialogElement.prototype, 'close', function (this: HTMLDialogElement) { this.removeAttribute('open'); });
    stub(window, 'BarcodeDetector', class { detect = detect; });
  });
  afterEach(() => { cleanup(); while (restore.length) restore.pop()!(); });

  async function openCamera() {
    fireEvent.click(screen.getAllByLabelText('localCount.cameraScan').find((el) => el.tagName === 'BUTTON' && !(el as HTMLButtonElement).disabled)!);
    flush();
    const dialog = await waitFor(() => document.getElementById('opname-camera')!);
    const button = dialog.querySelector('[data-scan]') as HTMLButtonElement;
    await waitFor(() => expect(button).toBeEnabled());
    const view = within(dialog);
    /** One hold of the scan button that reads `code`. */
    const hold = async (code: string) => {
      codes.push(code);
      const calls = detect.mock.calls.length;
      fireEvent.keyDown(button, { key: 'Enter' });
      await waitFor(() => expect(detect.mock.calls.length).toBeGreaterThan(calls));
      await new Promise((resolve) => setTimeout(resolve, 0));
      flush();
      fireEvent.keyUp(button, { key: 'Enter' });
      flush();
    };
    const rows = () => view.queryAllByTestId('camera-row');
    const field = (row: HTMLElement, key: 'cameraRowLot' | 'cameraRowExpiration') => within(row).getByLabelText(`localCount.${key}`) as HTMLInputElement;
    return { dialog, view, hold, rows, field };
  }

  async function renderCounting() {
    const { CountingStep } = await vi.importActual<{ CountingStep: typeof CountingStepComponent }>('./opname/CountingStep');
    const submit = vi.fn().mockReturnValue(true);
    const props = {
      session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false },
      lines: [lotLine], canWrite: true, canReview: false, canTakeOver: false, canPrint: false, lastScan: null,
      scanQueue: [], scanStopped: false, events: [], onSubmitScans: submit, onSaveLastScan: vi.fn(), onValidationError: vi.fn(), onGoToTracking: vi.fn(),
    };
    render(() => createComponent(CountingStep as never, props as never));
    return { submit };
  }

  it('gives each captured code its own Lot and masked ED fields and submits them on Finish', async () => {
    const { submit } = await renderCounting();
    const camera = await openCamera();
    await camera.hold('ITEM');
    await camera.hold('SER');
    expect(camera.rows()).toHaveLength(2);
    const [ser, item] = camera.rows();
    expect(ser).toHaveTextContent('SER');
    fireEvent.input(camera.field(item, 'cameraRowLot'), { target: { value: 'LOT-1' } }); flush();
    fireEvent.input(camera.field(item, 'cameraRowExpiration'), { target: { value: '311228' } }); flush();
    expect(camera.field(item, 'cameraRowExpiration')).toHaveValue('31/12/28');
    fireEvent.input(camera.field(ser, 'cameraRowLot'), { target: { value: ' S-1 ' } }); flush();
    expect(camera.field(ser, 'cameraRowExpiration')).toHaveValue('');
    fireEvent.click(camera.view.getByText('localCount.cameraFinish'));
    expect(submit).toHaveBeenCalledWith([
      { code: 'ITEM', qty: '1', lot: 'LOT-1', expiration_date: '2028-12-31' },
      { code: 'SER', qty: '1', lot: 'S-1', expiration_date: null },
    ]);
  });

  it('blocks Finish on an impossible ED and names the code', async () => {
    const { submit } = await renderCounting();
    const camera = await openCamera();
    await camera.hold('ITEM');
    const [item] = camera.rows();
    fireEvent.input(camera.field(item, 'cameraRowExpiration'), { target: { value: '31022028' } }); flush();
    fireEvent.click(camera.view.getByText('localCount.cameraFinish')); flush();
    expect(submit).not.toHaveBeenCalled();
    expect(camera.view.getByRole('alert')).toHaveTextContent('localCount.cameraInvalidDate');
    expect(camera.field(item, 'cameraRowExpiration')).toHaveAttribute('aria-invalid', 'true');
  });

  it('fills the previous capture from a GS1 read without adding a code', async () => {
    const { submit } = await renderCounting();
    const camera = await openCamera();
    await camera.hold('ITEM');
    await camera.hold('SER');
    await camera.hold(gs1);
    expect(camera.rows()).toHaveLength(2);
    const [ser, item] = camera.rows();
    expect(camera.field(ser, 'cameraRowLot')).toHaveValue('ABC');
    expect(camera.field(ser, 'cameraRowExpiration')).toHaveValue('31/12/2028');
    expect(camera.field(item, 'cameraRowLot')).toHaveValue('');
    expect(camera.field(item, 'cameraRowExpiration')).toHaveValue('');
    // GS1-128 from ZXing with ASSUME_GS1: `]C1` prefix and GS separators.
    await camera.hold(']C101095011015300031729063010LOT-9\x1d21S-9');
    expect(camera.field(ser, 'cameraRowLot')).toHaveValue('LOT-9');
    expect(camera.field(ser, 'cameraRowExpiration')).toHaveValue('30/06/2029');
    fireEvent.click(camera.view.getByText('localCount.cameraFinish'));
    expect(submit).toHaveBeenCalledWith([
      { code: 'ITEM', qty: '1', lot: '', expiration_date: null },
      { code: 'SER', qty: '1', lot: 'LOT-9', expiration_date: '2029-06-30' },
    ]);
  });

  it('shows an error for a GS1 read with no previous capture', async () => {
    await renderCounting();
    const camera = await openCamera();
    await camera.hold(gs1);
    expect(camera.rows()).toHaveLength(0);
    expect(camera.view.getByRole('alert')).toHaveTextContent('localCount.cameraGs1NoCapture');
    expect(camera.view.getByText('localCount.cameraFinish')).toBeDisabled();
  });

  it('counts every code first, then queues each attach and lists the codes that failed', async () => {
    state.lockOwner = true;
    state.lines = [{ ...lotLine }, { ...serialLine }] as never;
    const lines = state.lines as unknown as Array<typeof lotLine>;
    state.scan.mockImplementation(async (_s: number, _t: string, code: string, qty: string) => {
      const line = lines.find((row) => row.item_code === code)!;
      line.counted_qty = String(Number(line.counted_qty) + Number(qty));
      return { ok: true, data: { ...line } };
    });
    state.record.mockImplementation(async (_s: number, lineId: number, _t: string, entry: { identifier: string; quantity: string; expiration_date: string | null }) => {
      if (entry.identifier === 'LOT-BAD') return { ok: false, status: 422, message: 'Server refused' };
      const line = lines.find((row) => row.id === lineId)!;
      return { ok: true, data: { ...line, tracking_entries: [{ identifier: entry.identifier, quantity: entry.quantity, expiration_date: entry.expiration_date }] } };
    });
    await openSession();
    await screen.findByPlaceholderText('localCount.scan');
    const camera = await openCamera();
    await camera.hold('ITEM');
    await camera.hold('ITEM');
    fireEvent.input(camera.view.getByLabelText('common.qty'), { target: { value: '2' } }); flush();
    await camera.hold('SER');
    await camera.hold('ITEM');
    await camera.hold('ITEM');
    const [plain, bad, ser, edOnly, good] = camera.rows();
    fireEvent.input(camera.field(good, 'cameraRowLot'), { target: { value: 'LOT-1' } });
    fireEvent.input(camera.field(good, 'cameraRowExpiration'), { target: { value: '31122028' } });
    fireEvent.input(camera.field(edOnly, 'cameraRowExpiration'), { target: { value: '01012029' } });
    fireEvent.input(camera.field(ser, 'cameraRowLot'), { target: { value: 'S-1' } });
    fireEvent.input(camera.field(bad, 'cameraRowLot'), { target: { value: 'LOT-BAD' } });
    flush();
    expect(camera.field(plain, 'cameraRowLot')).toHaveValue('');
    fireEvent.click(camera.view.getByText('localCount.cameraFinish'));
    await waitFor(() => expect(state.toastError).toHaveBeenCalled());
    expect(document.getElementById('opname-camera')).toBeNull();
    expect(state.scan).toHaveBeenCalledTimes(5);
    expect(state.scan.mock.calls.map((call) => [call[2], call[3]])).toEqual([['ITEM', '1'], ['ITEM', '1'], ['SER', '2'], ['ITEM', '1'], ['ITEM', '1']]);
    expect(state.record).toHaveBeenCalledTimes(2);
    expect(state.record).toHaveBeenNthCalledWith(1, 1, 1, expect.anything(), { identifier: 'LOT-1', quantity: '1', mode: 'attach', expiration_date: '2028-12-31' });
    expect(state.record).toHaveBeenNthCalledWith(2, 1, 1, expect.anything(), { identifier: 'LOT-BAD', quantity: '1', mode: 'attach', expiration_date: null });
    expect(Math.max(...state.scan.mock.invocationCallOrder)).toBeLessThan(Math.min(...state.record.mock.invocationCallOrder));
    expect(state.toastError).toHaveBeenCalledOnce();
    const [message, title] = state.toastError.mock.calls[0];
    expect(title).toBe('localCount.cameraAttachFailed');
    expect(message.split('\n')).toEqual([
      'ITEM: localCount.lastScanLotRequired',
      'SER: localCount.lastScanSerialQuantity',
      'ITEM: Server refused',
    ]);
    expect(lines[0].counted_qty).toBe('4');
    expect(lines[1].counted_qty).toBe('2');
  });

  it('shows the last camera code\'s Lot/ED in the Last Scan card, so a re-save corrects rather than clears them', async () => {
    state.lockOwner = true;
    state.lines = [{ ...lotLine }] as never;
    const lines = state.lines as unknown as Array<typeof lotLine>;
    state.scan.mockImplementation(async () => ({ ok: true, data: { ...lines[0], counted_qty: String(Number(lines[0].counted_qty) + 1) } }));
    state.record.mockImplementation(async (_s: number, _l: number, _t: string, entry: { identifier: string; quantity: string; expiration_date: string | null }) => ({
      ok: true, data: { ...lines[0], tracking_entries: [{ identifier: entry.identifier, quantity: entry.quantity, expiration_date: entry.expiration_date }] },
    }));
    await openSession();
    await screen.findByPlaceholderText('localCount.scan');
    const camera = await openCamera();
    await camera.hold('ITEM');
    const [row] = camera.rows();
    fireEvent.input(camera.field(row, 'cameraRowLot'), { target: { value: 'LOT-1' } });
    fireEvent.input(camera.field(row, 'cameraRowExpiration'), { target: { value: '31122028' } });
    flush();
    fireEvent.click(camera.view.getByText('localCount.cameraFinish'));
    await waitFor(() => expect(state.record).toHaveBeenCalledOnce());
    expect(screen.getByLabelText('localCount.lastScanLot')).toHaveValue('LOT-1');
    expect(screen.getByLabelText('localCount.lastScanExpiration')).toHaveValue('31/12/2028');
  });
});
