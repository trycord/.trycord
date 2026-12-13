import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Api, ApiError, request } from '../../src/platform/api';
import { setApiUrl } from '../../src/platform/config';
import { writeToken } from '../../src/platform/token';

const realFetch = globalThis.fetch;
const realFormData = globalThis.FormData;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

beforeEach(() => {
  setApiUrl('http://api.test');
  writeToken(null);
});

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realFormData) globalThis.FormData = realFormData;
  setApiUrl(null);
  writeToken(null);
});

describe('the HTTP client', () => {
  it('sends the bearer token and a JSON body', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    globalThis.fetch = (async (input, init) => {
      calls.push({ url: String(input), init: init as RequestInit });
      return json({ ok: true });
    }) as typeof fetch;
    writeToken('tok-1');

    await request('POST', '/api/thing', { body: { a: 1 } });

    expect(calls[0]?.url).toBe('http://api.test/api/thing');
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer tok-1');
    expect(headers['Content-Type']).toBe('application/json');
    expect(calls[0]?.init.body).toBe('{"a":1}');
  });

  it('does not send a token when the call is anonymous', async () => {
    let headers: Record<string, string> = {};
    globalThis.fetch = (async (_input, init) => {
      headers = (init as RequestInit).headers as Record<string, string>;
      return json({ token: 'issued', user: { id: 'u1' } });
    }) as typeof fetch;
    writeToken('tok-1');

    await Api.login({ username: 'ada', password: 'secret' });
    expect(headers.Authorization).toBeUndefined();
  });

  it('leaves FormData as it is and sets no JSON content type', async () => {
    let seen: RequestInit | null = null;
    globalThis.fetch = (async (_input, init) => {
      seen = init as RequestInit;
      return json({ id: 'file-1' });
    }) as typeof fetch;
    const form = new FormData();
    form.append('file', new Blob(['x']), 'x.txt');

    await request('POST', '/api/upload', { body: form });

    const init = seen as RequestInit | null;
    expect(init?.body).toBe(form);
    const headers = (init?.headers || {}) as Record<string, string>;
    expect(headers['Content-Type']).toBeUndefined();
  });

  it('prefers the server message and keeps code, status and details', async () => {
    globalThis.fetch = (async () => json({
      error: {
        code: 'AUTH_REQUIRED',
        message: 'We could not sign you in.',
        details: { retryAfterSeconds: 30 },
      },
    }, 401)) as typeof fetch;

    const error = await request('POST', '/api/auth/login', { body: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.message).toBe('We could not sign you in.');
    expect(apiError.code).toBe('AUTH_REQUIRED');
    expect(apiError.status).toBe(401);
    expect(apiError.details).toEqual({ retryAfterSeconds: 30 });
  });

  it('falls back to a readable status message', async () => {
    globalThis.fetch = (async () => new Response('', { status: 503 })) as typeof fetch;
    const error = await request('GET', '/api/x').catch((e: unknown) => e);
    expect((error as ApiError).message).toBe('That is not available right now. Try again in a moment.');
  });

  it('reports an unreachable instance as NETWORK', async () => {
    globalThis.fetch = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
    const error = await request('GET', '/api/x').catch((e: unknown) => e);
    expect((error as ApiError).code).toBe('NETWORK');
  });
});
