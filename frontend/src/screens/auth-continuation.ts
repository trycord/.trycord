import { isBotInstallPath } from '../platform/botInstallLinks';
import { currentPath, loginReturnPath } from '../platform/router';

function exactInvite(value: string) {
  return /^\/invite\/[A-Za-z0-9][A-Za-z0-9-]{1,22}[A-Za-z0-9]$/.test(value);
}

function isConsentReturn(value: string) {
  return exactInvite(value) || isBotInstallPath(value);
}

export function consentReturn(
  path = currentPath(),
  search = globalThis.location?.search || '',
): string | null {
  const canonical = path.endsWith('/') ? path.slice(0, -1) : path;
  if (isConsentReturn(canonical)) return canonical;
  if (path !== '/login' && path !== '/register') return null;
  const target = loginReturnPath(new URLSearchParams(search).get('next') || '');
  return target && isConsentReturn(target) ? target : null;
}

export function consentAuthLink(path: '/login' | '/register', destination: string | null) {
  return destination && isConsentReturn(destination) ? path + '?next=' + encodeURIComponent(destination) : path;
}
