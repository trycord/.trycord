import { backendUrl } from './config';
import { createStore } from './store';

type Readiness = 'ready' | 'unavailable' | 'unknown';
type HealthResult = { readiness: Readiness; retryAfter?: number };
type Availability = { unavailable: boolean; checking: boolean };
export const backendAvailability = createStore<Availability>({ unavailable: false, checking: false });

let failures = 0;
let origin = '';
let timer: ReturnType<typeof setTimeout> | undefined;
let active = false;
let pending = false;
let onRecovered: () => void = () => {};

export function isBackendFailure(status: number): boolean {
  return status === 0 || status >= 500 && status <= 599;
}

export async function readBackendHealth(base: string, fetchImpl: typeof fetch = fetch): Promise<HealthResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetchImpl(base + '/api/health', {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal,
    });
    if (!response.ok) {
      const seconds = Number(response.headers.get('Retry-After'));
      return {
        readiness: isBackendFailure(response.status) ? 'unavailable' : 'unknown',
        retryAfter: response.status === 503 && seconds > 0 ? Math.min(60, seconds) * 1000 : undefined,
      };
    }
    const result = await response.json().catch(() => null);
    if (result?.ok === true && result.db === 'ok') return { readiness: 'ready' };
    return { readiness: result?.ok === false || result?.db === 'unreachable' ? 'unavailable' : 'unknown' };
  } catch {
    return { readiness: 'unavailable' };
  } finally { clearTimeout(timeout); }
}

export function startBackendAvailability(recovered: () => void): void {
  if (active) return;
  active = true;
  onRecovered = recovered;
  window.addEventListener('online', retryBackendAvailability);
  window.addEventListener('offline', retryBackendAvailability);
  retryBackendAvailability();
}

export function signalBackendFailure(from: string): void {
  if (active && from === backendUrl() && timer === undefined) retryBackendAvailability();
}

export function retryBackendAvailability(): void {
  if (!active || pending) return;
  clearTimeout(timer);
  timer = undefined;
  const base = backendUrl();
  if (base !== origin) {
    origin = base;
    failures = 0;
    backendAvailability.set({ unavailable: false, checking: false });
  }
  pending = true;
  if (backendAvailability.get().unavailable) backendAvailability.set({ unavailable: true, checking: true });
  void readBackendHealth(base).then(({ readiness, retryAfter }) => {
    pending = false;
    if (base !== backendUrl()) return retryBackendAvailability();
    const previous = backendAvailability.get().unavailable;
    failures = readiness === 'unavailable' ? failures + 1 : 0;
    const unavailable = failures >= 2 || (previous && readiness !== 'ready');
    backendAvailability.set({ unavailable, checking: false });
    if (previous && !unavailable) onRecovered();
    if (unavailable || failures) {
      timer = setTimeout(retryBackendAvailability, unavailable ? Math.max(retryAfter ?? 0, Math.min(30000, 8000 + failures * 2000)) : 1500);
    }
  });
}
