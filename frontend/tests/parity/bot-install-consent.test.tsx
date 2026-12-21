// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BotInstallConsent } from '../../src/features/bot-installs/BotInstallConsent';
import { ApiError } from '../../src/platform/api';
import { loginReturnPath } from '../../src/platform/router';
import { consentAuthLink, consentReturn } from '../../src/screens/auth-continuation';
import { SignIn } from '../../src/screens/SignIn';
import { AccountAccess } from '../../src/screens/AccountAccess';

const wire = vi.hoisted(() => ({ request: vi.fn(), login: vi.fn(), verify: vi.fn(), signIn: vi.fn(), clear: vi.fn() }));
vi.mock('../../src/platform/api', async importOriginal => {
  const api = await importOriginal<typeof import('../../src/platform/api')>();
  return { ...api, request: wire.request, Api: { ...api.Api, login: wire.login, verifySecondFactor: wire.verify } };
});
vi.mock('../../src/platform/session', () => ({ signIn: wire.signIn, clearLocalSession: wire.clear }));
vi.mock('../../src/features/connection/ConnectionSelector', () => ({ ConnectionSelector: () => null }));
vi.mock('../../src/platform/legacy', () => ({}));

const code = 'a'.repeat(43);
const path = '/bot-install/' + code;
const endpoint = '/api/bot-installs/' + code;
const preview = {
  application: { id: 'public-app-id', name: 'Server Clock', description: 'Shows event times' },
  scopes: [{ name: 'messages:write', description: 'Send messages in installed communities.' }],
  targets: [{ id: 'eligible-id', name: 'Local Club' }],
  revision: 'r1', expiresAt: '2027-01-03T11:00:00Z',
  ignoredToken: 'do-not-display-test',
};
const answer = { token: 'test-login', user: { id: 'actor' } };
afterEach(() => { cleanup(); vi.resetAllMocks(); history.replaceState(null, '', '/'); });

