// Browser choices take precedence over deployment and same-origin defaults.

import { browserStorage, type KeyValueStorage } from './storage';

export const DEFAULT_BACKEND_URL = 'https://api.trycord.dev';

const STORAGE_KEY = 'trycord.backendUrl';

let staticBackend: string | null = null;
let staticLoaded = false;
let configuredEndpoints: string[] = [];
let automaticBackend: string | null = null;

function httpsOrigin(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password &&
      url.pathname === '/' && !url.search && !url.hash ? url.origin : null;
  } catch { return null; }
}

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
    const json = (await res.json()) as { backendUrl?: unknown; connectionSelector?: unknown; fallbackUrls?: unknown } | null;
    staticBackend = plausibleUrl(json?.backendUrl);
    const primary = httpsOrigin(json?.backendUrl);
    if (json?.connectionSelector === true && primary && Array.isArray(json.fallbackUrls)) {
      const backups = [...new Set(json.fallbackUrls.map(httpsOrigin).filter(
        (url): url is string => url !== null && url !== primary,
      ))];
      if (backups.length) configuredEndpoints = [primary, ...backups];
    }
    return staticBackend;
  } catch {
    return null;
  }
}

export function connectionEndpoints(): readonly string[] {
  return configuredEndpoints.slice();
}

export async function chooseHealthyBackend(fetchImpl: typeof fetch = fetch): Promise<void> {
  if (readStored() || !configuredEndpoints.length) return;
  for (const origin of configuredEndpoints) {
    try {
      const answer = await fetchImpl(origin + '/api/health', {
        cache: 'no-store', credentials: 'omit', redirect: 'error',
        signal: AbortSignal.timeout(2500),
      });
      if (!answer.ok) continue;
      const status = (await answer.json()) as { ok?: unknown; db?: unknown } | null;
      if (status?.ok === true && status.db === 'ok') {
        automaticBackend = origin;
        return;
      }
    } catch { /* An unreachable endpoint is not a reason to block sign-in. */ }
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
  const fromStatic = answers.staticBackend !== undefined ? answers.staticBackend : automaticBackend || staticBackend;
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
  configuredEndpoints = [];
  automaticBackend = null;
}
