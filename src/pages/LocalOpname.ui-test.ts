// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createComponent, flush } from 'solid-js';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library';
import type { CountingStep as CountingStepComponent } from './opname/CountingStep';
import type { TrackingStep as TrackingStepComponent } from './opname/TrackingStep';
import ConsoleLanding from '~/routes/index';

const state = vi.hoisted(() => ({
  permissions: new Set(['opname:read', 'opname:write', 'opname:review']),
  creator: 'OWNER@example.com',
  email: 'owner@example.com',
  lockOwner: false,
  status: 'active' as 'active' | 'completed',
  lines: [] as Array<{ id: number; item_code: string; item_name: string; unit: string; tracking_type: 'unknown' | 'lot'; counted_qty: string; expected_qty: string; variance: string; tracking_entries: Array<{ identifier: string; quantity: string }>; pending_issues: Array<{ reference: string; quantity: string; approved_by: string; approved_at: string }> }>,
  remove: vi.fn(),
  navigate: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@solidjs/router', () => ({ useNavigate: () => state.navigate }));
vi.mock('~/auth', () => ({
  useAuth: () => ({
    user: () => ({ email: state.email }),
    hasPermission: (permission: string) => state.permissions.has(permission),
    hasAnyPermission: (...permissions: string[]) => permissions.some((permission) => state.permissions.has(permission)),
  }),
}));
vi.mock('~/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('~/stores/barcodeWorkspace', () => ({ useBarcodeWorkspace: () => ({ queueSummary: () => ({ rowCount: 0 }) }) }));
vi.mock('~/components/ui/toast', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: state.toastError, info: vi.fn() } }));
vi.mock('~/lib/stock-functions', () => ({
  listStockSessions: vi.fn(async () => ({ ok: true, data: { items: [], has_more: false } })),
  getStockSession: vi.fn(async () => ({ ok: true, data: { id: 1, warehouse_name: 'Warehouse', status: state.status, created_by: state.creator, locked_by: 'Other', is_lock_owner: state.lockOwner, revision: 1, source_filename: 'stock.xlsx', lines: state.lines } })),
  getStockReconciliationSession: vi.fn(async () => ({ ok: true, data: { id: 1, warehouse_name: 'Warehouse', status: state.status, created_by: state.creator, locked_by: 'Other', is_lock_owner: state.lockOwner, revision: 1, source_filename: 'stock.xlsx', lines: state.lines } })),
  deleteStockSession: state.remove,
}));
vi.mock('./opname/SessionStep', () => ({
  SessionStep: (props: { onSelectSession: (id: number) => void }) => {
    const button = document.createElement('button');
    button.textContent = 'Open session';
    button.addEventListener('click', () => props.onSelectSession(1));
    return button;
  },
}));
vi.mock('./opname/CountingStep', () => ({ CountingStep: () => null }));
vi.mock('./opname/TrackingStep', () => ({ TrackingStep: () => null }));

import { LocalOpname } from './LocalOpname';

async function openSession() {
  render(() => createComponent(LocalOpname, {}));
  fireEvent.click(screen.getByText('Open session'));
  await waitFor(() => expect(screen.getByText('Warehouse')).toBeInTheDocument());
}

beforeEach(() => {
  state.permissions = new Set(['opname:read', 'opname:write', 'opname:review']);
  state.creator = 'OWNER@example.com';
  state.email = 'owner@example.com';
  state.lockOwner = false;
  state.status = 'active';
  state.lines = [];
  state.navigate.mockReset();
  state.toastError.mockReset();
  state.remove.mockReset().mockResolvedValue({ ok: true, data: undefined });
});
afterEach(cleanup);

describe('safe export', () => {
  it('explains the unclassified item instead of downloading', async () => {
    state.status = 'completed';
    state.permissions.add('opname:export');
    state.lines = [{ id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'unknown', counted_qty: '0', expected_qty: '0', variance: '0', tracking_entries: [], pending_issues: [] }];
    await openSession();
    fireEvent.click(screen.getByText('localCount.download'));
    expect(state.toastError).toHaveBeenCalledWith('ITEM: localCount.exportUnclassified', 'localCount.toastErrorTitle');
  });
  it('explains which pending dispatch prevents export', async () => {
    state.status = 'completed';
    state.permissions.add('opname:export');
    state.lines = [{ id: 1, item_code: 'LOT', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', counted_qty: '1', expected_qty: '1', variance: '0', tracking_entries: [{ identifier: 'L1', quantity: '1' }], pending_issues: [{ reference: 'DO', quantity: '1', approved_by: 'reviewer', approved_at: '2026-01-01' }] }];
    await openSession();
    fireEvent.click(screen.getByText('localCount.download'));
    expect(state.toastError).toHaveBeenCalledWith('LOT: localCount.exportDispatchTracking', 'localCount.toastErrorTitle');
  });

  it('allows legacy completion while identifying an unclassified zero', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const complete = vi.fn();
    const props = {
      session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false },
      lines: [{ id: 1, item_code: 'ZERO', item_name: 'Zero item', unit: 'pcs', tracking_type: 'unknown', counted_qty: '0', expected_qty: '0', variance: '0', tracking_entries: [], pending_issues: [] }],
      canWrite: true, canReview: true, canTakeOver: false, canPrint: false, canExport: false,
      isExporting: false, selectedLineId: null, onComplete: complete,
    };
    render(() => createComponent(TrackingStep as never, props as never));
    expect(screen.getAllByText('localCount.unclassified').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('localCount.complete'));
    expect(complete).toHaveBeenCalledOnce();
  });
  it('lets counting staff enter a receipt for an uncounted unclassified item', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const save = vi.fn().mockResolvedValue(true);
    const props = {
      session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false },
      lines: [{ id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'unknown', counted_qty: null, expected_qty: '1', variance: null, tracking_entries: [], pending_issues: [] }],
      canWrite: true, canReview: false, canTakeOver: false, canExport: false, isExporting: false,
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
      canWrite: true, canReview: false, canTakeOver: false, canExport: false, isExporting: false, selectedLineId: 1,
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

  it('asks only once for a completed session', async () => {
    state.status = 'completed';
    await openSession();
    fireEvent.click(screen.getByText('localCount.deleteSession'));
    expect(await screen.findByText('localCount.deleteConfirmTitle')).toBeInTheDocument();
    expect(screen.queryByText('localCount.deleteUnfinishedTitle')).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('localCount.deleteSession'));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith(1, 'completed'));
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
    await waitFor(() => expect(screen.getByText('localCount.active')).toBeInTheDocument());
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
        canExport: false, isExporting: false,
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
  it('records an identifier and date without requiring tracking for ordinary scanning', async () => {
    const { CountingStep } = await vi.importActual<{ CountingStep: typeof CountingStepComponent }>('./opname/CountingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const record = vi.fn().mockResolvedValue(true);
    const scan = vi.fn().mockReturnValue(true);
    const props = {
      session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false },
      lines: [{ id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', counted_qty: null, expected_qty: '5', variance: null, tracking_entries: [], pending_issues: [] }],
      canWrite: true, canReview: false, canTakeOver: false, canPrint: false,
      scanQueue: [], scanStopped: false, events: [], onSubmitScan: scan, onRecordTracking: record,
    };
    render(() => createComponent(CountingStep as never, props as never));
    fireEvent.click(screen.getByText('localCount.captureTracking'));
    fireEvent.input(await screen.findByLabelText('localCount.colCode'), { target: { value: 'ITEM' } });
    fireEvent.input(screen.getByLabelText('localCount.identifierLabel'), { target: { value: 'LOT-1' } });
    fireEvent.input(screen.getByLabelText('localCount.expirationDate'), { target: { value: '2028-05-20' } });
    await waitFor(() => expect(screen.getByText('localCount.saveTrackingCapture')).toBeEnabled());
    fireEvent.click(screen.getByText('localCount.saveTrackingCapture'));
    await waitFor(() => expect(record).toHaveBeenCalledWith(1, { identifier: 'LOT-1', quantity: '1', mode: 'count', expiration_date: '2028-05-20' }));
    await waitFor(() => expect(screen.getByPlaceholderText('localCount.scan')).toBeEnabled());
    fireEvent.input(screen.getByPlaceholderText('localCount.scan'), { target: { value: 'ITEM' } });
    await waitFor(() => expect(screen.getByText('localCount.count')).toBeEnabled());
    fireEvent.click(screen.getByText('localCount.count'));
    expect(scan).toHaveBeenCalledWith('ITEM', '1');
  });

  it('shows missing applicable expiration as an issue on a fully identified item', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const props = {
      session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false },
      lines: [{ id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'lot', expiration_required: true, counted_qty: '1', expected_qty: '1', variance: '0', tracking_entries: [{ identifier: 'LOT', quantity: '1', expiration_date: null }], pending_issues: [] }],
      canWrite: true, canReview: false, canTakeOver: false, canExport: false, isExporting: false, selectedLineId: 1,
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
    const props = { session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false }, lines: [line], canWrite: true, canReview: false, canTakeOver: false, canExport: false, isExporting: false, selectedLineId: 1, onSaveTrackingEntries: save };
    render(() => createComponent(TrackingStep as never, props as never));
    fireEvent.click(await screen.findByText('localCount.saveAsCompleteTracking'));
    await waitFor(() => expect(save).toHaveBeenCalledWith(line, line.tracking_entries, line.tracking_entries, { mode: 'derive', expected_count: null }));
  });

  it('edits date allocations for untracked goods without changing the count', async () => {
    const { TrackingStep } = await vi.importActual<{ TrackingStep: typeof TrackingStepComponent }>('./opname/TrackingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const save = vi.fn().mockResolvedValue(true);
    const line = { id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'none', expiration_required: true, counted_qty: '3', expected_qty: '3', variance: '0', tracking_entries: [], expiration_entries: [], pending_issues: [] };
    const props = { session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false }, lines: [line], canWrite: true, canReview: false, canTakeOver: false, canExport: false, isExporting: false, selectedLineId: 1, onSaveExpirationEntries: save };
    render(() => createComponent(TrackingStep as never, props as never));
    fireEvent.input(await screen.findByLabelText('localCount.expirationAllocations'), { target: { value: '2028-01-31,2' } });
    await waitFor(() => expect(screen.getByLabelText('localCount.expirationAllocations')).toHaveValue('2028-01-31,2'));
    fireEvent.click(screen.getByText('localCount.saveExpirationAllocations'));
    await waitFor(() => expect(save).toHaveBeenCalledWith(line, [{ expiration_date: '2028-01-31', quantity: '2' }], []));
  });

  it('captures expiry during counting for an unclassified item without counting twice', async () => {
    const { CountingStep } = await vi.importActual<{ CountingStep: typeof CountingStepComponent }>('./opname/CountingStep');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const save = vi.fn().mockResolvedValue(true);
    const line = { id: 1, item_code: 'ITEM', item_name: 'Item', unit: 'pcs', tracking_type: 'unknown', expiration_required: true, counted_qty: '3', expected_qty: '3', variance: '0', tracking_entries: [], expiration_entries: [], pending_issues: [] };
    const props = { session: { id: 1, status: 'active', is_lock_owner: true, blind_mode: false }, lines: [line], canWrite: true, canReview: false, canTakeOver: false, canPrint: false, scanQueue: [], scanStopped: false, events: [], onSaveExpirationEntries: save };
    render(() => createComponent(CountingStep as never, props as never));
    fireEvent.click(screen.getByText('localCount.captureTracking'));
    fireEvent.input(await screen.findByLabelText('localCount.colCode'), { target: { value: 'ITEM' } });
    fireEvent.input(screen.getByLabelText('localCount.expirationDate'), { target: { value: '2028-01-31' } });
    await waitFor(() => expect(screen.getByText('localCount.saveTrackingCapture')).toBeEnabled());
    fireEvent.click(screen.getByText('localCount.saveTrackingCapture'));
    await waitFor(() => expect(save).toHaveBeenCalledWith(line, [{ expiration_date: '2028-01-31', quantity: '1' }], []));
  });
});
