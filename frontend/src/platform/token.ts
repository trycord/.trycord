// The session token, filed under the origin that issued it.
//
// A session belongs to one instance. One global key would hand the previous
// instance's bearer token to whatever address the reader picked next, so the
// key carries the origin - the same contract the existing client has.

import { backendUrl } from './config';
import { browserStorage, type KeyValueStorage } from './storage';

const TOKEN_PREFIX = 'trycord.token.';

let onSessionRejected: (() => void) | null = null;

export function observeSessionRejection(handler: () => void): void {
  onSessionRejected = handler;
}

export function rejectCurrentSession(token: string, backend: string): void {
  if (tokenKey(backend) === tokenKey(backendUrl()) && readToken(backend) === token) onSessionRejected?.();
}


export function originOf(url: string): string {
  try { return new URL(url).origin; } catch { return String(url || ''); }
}

export function tokenKey(backend: string): string {
  return TOKEN_PREFIX + originOf(backend);
}

export function readToken(
  backend: string = backendUrl(),
  storage: KeyValueStorage = browserStorage(),
): string | null {
  try { return storage.getItem(tokenKey(backend)); } catch { return null; }
}

export function writeToken(
  value: string | null,
  backend: string = backendUrl(),
  storage: KeyValueStorage = browserStorage(),
): void {
  try {
    const key = tokenKey(backend);
    if (value) storage.setItem(key, value);
    else storage.removeItem(key);
  } catch { /* storage disabled: the session lives in memory for this tab */ }
}

export function forgetToken(backend: string, storage: KeyValueStorage = browserStorage()): void {
  try { storage.removeItem(tokenKey(backend)); } catch { /* nothing to forget */ }
}

// The token's own claims, read but never trusted: used only to recognise
// "this event is about my session", never for authorization.
export function tokenClaims(value: string | null): Record<string, unknown> | null {
  if (!value) return null;
  try {
    const part = String(value).split('.')[1];
    if (!part) return null;
    const padded = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  } catch {
    return null;
  }
}
