// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const backend = vi.hoisted(() => ({ login: vi.fn(), signIn: vi.fn() }));
vi.mock('../../src/platform/api', () => ({ Api: { login: backend.login }, ApiError: Error }));
vi.mock('../../src/platform/session', () => ({ signIn: backend.signIn }));

import { SignIn } from '../../src/screens/SignIn';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  history.replaceState(null, '', '/');
});

describe('signing in from the public bot portal', () => {
  it.each([
    ['/app/home/developer/applications', '/app/home/developer/applications'],
    ['/app/home/developer/webhooks', '/app/home/developer/webhooks'],
    ['/app/invite/test-123', '/app/invite/test-123'],
    ['/app/login?next=https://example.com', '/app/'],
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
      expect(location.pathname + location.search).toBe(expected);
    } finally {
      base.remove();
      compat.remove();
    }
  });
});
