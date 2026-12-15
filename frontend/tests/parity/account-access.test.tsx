// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const backend = vi.hoisted(() => ({ request: vi.fn(), verify: vi.fn(), signIn: vi.fn() }));
vi.mock('../../src/platform/api', () => ({ Api: { verifySecondFactor: backend.verify }, request: backend.request, ApiError: Error }));
vi.mock('../../src/platform/session', () => ({ signIn: backend.signIn }));

import { AccountAccess } from '../../src/screens/AccountAccess';

afterEach(() => {
  cleanup(); vi.clearAllMocks(); history.replaceState(null, '', '/');
});

describe('account access', () => {
  it('keeps the active form named independently of the decorative Ember scene', () => {
    const view = render(<AccountAccess mode="forgot" />);
    const scene = view.getByRole('complementary', { name: 'About Trycord' });
    const orbit = scene.querySelector('.tc-auth-geometry');
    expect(orbit?.getAttribute('aria-hidden')).toBe('true');
    expect(orbit?.querySelector('button, a, input, [tabindex]')).toBeNull();
    expect(view.getByRole('region', { name: /password/i }).contains(view.getByLabelText('Email'))).toBe(true);
  });

  it('labels the current instance from its public metadata without sending credentials', async () => {
    backend.request.mockResolvedValue({ name: 'Club instance' });
    const view = render(<AccountAccess mode="forgot" />);
    await view.findByText('Club instance');
    expect(backend.request).toHaveBeenCalledWith('GET', '/api/instance', expect.objectContaining({ auth: false }));
    expect(view.queryByText('Switch instance')).toBeNull();
  });

  it('does not send signup until the current legal versions are accepted', async () => {
    backend.request.mockImplementation(async (method: string, url: string) => {
      if (method === 'GET' && url === '/api/legal') return { termsVersion: '22', privacyVersion: '37' };
      return { pendingApproval: true };
    });
    const view = render(<AccountAccess mode="register" />);
    const consent = await view.findByRole('checkbox');
    const submit = view.getByRole('button', { name: 'Create account' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(view.getByLabelText('Username'), { target: { value: 'sample' } });
    fireEvent.change(view.getByLabelText('Password'), { target: { value: 'temporary-password' } });
    fireEvent.click(consent);
    fireEvent.click(submit);
    await view.findByText(/once an administrator approves/);
    expect(backend.request).toHaveBeenLastCalledWith('POST', '/api/auth/register', {
      auth: false, body: { username: 'sample', displayName: '', password: 'temporary-password', termsVersion: '22', privacyVersion: '37' },
    });
    expect(backend.signIn).not.toHaveBeenCalled();
  });

  it('completes the server’s second factor after password reset instead of creating a session early', async () => {
    history.replaceState(null, '', '/reset-password/local-test');
    backend.request.mockResolvedValue({ mfaRequired: true, challengeToken: 'challenge-local', expiresInSeconds: 30 });
    const answer = { token: 'session-local', user: { id: 'local-user' } };
    backend.verify.mockResolvedValue(answer);
    const view = render(<AccountAccess mode="reset" token="local-test" />);
    const atmosphere = view.getByRole('complementary', { name: 'About Trycord' });
    fireEvent.change(view.getByLabelText('New password'), { target: { value: 'temporary-password' } });
    fireEvent.change(view.getByLabelText('Confirm password'), { target: { value: 'nonmatching' } });
    fireEvent.click(view.getByRole('button', { name: 'Reset password' }));
    await view.findByRole('alert');
    expect(backend.request.mock.calls.every(([method]) => method !== 'POST')).toBe(true);
    fireEvent.change(view.getByLabelText('Confirm password'), { target: { value: 'temporary-password' } });
    fireEvent.click(view.getByRole('button', { name: 'Reset password' }));
    await view.findByRole('heading', { name: 'Two-step sign-in' });
    expect(location.pathname).toBe('/login');
    expect(view.getByRole('complementary', { name: 'About Trycord' })).toBe(atmosphere);
    expect(document.activeElement).toBe(view.getByLabelText('Code'));
    expect(backend.signIn).not.toHaveBeenCalled();
    fireEvent.change(view.getByLabelText('Code'), { target: { value: 'ABCDE-12345' } });
    fireEvent.click(view.getByRole('button', { name: 'Finish signing in' }));
    await waitFor(() => expect(backend.signIn).toHaveBeenCalledWith(answer));
    expect(backend.verify).toHaveBeenCalledWith({ challengeToken: 'challenge-local', code: 'ABCDE-12345' });
  });

  it('shows Frost confirmation only after the server verifies an email', async () => {
    backend.request.mockResolvedValue({ ok: true });
    const view = render(<AccountAccess mode="verify" token="local-token" />);
    const frame = view.getByRole('main');
    expect(frame.hasAttribute('data-auth-verified')).toBe(false);
    fireEvent.click(view.getByRole('button', { name: 'Verify email' }));
    await view.findByText('Email verified. You can now sign in.');
    expect(frame.getAttribute('data-auth-verified')).toBe('true');
    expect(backend.signIn).not.toHaveBeenCalled();
  });

  it('explains an incomplete verification link without a live action', () => {
    const view = render(<AccountAccess mode="verify" />);
    expect(view.getByRole('alert').textContent).toContain('incomplete');
    expect(view.queryByRole('button', { name: 'Verify email' })).toBeNull();
    expect(backend.request.mock.calls.every(([method]) => method !== 'POST')).toBe(true);
  });
});

describe('invite-specific registration returns', () => {
  it.each([
    ['/register?next=%2Finvite%2Flocal-qa', '/invite/local-qa'],
    ['/register?next=https%3A%2F%2Fexample.test%2Finvite%2Flocal-qa', '/'],
    ['/register?next=%2Finvite%2Flocal-qa%3Ftoken%3Ddonotcarry', '/'],
    ['/register?next=%2Finvite%2Flocal-qa%2Fextra', '/'],
  ])('returns from %s only to the exact local invitation', async (entry, expected) => {
    history.replaceState(null, '', entry);
    backend.request.mockImplementation(async (method: string, url: string) => {
      if (method === 'GET' && url === '/api/legal') return { termsVersion: '1', privacyVersion: '1' };
      return method === 'POST' ? { token: 'test-session', user: { id: 'local-user' } } : { name: 'Local' };
    });
    const view = render(<AccountAccess mode="register" />);
    const back = view.getByRole('link', { name: 'Back to sign in' });
    expect(back.getAttribute('href')).toBe(expected === '/' ? '/login' : '/login?next=%2Finvite%2Flocal-qa');
    fireEvent.change(view.getByLabelText('Username'), { target: { value: 'sample' } });
    fireEvent.change(view.getByLabelText('Password'), { target: { value: 'temporary-password' } });
    fireEvent.click(await view.findByRole('checkbox'));
    fireEvent.click(view.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(location.pathname).toBe(expected));
    expect(location.search).toBe('');
    expect(backend.request.mock.calls.find(([method]) => method === 'POST')?.[2].body).not.toHaveProperty('next');
  });

  it('keeps the expected sign-in destination while manual registration approval is pending', async () => {
    history.replaceState(null, '', '/register?next=%2Finvite%2Fapproval-qa');
    backend.request.mockImplementation(async (method: string, url: string) => {
      if (method === 'GET' && url === '/api/legal') return { termsVersion: '1', privacyVersion: '1' };
      return method === 'POST' ? { pendingApproval: true } : { name: 'Local' };
    });
    const view = render(<AccountAccess mode="register" />);
    fireEvent.change(view.getByLabelText('Username'), { target: { value: 'sample' } });
    fireEvent.change(view.getByLabelText('Password'), { target: { value: 'temporary-password' } });
    fireEvent.click(await view.findByRole('checkbox'));
    fireEvent.click(view.getByRole('button', { name: 'Create account' }));
    await view.findByText(/once an administrator approves/);
    expect(view.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe('/login?next=%2Finvite%2Fapproval-qa');
    expect(backend.signIn).not.toHaveBeenCalled();
  });
});
