import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { request } from '../../src/platform/api';
import { clearLocalSession, session, signIn, applyToken } from '../../src/platform/session';
import { readToken } from '../../src/platform/token';

const user = { id: 'alice', username: 'alice', displayName: 'Alice', isAdmin: false };
const refused = (code: string, status = 401) => Response.json({ error: { code, message: 'Rejected' } }, { status });

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  clearLocalSession();
  signIn({ user, token: 'current-test-token' });
});

afterEach(() => { clearLocalSession(); vi.unstubAllGlobals(); });

describe('session expiry during app use', () => {
  it.each(['AUTH_REQUIRED', 'SESSION_REVOKED'])('ends the matching authenticated session on %s', async code => {
    vi.stubGlobal('fetch', vi.fn(async () => refused(code)));
    await expect(request('GET', '/api/users/me')).rejects.toMatchObject({ status: 401, code });
    expect(session.get()).toMatchObject({ status: 'signed-out', user: null, error: 'Your session ended. Sign in again to continue.' });
    expect(readToken()).toBeNull();
  });

  it('does not sign out for a rejected public recovery token or a forbidden action', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(refused('AUTH_REQUIRED'))
      .mockResolvedValueOnce(refused('PERMISSION_DENIED', 403)));
    await expect(request('POST', '/api/auth/verify-email', { auth: false, body: { token: 'test-link' } })).rejects.toMatchObject({ status: 401 });
    await expect(request('GET', '/api/admin/config')).rejects.toMatchObject({ status: 403 });
    expect(readToken()).toBe('current-test-token');
    expect(session.get().status).toBe('signed-in');
  });

  it('ignores a rejection for a token that was replaced while the request was in flight', async () => {
    let finish!: (value: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { finish = resolve; })));
    const waiting = request('GET', '/api/users/me');
    applyToken('replacement-test-token');
    finish(refused('SESSION_REVOKED'));
    await expect(waiting).rejects.toMatchObject({ status: 401 });
    expect(readToken()).toBe('replacement-test-token');
    expect(session.get().status).toBe('signed-in');
  });

  it('keeps the editor signed in if only the draft operation returned 401', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(refused('AUTH_REQUIRED')).mockResolvedValueOnce(Response.json(user));
    vi.stubGlobal('fetch', fetcher);
    await expect(request('PUT','/api/admin/pages/terms',{body:{title:'test'}})).rejects.toMatchObject({code:'DRAFT_AUTH'});
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[1]?.[0])).toContain('/api/users/me');
    expect(readToken()).toBe('current-test-token');
    expect(session.get().status).toBe('signed-in');
  });
  it('does not expire a draft session on database pressure or replay the write', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(refused('DATABASE_BUSY',503));
    vi.stubGlobal('fetch', fetcher);
    await expect(request('PUT','/api/admin/pages/terms',{body:{title:'test'}})).rejects.toMatchObject({code:'DATABASE_BUSY'});
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(session.get().status).toBe('signed-in');
  });
  it('genuine expiry during a draft write still signs out once', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(refused('AUTH_REQUIRED')).mockResolvedValueOnce(refused('AUTH_REQUIRED')));
    await expect(request('PUT','/api/admin/pages/terms')).rejects.toMatchObject({code:'DRAFT_AUTH'});
    expect(readToken()).toBeNull();
    expect(session.get().status).toBe('signed-out');
  });
});
