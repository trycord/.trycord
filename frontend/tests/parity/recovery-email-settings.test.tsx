// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { Api } from '../../src/platform/api';
import { SecuritySettings } from '../../src/screens/SecuritySettings';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('recovery email settings', () => {
  it('only changes displayed email after the owner refreshes verified server state', async () => {
    vi.spyOn(Api, 'twoFactorStatus').mockResolvedValue({ enabled: true });
    vi.spyOn(Api, 'sessions').mockResolvedValue([]);
    const current = vi.spyOn(Api, 'recoveryEmailAccount').mockResolvedValue({ email: 'old@example.com', emailVerified: true });
    const change = vi.spyOn(Api, 'changeRecoveryEmail').mockResolvedValue({ ok: true });
    const page = render(<SecuritySettings />);
    const section = within(page.getByRole('region', { name: 'Recovery email' }));
    await section.findByText(/old@example.com/);
    fireEvent.change(section.getByLabelText('New recovery email'), { target: { value: 'new@example.com' } });
    fireEvent.change(section.getByLabelText('Current password'), { target: { value: 'fixture-password' } });
    fireEvent.click(section.getByRole('button', { name: 'Send verification link' }));
    await section.findByText(/Check the requested inbox/);
    expect(change).toHaveBeenCalledExactlyOnceWith({ newEmail: 'new@example.com', currentPassword: 'fixture-password' });
    expect(section.getByText(/old@example.com/)).toBeTruthy();
    expect(section.queryByText(/new@example.com/)).toBeNull();
    expect((section.getByLabelText('Current password') as HTMLInputElement).value).toBe('');
    current.mockResolvedValue({ email: 'new@example.com', emailVerified: true });
    fireEvent.click(section.getByRole('button', { name: 'Refresh address' }));
    await section.findByText(/new@example.com/);
  });

  it('does not claim email was submitted when the provider rejects the request', async () => {
    vi.spyOn(Api, 'twoFactorStatus').mockResolvedValue({ enabled: true });
    vi.spyOn(Api, 'sessions').mockResolvedValue([]);
    vi.spyOn(Api, 'recoveryEmailAccount').mockResolvedValue({ email: null, emailVerified: false });
    vi.spyOn(Api, 'changeRecoveryEmail').mockRejectedValue(new Error('The instance could not send a verification email.'));
    const page = render(<SecuritySettings />);
    const section = within(page.getByRole('region', { name: 'Recovery email' }));
    await section.findByText('Not set');
    fireEvent.change(section.getByLabelText('New recovery email'), { target: { value: 'new@example.com' } });
    fireEvent.change(section.getByLabelText('Current password'), { target: { value: 'fixture-password' } });
    fireEvent.click(section.getByRole('button', { name: 'Send verification link' }));
    await section.findByRole('alert');
    expect(section.queryByText(/Check the requested inbox/)).toBeNull();
    expect(section.getByText('Not set')).toBeTruthy();
    expect((section.getByLabelText('Current password') as HTMLInputElement).value).toBe('');
  });
});
