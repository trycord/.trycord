import { describe, expect, it } from 'vitest';

import {
  forgetToken, originOf, readToken, tokenClaims, writeToken,
} from '../../src/platform/token';
import type { KeyValueStorage } from '../../src/platform/storage';

function memoryStorage(): KeyValueStorage & { keys: () => string[] } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
    keys: () => [...map.keys()],
  };
}

function fakeJwt(payload: object): string {
  return 'header.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.signature';
}

describe('the session token', () => {
  it('files each session under the origin that issued it', () => {
    const storage = memoryStorage();
    writeToken('one', 'https://one.test/some/path', storage);
    writeToken('two', 'https://two.test', storage);

    expect(storage.keys().sort()).toEqual([
      'trycord.token.https://one.test',
      'trycord.token.https://two.test',
    ]);
    expect(readToken('https://one.test', storage)).toBe('one');
    expect(readToken('https://two.test', storage)).toBe('two');

    forgetToken('https://one.test', storage);
    expect(readToken('https://one.test', storage)).toBeNull();
    expect(readToken('https://two.test', storage)).toBe('two');
  });

  it('clears a session when written null', () => {
    const storage = memoryStorage();
    writeToken('one', 'https://one.test', storage);
    writeToken(null, 'https://one.test', storage);
    expect(readToken('https://one.test', storage)).toBeNull();
  });

  it('reads claims without trusting them', () => {
    expect(tokenClaims(fakeJwt({ sub: 'u1', sv: 3 }))).toEqual({ sub: 'u1', sv: 3 });
    expect(tokenClaims('not-a-jwt')).toBeNull();
    expect(tokenClaims(null)).toBeNull();
  });

  it('keeps a raw address that is not a URL', () => {
    expect(originOf('https://x.test/a/b')).toBe('https://x.test');
    expect(originOf('local')).toBe('local');
  });
});