describe('local bot installation', () => {
  it('only reads a valid code and requires explicit target selection and approval for exact permissions', async () => {
    wire.request.mockResolvedValueOnce(preview)
      .mockResolvedValueOnce({ installation: { serverId: 'eligible-id', serverName: 'Local Club' } });
    render(<BotInstallConsent code={code} />);
    await screen.findByRole('heading', { name: 'Add Server Clock' });
    expect(screen.getByText('messages:write')).toBeTruthy();
    expect(screen.getByText('Send messages in installed communities.')).toBeTruthy();
    expect(screen.queryByText('do-not-display-test')).toBeNull();
    const install = screen.getByRole('button', { name: /Install bot with/ }) as HTMLButtonElement;
    expect(install.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Community'), { target: { value: 'eligible-id' } });
    expect(wire.request.mock.calls).toEqual([['GET', endpoint, { signal: expect.any(AbortSignal) }]]);
    fireEvent.click(install);
    await screen.findByText('Installed in Local Club.');
    expect(wire.request.mock.calls[1]).toEqual(['POST', endpoint + '/accept', { body: { serverId: 'eligible-id', revision: 'r1' } }]);
    expect(screen.getByRole('link', { name: 'Open community' }).getAttribute('href')).toBe('/server/eligible-id');
  });

  it('shows a local sign-in return for stable links without requesting a preview anonymously', () => {
    const stable = 'tcba_' + code;
    render(<BotInstallConsent code={stable} signedIn={false} />);
    const next = '/bot-install/' + stable;
    expect(screen.getByRole('link', { name: 'Sign in to review' }).getAttribute('href')).toBe('/login?next=' + encodeURIComponent(next));
    expect(loginReturnPath(next)).toBe(next);
    expect(wire.request).not.toHaveBeenCalled();
  });

  it('reads and approves reusable bot links through the independent application API', async () => {
    const stable = 'tcba_' + code;
    const endpoint = '/api/bot-applications/install/' + stable;
    wire.request.mockResolvedValueOnce({ ...preview, expiresAt: undefined })
      .mockResolvedValueOnce({ installation: { serverId: 'eligible-id', serverName: 'Local Club' } });
    render(<BotInstallConsent code={stable} />);
    fireEvent.change(await screen.findByRole('combobox', { name: 'Community' }), { target: { value: 'eligible-id' } });
    expect(wire.request.mock.calls).toEqual([['GET', endpoint, { signal: expect.any(AbortSignal) }]]);
    fireEvent.click(screen.getByRole('button', { name: /Install bot with/ }));
    await screen.findByText('Installed in Local Club.');
    expect(wire.request.mock.calls[1]).toEqual(['POST', endpoint + '/accept', { body: { serverId: 'eligible-id', revision: 'r1' } }]);
  });

  it('preserves older invitation links with exactly one fixed destination and no picker', async () => {
    const fixed = 'tcbi_' + code;
    wire.request.mockResolvedValueOnce({ ...preview, destinationRestricted: true })
      .mockResolvedValueOnce({ installation: { serverId: 'eligible-id', serverName: 'Local Club' } });
    render(<BotInstallConsent code={fixed} />);
    await screen.findByRole('heading', { name: 'Specified community' });
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText('Local Club', { exact: true })).toBeTruthy();
    expect(wire.request.mock.calls).toEqual([['GET', '/api/bot-installs/' + fixed, { signal: expect.any(AbortSignal) }]]);
    fireEvent.click(screen.getByRole('button', { name: /Install bot with/ }));
    await screen.findByText('Installed in Local Club.');
  });

  it('forces a fresh review after a stale or duplicate install response', async () => {
    wire.request.mockResolvedValueOnce(preview)
      .mockRejectedValueOnce(new ApiError('CONFLICT', 'stale', 409))
      .mockResolvedValueOnce({ ...preview, revision: 'r2' });
    render(<BotInstallConsent code={code} />);
    fireEvent.change(await screen.findByLabelText('Community'), { target: { value: 'eligible-id' } });
    fireEvent.click(screen.getByRole('button', { name: /Install bot with/ }));
    await screen.findByText(/requested access has changed/);
    expect(screen.queryByLabelText('Community')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Check link again' }));
    expect((await screen.findByLabelText('Community') as HTMLSelectElement).value).toBe('');
    expect(wire.request.mock.calls.filter(([method]) => method === 'POST')).toHaveLength(1);
  });

  it('blocks malformed codes and does not offer a write where the server returned no target', async () => {
    wire.request.mockResolvedValue({ ...preview, targets: [] });
    const first = render(<BotInstallConsent code="malformed" />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(wire.request).not.toHaveBeenCalled();
    first.unmount();
    render(<BotInstallConsent code={code} />);
    await screen.findByText(/No communities are eligible/);
    expect(screen.queryByRole('button', { name: /Install bot with/ })).toBeNull();
  });
});

describe('bot install auth continuation', () => {
  it('allows only exact same-instance destination paths', () => {
    expect(loginReturnPath(path)).toBe(path);
    expect(consentReturn('/login', '?next=' + encodeURIComponent(path))).toBe(path);
    expect(consentAuthLink('/register', path)).toBe('/register?next=' + encodeURIComponent(path));
    for (const bad of [path + '/extra', '/bot-install/short', '//external.invalid' + path, 'https://other.invalid' + path, path + '?scope=admin']) {
      expect(loginReturnPath(bad)).toBeNull();
      expect(consentReturn('/register', '?next=' + encodeURIComponent(bad))).toBeNull();
    }
  });

  it('finishes sign-in with MFA before returning to consent, never accepting the install', async () => {
    history.replaceState(null, '', path);
    wire.request.mockResolvedValue({ name: 'Local' });
    wire.login.mockResolvedValue({ mfaRequired: true, challengeToken: 'test-challenge', expiresInSeconds: 30 });
    wire.verify.mockResolvedValue(answer);
    render(<SignIn />);
    expect(screen.getByRole('link', { name: 'Create account' }).getAttribute('href')).toBe('/register?next=' + encodeURIComponent(path));
    fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: 'tester' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    fireEvent.change(await screen.findByLabelText('Code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Finish signing in' }));
    await waitFor(() => expect(wire.signIn).toHaveBeenCalledWith(answer));
    expect(location.pathname).toBe(path);
    expect(wire.request.mock.calls.every(([, target]) => !target.startsWith('/api/bot-installs/'))).toBe(true);
  });

  it('resumes the exact local review after registration, without transmitting a next value to the API', async () => {
    history.replaceState(null, '', '/register?next=' + encodeURIComponent(path));
    wire.request.mockImplementation(async (method, url) => method === 'POST' ? answer
      : url === '/api/legal' ? { termsVersion: '1', privacyVersion: '1' } : { name: 'Local' });
    render(<AccountAccess mode="register" />);
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'tester' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'temporary-password' } });
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(location.pathname).toBe(path));
    const register = wire.request.mock.calls.find(([method]) => method === 'POST');
    expect(register?.[1]).toBe('/api/auth/register');
    expect(register?.[2].body).not.toHaveProperty('next');
  });
});
