// Match history routes by longest prefix on a path segment boundary.

import { useEffect, useState } from 'react';
import { isBotInstallPath } from './botInstallLinks';
import { supportReturnPath } from './supportLinks';

export interface RouteMatch {
  pattern: string;
  params: Record<string, string>;
  rest: string[];
}

export function segmentsOf(value: string): string[] {
  return String(value || '').split('/').filter(Boolean);
}

export function matchPath(pattern: string, pathname: string): RouteMatch | null {
  const wanted = segmentsOf(pattern);
  const actual = segmentsOf(pathname);
  const params: Record<string, string> = {};
  for (let i = 0; i < wanted.length; i += 1) {
    const segment = wanted[i] as string;
    const value = actual[i];
    if (segment.startsWith(':')) {
      if (value === undefined) return null;
      try { params[segment.slice(1)] = decodeURIComponent(value); } catch { params[segment.slice(1)] = value; }
    } else if (segment !== value) {
      return null;
    }
  }
  return { pattern, params, rest: actual.slice(wanted.length) };
}

// Longest prefix wins, so a specific route beats the root route.
export function matchRoute(patterns: readonly string[], pathname: string): RouteMatch | null {
  let best: RouteMatch | null = null;
  for (const pattern of patterns) {
    const match = matchPath(pattern, pathname);
    if (match && (!best || segmentsOf(match.pattern).length > segmentsOf(best.pattern).length)) {
      best = match;
    }
  }
  return best;
}

export const ADMIN_COMPAT_ROUTES = ['/admin/diagnostics', '/admin/continuum', '/admin/federated-reports'] as const;

export function resolveAdminSection(match: RouteMatch): string | undefined {
  const section = match.params.section || (match.pattern === '/admin' ? undefined : match.pattern.slice('/admin/'.length));
  // These historic URLs stay navigable without keeping duplicate views.
  if (section === 'servers') return 'communities';
  if (section === 'continuum' && !match.params.id) return 'federation';
  return section;
}

// These screens are absent from the bundled server's existing SPA-prefix
// allowlist, or their top-level paths are already owned by the public site.
// The installed bundle uses an existing app prefix so refresh and new tabs
// keep working without changing the server or displacing public documents.
const compatHome = new Set([
  'collections', 'communities', 'developer', 'portal', 'extensions', 'federation', 'instances', 'search', 'status', 'you',
  'support', 'terms', 'privacy',
]);

export function clientMount(doc: Document | undefined = globalThis.document): string {
  const value = doc?.querySelector('base[href]')?.getAttribute('href') || '/';
  return /^\/(?:[A-Za-z0-9_-]+\/)*$/.test(value) ? value.replace(/\/$/, '') : '';
}

function compatHistory(doc: Document | undefined = globalThis.document): boolean {
  return doc?.querySelector('meta[name="trycord-history"]')?.getAttribute('content') === 'legacy-server';
}

export function routeHref(to: string, mount = clientMount(), compatibility = compatHistory()): string {
  if (to === '/portal' || to === '/portal/applications') return '/developers/';
  if (/^\/portal\/(?:keys|webhooks)$/.test(to)) return '/developers/console' + to.slice('/portal'.length);
  if (!to.startsWith('/') || to.startsWith('//')) return to;
  if (mount && (to === mount || to.startsWith(mount + '/'))) return to;
  const first = to.slice(1).split(/[/?#]/, 1)[0] || '';
  return mount + (compatibility && compatHome.has(first) ? '/home' : '') + to;
}

export function logicalPath(pathname: string, mount = clientMount()): string {
  const withoutMount = mount && (pathname === mount || pathname.startsWith(mount + '/'))
    ? pathname.slice(mount.length) || '/' : pathname;
  if (/^\/developers\/?$/.test(withoutMount)) return '/portal/applications';
  if (/^\/developers\/console(?:\/(?:applications|keys|webhooks))?\/?$/.test(withoutMount)) {
    return '/portal' + withoutMount.slice('/developers/console'.length).replace(/\/$/, '');
  }
  if (withoutMount.startsWith('/home/') && compatHome.has(withoutMount.slice(6).split('/')[0] || '')) {
    return withoutMount.slice(5);
  }
  return withoutMount === '/index.html' || withoutMount === '/client.html' ? '/' : withoutMount;
}

// Keep the legacy setup entry, but use the one modern enrollment editor.
export const TWO_STEP_ENTRY = '/two-step';
export const TWO_STEP_SETTINGS = '/settings/security#setting-two-step';

const ENCRYPTION_SETTINGS = '/settings/encryption';
const ENCRYPTION_SECTION = /^#setting-(?:browser|devices|safety-number|recovery)$/;

// SettingsPage has real focus targets for these section IDs. Never retain a
// query or unknown fragment: the hash is navigation only, not a recovery key.
export function encryptionReturnPath(path: string, hash = '') {
  if (path.replace(/\/$/, '') !== ENCRYPTION_SETTINGS) return null;
  return ENCRYPTION_SETTINGS + (ENCRYPTION_SECTION.test(hash) ? hash : '');
}

// Compatibility for public sign-in links without accepting arbitrary returns.
export function loginReturnPath(value: string) {
  const [, sectionPath, hash] = /^(\/[A-Za-z0-9_/-]+)(#[a-z0-9-]+)$/.exec(value) || [];
  if (sectionPath && hash && ENCRYPTION_SECTION.test(hash) && !sectionPath.includes('//')) {
    return encryptionReturnPath(logicalPath(sectionPath), hash);
  }
  if (sectionPath && hash && !sectionPath.includes('//')) {
    const support = supportReturnPath(logicalPath(sectionPath), hash);
    if (support && support.endsWith(hash)) return support;
  }
  if (!/^\/[A-Za-z0-9_/-]*$/.test(value) || value.includes('//')) return null;
  const path = logicalPath(value.replace(/\/$/, '') || '/');
  if (/^\/portal(?:\/(?:applications|keys|webhooks))?$/.test(path)) return path;
  if (isBotInstallPath(path) || path === TWO_STEP_ENTRY || path === '/' || path === '/support' || path === '/support/tickets' || path === '/discover/templates' || /^\/(?:home|dms|friends|developer|server|invite|settings|admin|communities|notifications)(?:\/[A-Za-z0-9_-]+)*$/.test(path)) {
    return path;
  }
  return null;
}

export function currentPath(): string {
  return typeof location === 'undefined' ? '/' : logicalPath(location.pathname || '/');
}

const NAVIGATED = 'trycord:navigate';

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  if (typeof history !== 'undefined' && typeof location !== 'undefined') {
    const target = routeHref(to);
    if (options.replace) history.replaceState(null, '', target);
    else history.pushState(null, '', target);
  }
  if (typeof dispatchEvent === 'function') dispatchEvent(new Event(NAVIGATED));
}

export function usePathname(): string {
  const [pathname, setPathname] = useState(currentPath);
  useEffect(() => {
    const update = () => setPathname(currentPath());
    addEventListener('popstate', update);
    addEventListener(NAVIGATED, update);
    return () => {
      removeEventListener('popstate', update);
      removeEventListener(NAVIGATED, update);
    };
  }, []);
  return pathname;
}
