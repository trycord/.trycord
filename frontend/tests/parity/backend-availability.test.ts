import { expect, test, vi } from 'vitest';
import { isBackendFailure, readBackendHealth } from '../../src/platform/backendAvailability';

test('probes the exact selected backend without credentials or redirects', async () => {
  const request = vi.fn(async () => Response.json({ ok: true, db: 'ok' }));
  await expect(readBackendHealth('https://instance.test', request)).resolves.toEqual({ readiness: 'ready' });
  expect(request).toHaveBeenCalledWith('https://instance.test/api/health', expect.objectContaining({
    credentials: 'omit', redirect: 'error', cache: 'no-store',
  }));
});

test('access and request-limit responses do not prove an outage', async () => {
  for (const status of [401, 403, 429]) {
    expect(isBackendFailure(status)).toBe(false);
    expect((await readBackendHealth('https://instance.test', async () => new Response(null, { status }))).readiness).toBe('unknown');
  }
  expect((await readBackendHealth('https://instance.test', async () => Response.json({ ok: true }))).readiness).toBe('unknown');
});

test('uses bounded retry guidance without assuming every outage is maintenance', async () => {
  expect(await readBackendHealth('https://instance.test', async () => Response.json({ ok: false }, {
    status: 503, headers: { 'Retry-After': '10000' },
  }))).toEqual({ readiness: 'unavailable', retryAfter: 60000 });
  expect((await readBackendHealth('https://instance.test', async () => { throw new TypeError('network'); })).readiness).toBe('unavailable');
});
