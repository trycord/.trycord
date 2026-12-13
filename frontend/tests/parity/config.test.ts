import { describe, expect, it, vi } from 'vitest';

import {
  backendUrl, chooseHealthyBackend, connectionEndpoints, DEFAULT_BACKEND_URL, loadStaticConfig, plausibleUrl, readStored,
  resetStaticConfigForTests, resolveBackend, setApiUrl,
} from '../../src/platform/config';
import type { KeyValueStorage } from '../../src/platform/storage';

function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
  };
}

describe('the backend address', () => {
  it('accepts only plausible http(s) addresses, normalized', () => {
    expect(plausibleUrl(' https://api.trycord.dev/// ')).toBe('https://api.trycord.dev');
    expect(plausibleUrl('http://localhost:9971')).toBe('http://localhost:9971');
    expect(plausibleUrl('ftp://example.test')).toBeNull();
    expect(plausibleUrl('api.trycord.dev')).toBeNull();
    expect(plausibleUrl('')).toBeNull();
    expect(plausibleUrl(null)).toBeNull();
  });

  it('prefers the stored address, then the build, then the serving origin, then the default', () => {
    expect(resolveBackend({
      stored: 'https://stored.test',
      staticBackend: 'https://static.test',
      servingOrigin: 'https://origin.test',
    })).toEqual({ url: 'https://stored.test', source: 'stored' });

    expect(resolveBackend({
      stored: null, staticBackend: 'https://static.test', servingOrigin: 'https://origin.test',
    })).toEqual({ url: 'https://static.test', source: 'static' });

    expect(resolveBackend({
      stored: null, staticBackend: null, servingOrigin: 'https://origin.test',
    })).toEqual({ url: 'https://origin.test', source: 'origin' });

    expect(resolveBackend({ stored: null, staticBackend: null, servingOrigin: null }))
      .toEqual({ url: DEFAULT_BACKEND_URL, source: 'default' });
  });

  it('round-trips the stored address without keeping an old one', () => {
    const storage = memoryStorage();
    setApiUrl('https://my.instance', storage);
    expect(readStored(storage)).toBe('https://my.instance');
    setApiUrl(null, storage);
    expect(readStored(storage)).toBeNull();
  });

  it('reads backend.json only when it carries a plausible address', async () => {
    resetStaticConfigForTests();
    expect(await loadStaticConfig(async () => new Response(
      JSON.stringify({ backendUrl: 'https://from-file.test/' }), { status: 200 },
    ))).toBe('https://from-file.test');

    resetStaticConfigForTests();
    expect(await loadStaticConfig(async () => new Response('not json', { status: 200 }))).toBeNull();

    resetStaticConfigForTests();
    expect(await loadStaticConfig(async () => new Response('{}', { status: 500 }))).toBeNull();
    resetStaticConfigForTests();
  });

  it('keeps the hosted selector available without fetching backend.json', async () => {
    resetStaticConfigForTests();
    const node = {
      getAttribute: () => 'application/json',
      textContent: JSON.stringify({ backendUrl: 'https://primary.test', connectionSelector: true,
        fallbackUrls: ['https://backup.test', 'http://not-https.test'] }),
    };
    vi.stubGlobal('document', { getElementById: () => node });
    const fetchImpl = vi.fn(async () => { throw new Error('asset unreachable'); });
    try {
      expect(await loadStaticConfig(fetchImpl)).toBe('https://primary.test');
      expect(connectionEndpoints()).toEqual(['https://primary.test', 'https://backup.test']);
      expect(fetchImpl).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); resetStaticConfigForTests(); }
  });

  it('probes opt-in endpoints in order without credentials and picks the healthy backup', async () => {
    resetStaticConfigForTests();
    try {
      await loadStaticConfig(async () => Response.json({
        backendUrl: 'https://primary.test', connectionSelector: true,
        fallbackUrls: ['https://backup.test/', 'https://primary.test/', 'http://insecure.test',
          'https://user:password@other.test', 'https://other.test/path'],
      }));
      expect(connectionEndpoints()).toEqual(['https://primary.test', 'https://backup.test']);
      const visited: string[] = [];
      await chooseHealthyBackend(async (request, init) => {
        expect(init?.credentials).toBe('omit');
        expect(init?.redirect).toBe('error');
        visited.push(String(request));
        return visited.length === 1 ? new Response(null, { status: 503 }) : Response.json({ ok: true, db: 'ok' });
      });
      expect(visited).toEqual(['https://primary.test/api/health', 'https://backup.test/api/health']);
      expect(backendUrl()).toBe('https://backup.test');
      expect(readStored()).toBeNull();
    } finally { resetStaticConfigForTests(); }
  });

  it('takes the primary when healthy and respects explicit pins without probing', async () => {
    resetStaticConfigForTests();
    try {
      await loadStaticConfig(async () => Response.json({
        backendUrl: 'https://primary.test', connectionSelector: true,
        fallbackUrls: ['https://backup.test'],
      }));
      const visited: string[] = [];
      await chooseHealthyBackend(async (request) => {
        visited.push(String(request));
        return Response.json({ ok: true, db: 'ok' });
      });
      expect(visited).toEqual(['https://primary.test/api/health']);
      setApiUrl('https://backup.test');
      await chooseHealthyBackend(async (request) => {
        visited.push(String(request));
        return Response.json({ ok: true, db: 'ok' });
      });
      expect(visited).toHaveLength(1);
      expect(backendUrl()).toBe('https://backup.test');
    } finally { setApiUrl(null); resetStaticConfigForTests(); }
  });

  it('does not make the user wait for a stalled primary before using the healthy backup', async () => {
    resetStaticConfigForTests();
    vi.useFakeTimers();
    try {
      await loadStaticConfig(async () => Response.json({
        backendUrl: 'https://primary.test', connectionSelector: true,
        fallbackUrls: ['https://backup.test'],
      }));
      let primarySignal: AbortSignal | null | undefined;
      const visited: string[] = [];
      const boot = chooseHealthyBackend((request, init) => {
        visited.push(String(request));
        if (visited.length === 1) {
          primarySignal = init?.signal;
          return new Promise(() => {});
        }
        return Promise.resolve(Response.json({ ok: true, db: 'ok' }));
      });
      await vi.advanceTimersByTimeAsync(349);
      expect(visited).toEqual(['https://primary.test/api/health']);
      await vi.advanceTimersByTimeAsync(1);
      await boot;
      expect(visited).toEqual(['https://primary.test/api/health', 'https://backup.test/api/health']);
      expect(backendUrl()).toBe('https://backup.test');
      expect(primarySignal?.aborted).toBe(true);
    } finally { vi.useRealTimers(); resetStaticConfigForTests(); }
  });

  it('bounds startup even when none of the opt-in endpoints responds', async () => {
    resetStaticConfigForTests();
    vi.useFakeTimers();
    try {
      await loadStaticConfig(async () => Response.json({
        backendUrl: 'https://primary.test', connectionSelector: true,
        fallbackUrls: ['https://backup.test'],
      }));
      const boot = chooseHealthyBackend(() => new Promise(() => {}));
      await vi.advanceTimersByTimeAsync(2_850);
      await boot;
      expect(backendUrl()).toBe('https://primary.test');
    } finally { vi.useRealTimers(); resetStaticConfigForTests(); }
  });

  it('keeps existing self-hosted and packaged defaults without the opt-in flag', async () => {
    resetStaticConfigForTests();
    try {
      await loadStaticConfig(async () => Response.json({
        backendUrl: 'https://operator.test', fallbackUrls: ['https://backup.test'],
      }));
      const visited: string[] = [];
      await chooseHealthyBackend(async (request) => {
        visited.push(String(request));
        return Response.json({ ok: true, db: 'ok' });
      });
      expect(connectionEndpoints()).toEqual([]);
      expect(visited).toEqual([]);
      expect(backendUrl()).toBe('https://operator.test');
    } finally { resetStaticConfigForTests(); }
  });
});
