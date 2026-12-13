// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { Api } from '../../src/platform/api';
import { AccountDataSettings } from '../../src/screens/AccountDataSettings';
import { TwoStepSettings } from '../../src/screens/TwoStepSettings';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('account actions', () => {
  it('creates and cancels an erasure request without claiming immediate deletion', async () => {
    vi.spyOn(Api, 'deletionRequest').mockResolvedValue({ request: null });
    const create = vi.spyOn(Api, 'requestDeletion').mockResolvedValue({
      request: { id: 'one', status: 'DELETION_REQUESTED' },
    });
    const cancel = vi.spyOn(Api, 'cancelDeletion').mockResolvedValue({
      request: { id: 'one', status: 'CANCELLED' },
    });
    const view = render(<AccountDataSettings />);
    fireEvent.click(await view.findByRole('button', { name: 'Request account deletion' }));
    const submit = view.getByRole('button', { name: 'Send deletion request' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(view.getByLabelText('Current password'), { target: { value: 'sample-password' } });
    fireEvent.change(view.getByLabelText('Type DELETE to confirm'), { target: { value: 'delete' } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(view.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
    fireEvent.click(submit);
    await view.findByText('Request: Awaiting review.');
    expect(create).toHaveBeenCalledWith({ password: 'sample-password', confirm: 'DELETE', reason: undefined });
    fireEvent.click(view.getByRole('button', { name: 'Cancel deletion request' }));
    expect(cancel).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole('button', { name: 'Withdraw request' }));
    await view.findByText('Request: Cancelled.');
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('enrolls against setup and enable contracts and clears the first password before confirmation', async () => {
    vi.spyOn(Api, 'twoFactorStatus').mockResolvedValue({ enabled: false });
    const setup = vi.spyOn(Api, 'twoFactorSetup').mockResolvedValue({ secret: 'AAAA2222' });
    const enable = vi.spyOn(Api, 'twoFactorEnable').mockResolvedValue({ recoveryCodes: ['CODE1-CODE2'] });
    const view = render(<TwoStepSettings />);
    fireEvent.click(await view.findByRole('button', { name: 'Set up two-step sign-in' }));
    fireEvent.change(view.getByLabelText('Confirm your password'), { target: { value: 'sample-password' } });
    fireEvent.click(view.getByRole('button', { name: 'Get setup key' }));
    await view.findByText('AAAA2222');
    expect((view.getByLabelText('Confirm your password') as HTMLInputElement).value).toBe('');
    fireEvent.change(view.getByLabelText('Confirm your password'), { target: { value: 'sample-password' } });
    fireEvent.change(view.getByLabelText('Six digits from your authenticator'), { target: { value: '012345' } });
    fireEvent.click(view.getByRole('button', { name: 'Turn on two-step' }));
    await view.findByRole('list', { name: 'Recovery codes' });
    expect(setup).toHaveBeenCalledWith('sample-password');
    expect(enable).toHaveBeenCalledWith('sample-password', '012345');
    expect(view.queryByText('AAAA2222')).toBeNull();
  });

  it('does not request a new credential when the account became enrolled in another tab', async () => {
    vi.spyOn(Api, 'twoFactorStatus').mockResolvedValueOnce({ enabled: false })
      .mockResolvedValueOnce({ enabled: true });
    const setup = vi.spyOn(Api, 'twoFactorSetup');
    const view = render(<TwoStepSettings />);
    fireEvent.click(await view.findByRole('button', { name: 'Set up two-step sign-in' }));
    fireEvent.change(view.getByLabelText('Confirm your password'), { target: { value: 'sample-password' } });
    fireEvent.click(view.getByRole('button', { name: 'Get setup key' }));
    await waitFor(() => expect(view.getByRole('alert').textContent).toContain('already on'));
    expect(setup).not.toHaveBeenCalled();
  });
});
