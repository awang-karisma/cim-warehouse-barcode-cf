// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createComponent } from 'solid-js';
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
