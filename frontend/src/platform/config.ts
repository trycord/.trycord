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

type StaticConfig = { backendUrl?: unknown; connectionSelector?: unknown; fallbackUrls?: unknown };

function endpointsFrom(config: StaticConfig | null): string[] {
  const primary = httpsOrigin(config?.backendUrl);
  if (!primary || config?.connectionSelector !== true || !Array.isArray(config.fallbackUrls)) return [];
  const backups = [...new Set(config.fallbackUrls.map(httpsOrigin).filter(
    (url): url is string => url !== null && url !== primary,
  ))];
  return backups.length ? [primary, ...backups] : [];
}

function embeddedHostedEndpoints(): string[] {
  try {
    const node = globalThis.document?.getElementById('trycord-hosted-endpoints');
    if (node?.getAttribute('type') !== 'application/json' || !node.textContent) return [];
    return endpointsFrom(JSON.parse(node.textContent) as StaticConfig | null);
  } catch { return []; }
}

// Hosted builds put their opt-in selector in the app document so a failed
// asset request cannot hide it. Self-hosters still resolve backend.json or the
// serving origin, including when app and API live on the same host.
export async function loadStaticConfig(fetchImpl: typeof fetch | null = typeof fetch === 'function' ? fetch : null): Promise<string | null> {
  if (staticLoaded) return staticBackend;
  staticLoaded = true;
  configuredEndpoints = embeddedHostedEndpoints();
  const embeddedPrimary = configuredEndpoints[0];
  if (embeddedPrimary) {
    staticBackend = embeddedPrimary;
    return staticBackend;
  }
  if (!fetchImpl) return null;
  try {
    const res = await fetchImpl('./backend.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as StaticConfig | null;
    staticBackend = plausibleUrl(json?.backendUrl);
    configuredEndpoints = endpointsFrom(json);
    return staticBackend;
  } catch {
    return null;
  }
}

export function connectionEndpoints(): readonly string[] {
  return configuredEndpoints.slice();
}

const PRIMARY_HEAD_START_MS = 350;
const HEALTH_TIMEOUT_MS = 2_500;

async function healthy(origin: string, fetchImpl: typeof fetch, signal: AbortSignal): Promise<boolean> {
  try {
    const answer = await fetchImpl(origin + '/api/health', {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
    });
    if (!answer.ok) return false;
    const status = (await answer.json()) as { ok?: unknown; db?: unknown } | null;
    return status?.ok === true && status.db === 'ok';
  } catch {
    return false;
  }
}

export async function chooseHealthyBackend(fetchImpl: typeof fetch = fetch): Promise<void> {
  const [primary, ...backups] = configuredEndpoints;
  if (readStored() || !primary) return;
  const controller = new AbortController();
  const probe = (origin: string) => healthy(origin, fetchImpl, controller.signal).then(ok => {
    if (!ok) throw new Error('Endpoint not ready');
    return origin;
  });
  const primaryProbe = probe(primary);
  let headStart: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const earlyWinner = await Promise.race([
      primaryProbe.catch(() => null),
      new Promise<null>(resolve => { headStart = setTimeout(() => resolve(null), PRIMARY_HEAD_START_MS); }),
    ]);
    const winner = earlyWinner ?? await Promise.race([
      Promise.any([primaryProbe, ...backups.map(probe)]).catch(() => null),
      new Promise<null>(resolve => { deadline = setTimeout(() => resolve(null), HEALTH_TIMEOUT_MS); }),
    ]);
    if (winner) automaticBackend = winner;
  } finally {
    clearTimeout(headStart);
    clearTimeout(deadline);
    controller.abort();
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
