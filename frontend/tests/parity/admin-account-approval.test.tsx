// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ approvals: vi.fn(), approveAccount: vi.fn(), enforceUser: vi.fn() }));
vi.mock('../../src/platform/platformAdminApi', () => ({ platformAdminApi: api }));

import { AdminAccountApproval } from '../../src/screens/AdminAccountApproval';
import { AdminAccountEnforcement } from '../../src/screens/AdminAccountEnforcement';

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const account = { id: 'target', label: 'Fixture account' };

it('does not even request approval data for staff without the approval permission', () => {
  const view = render(<AdminAccountApproval {...account} canManage={false} onSaved={vi.fn()} />);
  expect(view.container.children).toHaveLength(0);
  expect(api.approvals).not.toHaveBeenCalled();
});

it.each([{ enabled: false, pending: [{ id: 'target' }] }, { enabled: true, pending: [{ id: 'different' }] }])(
  'hides the action unless the account is present in the enabled approval queue (%j)', async response => {
    api.approvals.mockResolvedValue(response);
    const view = render(<AdminAccountApproval {...account} canManage onSaved={vi.fn()} />);
    await waitFor(() => expect(view.queryByRole('status')).toBeNull());
    expect(view.queryByRole('button', { name: 'Review account approval' })).toBeNull();
    expect(api.approveAccount).not.toHaveBeenCalled();
  });

it('only approves the exact account after confirmation and preserves a real failure', async () => {
  api.approvals.mockResolvedValue({ enabled: true, pending: [{ id: 'other' }, { id: 'target' }] });
  api.approveAccount.mockRejectedValueOnce(new Error('Approval was refused.'));
  api.approveAccount.mockResolvedValueOnce({ ok: true });
  const saved = vi.fn();
  const view = render(<AdminAccountApproval {...account} canManage onSaved={saved} />);
  fireEvent.click(await view.findByRole('button', { name: 'Review account approval' }));
  fireEvent.click(view.getByRole('button', { name: 'Cancel' }));
  expect(api.approveAccount).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole('button', { name: 'Review account approval' }));
  fireEvent.click(view.getByRole('button', { name: 'Approve account' }));
  await view.findByText('Approval was refused.');
  expect(saved).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole('button', { name: 'Approve account' }));
  await waitFor(() => expect(saved).toHaveBeenCalledExactlyOnceWith('Registration approved.'));
  expect(api.approveAccount.mock.calls).toEqual([['target'], ['target']]);
  expect(view.queryByRole('button', { name: 'Review account approval' })).toBeNull();
});

it('preserves bounded account suspensions and sends the selected duration unchanged', async () => {
  api.enforceUser.mockResolvedValue({ ok: true });
  const saved = vi.fn();
  const view = render(<AdminAccountEnforcement {...account} canEnforce canLift={false} onSaved={saved} />);
  fireEvent.click(view.getByRole('button', { name: 'Suspend' }));
  expect(view.getByText(/must have an end time/)).toBeTruthy();
  fireEvent.change(view.getByLabelText('Reason'), { target: { value: 'Fixture' } });
  const duration = view.getByLabelText('Duration in hours');
  fireEvent.change(duration, { target: { value: '8761' } });
  expect((view.getByRole('button', { name: 'Confirm suspend' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(duration, { target: { value: '24' } });
  fireEvent.click(view.getByRole('button', { name: 'Confirm suspend' }));
  await waitFor(() => expect(saved).toHaveBeenCalledExactlyOnceWith('Account suspended.'));
  expect(api.enforceUser).toHaveBeenCalledExactlyOnceWith('target', {
    actionType: 'SUSPENSION', reason: 'Fixture', expiresInHours: 24,
  });
});
