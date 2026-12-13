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
    const orbit = scene.querySelector('.tc-auth-orbit');
    expect(orbit?.getAttribute('aria-hidden')).toBe('true');
    expect(orbit?.querySelector('button, a, input, [tabindex]')).toBeNull();
    expect(view.getByRole('region', { name: /password/i }).contains(view.getByLabelText('Email'))).toBe(true);
  });

  it('can pause and resume the orbit without submitting the form', () => {
    const view = render(<AccountAccess mode="forgot" />);
    const scene = view.getByRole('complementary', { name: 'About Trycord' });
    const orbit = scene.querySelector('.tc-auth-orbit');
    const toggle = scene.querySelector('button');
    expect(toggle?.getAttribute('type')).toBe('button');
    expect(toggle?.textContent?.trim()).toBe('Pause animation');
    expect(orbit?.getAttribute('data-paused')).toBe('false');
    fireEvent.click(toggle!);
    expect(toggle?.textContent?.trim()).toBe('Resume animation');
    expect(orbit?.getAttribute('data-paused')).toBe('true');
    fireEvent.click(toggle!);
    expect(orbit?.getAttribute('data-paused')).toBe('false');
    expect(backend.request).not.toHaveBeenCalled();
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
    fireEvent.change(view.getByLabelText('New password'), { target: { value: 'temporary-password' } });
    fireEvent.change(view.getByLabelText('Confirm password'), { target: { value: 'nonmatching' } });
    fireEvent.click(view.getByRole('button', { name: 'Reset password' }));
    await view.findByRole('alert');
    expect(backend.request).not.toHaveBeenCalled();
    fireEvent.change(view.getByLabelText('Confirm password'), { target: { value: 'temporary-password' } });
    fireEvent.click(view.getByRole('button', { name: 'Reset password' }));
    await view.findByRole('heading', { name: 'Two-step sign-in' });
    expect(location.pathname).toBe('/login');
    expect(backend.signIn).not.toHaveBeenCalled();
    fireEvent.change(view.getByLabelText('Code'), { target: { value: 'ABCDE-12345' } });
    fireEvent.click(view.getByRole('button', { name: 'Finish signing in' }));
    await waitFor(() => expect(backend.signIn).toHaveBeenCalledWith(answer));
    expect(backend.verify).toHaveBeenCalledWith({ challengeToken: 'challenge-local', code: 'ABCDE-12345' });
  });

  it('explains an incomplete verification link without a live action', () => {
    const view = render(<AccountAccess mode="verify" />);
    expect(view.getByRole('alert').textContent).toContain('incomplete');
    expect(view.queryByRole('button', { name: 'Verify email' })).toBeNull();
    expect(backend.request).not.toHaveBeenCalled();
  });
});
