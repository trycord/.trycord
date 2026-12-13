// Which backend the rebuild talks to, and how that answer is reached.
//
// The order is the product's, not this file's invention: the address the
// reader chose in this browser, then the build's own backend.json, then the
// origin that served the page, then the hosted default. An operator's pin
// must never be silently overridden by a hardcoded origin.

import { browserStorage, type KeyValueStorage } from './storage';

export const DEFAULT_BACKEND_URL = 'https://api.trycord.dev';

const STORAGE_KEY = 'trycord.backendUrl';

let staticBackend: string | null = null;
let staticLoaded = false;

export function plausibleUrl(value: unknown): string | null {
  if (!value) return null;
  const text = String(value).trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(text) ? text : null;
}

export function readStored(storage: KeyValueStorage = browserStorage()): string | null {
  try { return plausibleUrl(storage.getItem(STORAGE_KEY)); } catch { return null; }
}

export function setApiUrl(url: string | null, storage: KeyValueStorage = browserStorage()): string | null {
  const value = plausibleUrl(url);
  try {
    if (value) storage.setItem(STORAGE_KEY, value);
    else storage.removeItem(STORAGE_KEY);
  } catch { /* storage refused the write; the address is still returned */ }
  return value;
}

export function resetBackend(storage: KeyValueStorage = browserStorage()): void {
  try { storage.removeItem(STORAGE_KEY); } catch { /* nothing to clear */ }
}

// backend.json sits beside index.html, so under an /app mount it resolves
// against the mount rather than the origin root.
export async function loadStaticConfig(fetchImpl: typeof fetch | null = typeof fetch === 'function' ? fetch : null): Promise<string | null> {
  if (staticLoaded) return staticBackend;
  staticLoaded = true;
  if (!fetchImpl) return null;
  try {
    const res = await fetchImpl('./backend.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as { backendUrl?: unknown } | null;
    staticBackend = plausibleUrl(json?.backendUrl);
    return staticBackend;
  } catch {
    return null;
  }
}

export type BackendSource = 'stored' | 'static' | 'origin' | 'default';

export interface BackendAnswers {
  stored?: string | null;
  staticBackend?: string | null;
  servingOrigin?: string | null;
}

export interface BackendResolution {
  url: string;
  source: BackendSource;
}

// Pure, so the precedence can be proved without a browser.
export function resolveBackend(answers: BackendAnswers = {}): BackendResolution {
  const stored = answers.stored !== undefined ? answers.stored : readStored();
  if (stored) return { url: stored, source: 'stored' };
  const fromStatic = answers.staticBackend !== undefined ? answers.staticBackend : staticBackend;
  if (fromStatic) return { url: fromStatic, source: 'static' };
  const origin = answers.servingOrigin !== undefined ? answers.servingOrigin : servingOrigin();
  if (origin) return { url: origin, source: 'origin' };
  return { url: DEFAULT_BACKEND_URL, source: 'default' };
}

export function servingOrigin(): string | null {
  try {
    const protocol = String(globalThis.location?.protocol || '').toLowerCase();
    if (protocol !== 'http:' && protocol !== 'https:') return null;
    return plausibleUrl(globalThis.location.origin);
  } catch {
    return null;
  }
}

export function backendUrl(): string {
  return resolveBackend().url;
}

export function backendSource(): BackendSource {
  return resolveBackend().source;
}

// Tests only: forget the cached static config between cases.
export function resetStaticConfigForTests(): void {
  staticBackend = null;
  staticLoaded = false;
}
