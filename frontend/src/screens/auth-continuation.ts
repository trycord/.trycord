import { currentPath, loginReturnPath } from '../platform/router';

function exactInvite(value: string) {
  return /^\/invite\/[A-Za-z0-9][A-Za-z0-9-]{1,22}[A-Za-z0-9]$/.test(value);
}

export function inviteReturn(
  path = currentPath(),
  search = globalThis.location?.search || '',
): string | null {
  if (exactInvite(path)) return path;
  if (path !== '/login' && path !== '/register') return null;
  const target = loginReturnPath(new URLSearchParams(search).get('next') || '');
  return target && exactInvite(target) ? target : null;
}

export function inviteAuthLink(path: '/login' | '/register', destination: string | null) {
  return destination && exactInvite(destination) ? path + '?next=' + encodeURIComponent(destination) : path;
}
