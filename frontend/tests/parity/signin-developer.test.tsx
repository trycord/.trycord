// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const backend = vi.hoisted(() => ({ login: vi.fn(), verifySecondFactor: vi.fn(), signIn: vi.fn() }));
vi.mock('../../src/platform/api', () => ({ Api: { login: backend.login, verifySecondFactor: backend.verifySecondFactor }, ApiError: Error }));
vi.mock('../../src/platform/session', () => ({ signIn: backend.signIn }));

import { SignIn } from '../../src/screens/SignIn';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  history.replaceState(null, '', '/');
});

describe('signing in from the public bot portal', () => {
  it('links refused sign-in to the matching private appeal', async () => {
    const id = 'a0b1c2d3-1234-4321-89ab-cd1234567890';
    backend.login.mockRejectedValue(Object.assign(new Error('Account suspended.'), {
      code: 'ACCOUNT_ENFORCED', details: { actionId: id },
    }));
    const view = render(<SignIn />);
    fireEvent.change(view.getByLabelText('Username or email'), { target: { value: 'sample' } });
    fireEvent.change(view.getByLabelText('Password'), { target: { value: 'test-only' } });
    fireEvent.click(view.getByRole('button', { name: 'Sign in' }));
    expect((await view.findByRole('link', { name: /submit an appeal ticket/i })).getAttribute('href'))
      .toBe('/support/tickets#appeal=' + id);
  });

  it('keeps the local invitation on the create-account link, but drops absolute destinations', () => {
    history.replaceState(null, '', '/invite/hello-qa');
    const view = render(<SignIn />);
    expect(view.getByRole('link', { name: 'Create account' }).getAttribute('href')).toBe('/register?next=%2Finvite%2Fhello-qa');
    history.replaceState(null, '', '/login?next=https%3A%2F%2Foutside.example%2Finvite%2Fhello-qa');
    view.rerender(<SignIn />);
    expect(view.getByRole('link', { name: 'Create account' }).getAttribute('href')).toBe('/register');
  });

  it.each([
    ['/app/home/developer/applications', '/app/home/developer/applications'],
    ['/app/home/developer/webhooks', '/app/home/developer/webhooks'],
    ['/app/invite/test-123', '/app/invite/test-123'],
    ['/app/login?next=https://example.com', '/app/'],
    ['/app/settings/encryption', '/app/settings/encryption'],
    ['/app/admin', '/app/admin'],
    ['/app/admin/federation', '/app/admin/federation'],
    ['/app/admin?next=https://example.com#ignore', '/app/admin'],
    ['/app/settings/encryption?key=fixture#setting-recovery', '/app/settings/encryption#setting-recovery'],
    ['/app/settings/encryption#unrecognized-fragment', '/app/settings/encryption'],
    ['/app/login?next=%2Fapp%2Fsettings%2Fencryption%23setting-devices', '/app/settings/encryption#setting-devices'],
    ['/app/login?next=%2Fapp%2Fsettings%2Fsecurity%23setting-recovery', '/app/'],
    ['/app/two-step', '/app/settings/security#setting-two-step'],
    ['/app/login?next=%2Fapp%2Ftwo-step', '/app/settings/security#setting-two-step'],
    ['/app/login?next=%2Fsupport%2Ftickets', '/app/home/support/tickets'],
    ['/app/login?next=%2Fsupport%2Ftickets%23support-ticket-history', '/app/home/support/tickets#support-ticket-history'],
    ['/app/login?next=%2Fsupport%2Ftickets%23evil', '/app/'],
    ['/app/home/developer/not-a-section', '/app/'],
  ])('continues %s only if it is a supported internal screen', async (entry, expected) => {
    const base = document.createElement('base');
    base.setAttribute('href', '/app/');
    document.head.append(base);
    // Stock single-origin and mounted deployments use the existing home prefix.
    const compat = document.createElement('meta');
    compat.name = 'trycord-history';
    compat.content = 'legacy-server';
    document.head.append(compat);
    try {
      history.replaceState(null, '', entry);
      backend.login.mockResolvedValue({ token: 'test-only', user: { id: 'preview' } });
      const { getByLabelText, getByRole } = render(<SignIn />);
      fireEvent.change(getByLabelText('Username or email'), { target: { value: 'preview' } });
      fireEvent.change(getByLabelText('Password'), { target: { value: 'test-only' } });
      fireEvent.click(getByRole('button', { name: 'Sign in' }));
      await waitFor(() => expect(backend.signIn).toHaveBeenCalledOnce());
      expect(location.pathname + location.search + location.hash).toBe(expected);
    } finally {
      base.remove();
      compat.remove();
    }
  });

  it('only returns to encryption recovery after the two-step challenge succeeds', async () => {
    history.replaceState(null, '', '/settings/encryption#setting-recovery');
    backend.login.mockResolvedValue({ mfaRequired: true, challengeToken: 'challenge-fixture' });
    backend.verifySecondFactor.mockRejectedValueOnce(new Error('Invalid code.'));
    backend.verifySecondFactor.mockResolvedValueOnce({ token: 'test-only', user: { id: 'preview' } });
    const view = render(<SignIn />);
    fireEvent.change(view.getByLabelText('Username or email'), { target: { value: 'preview' } });
    fireEvent.change(view.getByLabelText('Password'), { target: { value: 'test-only' } });
    fireEvent.click(view.getByRole('button', { name: 'Sign in' }));
    await view.findByRole('heading', { name: 'Two-step sign-in' });
    fireEvent.change(view.getByLabelText('Code'), { target: { value: '123456' } });
    fireEvent.click(view.getByRole('button', { name: 'Finish signing in' }));
    await view.findByText('Invalid code.');
    expect(backend.signIn).not.toHaveBeenCalled();
    fireEvent.change(view.getByLabelText('Code'), { target: { value: '654321' } });
    fireEvent.click(view.getByRole('button', { name: 'Finish signing in' }));
    await waitFor(() => expect(backend.signIn).toHaveBeenCalledOnce());
    expect(location.pathname + location.hash).toBe('/settings/encryption#setting-recovery');
  });
});
