// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';

const backend = vi.hoisted(() => ({
  recoveryEmail: vi.fn().mockResolvedValue({ email: null, emailVerified: false }),
  sessions: vi.fn(), password: vi.fn(), revokeAll: vi.fn(), applyToken: vi.fn(), clearLocalSession: vi.fn(), login: vi.fn(),
}));
vi.mock('../../src/platform/api', () => ({ Api: {
  recoveryEmailAccount: backend.recoveryEmail, sessions: backend.sessions, changePassword: backend.password, revokeAllSessions: backend.revokeAll, login: backend.login,
}, ApiError: Error }));
vi.mock('../../src/platform/session', () => ({
  applyToken: backend.applyToken, clearLocalSession: backend.clearLocalSession, signIn: vi.fn(),
  session: { subscribe: () => () => {}, get: () => signedOut },
}));
const signedOut = { status: 'signed-out', user: null, error: null };
vi.mock('../../src/screens/TwoStepSettings', () => ({ TwoStepSettings: () => null }));

import { SecuritySettings } from '../../src/screens/SecuritySettings';
import { SettingsIndex } from '../../src/screens/SettingsIndex';
import { AppearanceSettings } from '../../src/screens/AppearanceSettings';
import { SignIn } from '../../src/screens/SignIn';

afterEach(() => {
  cleanup(); vi.clearAllMocks(); localStorage.removeItem('trycord.settings.presentation.v1'); history.replaceState(null, '', '/');
});

describe('account polish', () => {
  it('finds settings using common terms without exposing dead ends', async () => {
    const view = render(<SettingsIndex />);
    fireEvent.change(view.getByRole('searchbox'), { target: { value: '2fa' } });
    expect(view.getByRole('status').textContent).toBe('1 matching section.');
    expect(view.getByRole('link', { name: /Security/ }).getAttribute('href')).toBe('/settings/security');
    fireEvent.change(view.getByRole('searchbox'), { target: { value: 'unfindable' } });
    expect(view.getByRole('status').textContent).toBe('No matching settings.');
    fireEvent.click(view.getByRole('button', { name: 'Clear search' }));
    expect(view.getAllByRole('link')).toHaveLength(6);
    expect(view.queryByRole('group', { name: 'Settings view' })).toBeNull();
    fireEvent.click(view.getByRole('link', { name: /Appearance/ }));
    expect(location.pathname).toBe('/settings/appearance');
    view.unmount();
    const appearance = render(<AppearanceSettings />);
    fireEvent.click(appearance.getByRole('button', { name: 'Advanced' }));
    appearance.unmount();
    expect(render(<SettingsIndex />).getAllByRole('link')).toHaveLength(11);
  });

  it('lets the reader reveal the password without submitting the sign-in form', () => {
    const view = render(<SignIn />);
    const password = view.getByLabelText('Password') as HTMLInputElement;
    fireEvent.change(password, { target: { value: 'temporary-password' } });
    expect(password.type).toBe('password');
    fireEvent.click(view.getByRole('button', { name: 'Show password' }));
    expect(password.type).toBe('text');
    expect(password.value).toBe('temporary-password');
    fireEvent.click(view.getByRole('button', { name: 'Hide password' }));
    expect(password.type).toBe('password');
    expect(backend.login).not.toHaveBeenCalled();
  });

  it('validates new passwords and uses the server replacement token before refreshing devices', async () => {
    backend.sessions.mockResolvedValue([]);
    backend.password.mockResolvedValue({ token: 'replacement' });
    const view = render(<SecuritySettings />);
    await view.findByText('No sessions were listed.');
    const passwordForm = within(view.getByRole('region', { name: /^Password$/ }));
    fireEvent.change(passwordForm.getByLabelText('Current password'), { target: { value: 'current' } });
    fireEvent.change(view.getByLabelText('New password'), { target: { value: 'changed' } });
    fireEvent.change(view.getByLabelText('Confirm new password'), { target: { value: 'mismatch' } });
    fireEvent.click(view.getByRole('button', { name: 'Change the password' }));
    await view.findByText('The new passwords do not match.');
    expect(backend.password).not.toHaveBeenCalled();
    fireEvent.change(view.getByLabelText('Confirm new password'), { target: { value: 'changed' } });
    fireEvent.click(view.getByRole('button', { name: 'Change the password' }));
    await waitFor(() => expect(backend.sessions).toHaveBeenCalledTimes(2));
    expect(backend.applyToken).toHaveBeenCalledWith('replacement');
    const order = backend.applyToken.mock.invocationCallOrder[0]!;
    expect(order).toBeLessThan(backend.sessions.mock.invocationCallOrder[1]!);
  });

  it('requires an explicit confirmation before ending this and all other sessions', async () => {
    backend.sessions.mockResolvedValue([]);
    backend.revokeAll.mockResolvedValue({});
    const view = render(<SecuritySettings />);
    await view.findByText('No sessions were listed.');
    fireEvent.click(view.getByRole('button', { name: 'Sign out everywhere' }));
    let modal = await view.findByRole('dialog', { name: 'Sign out everywhere?' });
    expect(backend.revokeAll).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancel' }));
    expect(backend.revokeAll).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole('button', { name: 'Sign out everywhere' }));
    modal = await view.findByRole('dialog', { name: 'Sign out everywhere?' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Sign out everywhere' }));
    await waitFor(() => expect(backend.clearLocalSession).toHaveBeenCalledOnce());
    expect(backend.revokeAll).toHaveBeenCalledOnce();
    expect(location.pathname).toBe('/login');
  });
});
