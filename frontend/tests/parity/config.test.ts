import { describe, expect, it } from 'vitest';

import {
  DEFAULT_BACKEND_URL, loadStaticConfig, plausibleUrl, readStored,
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
});
