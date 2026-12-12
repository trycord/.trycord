// The rebuild's router.
//
// The matching rules are the product's established ones, so a rebuild of a
// page answers the same addresses the current client does: history URLs (no
// hash), the longest matching prefix, and matches only on segment boundaries -
// /dms must never answer /dmsx. The matcher is pure and tested; the hook is
// the small part that reads the address bar.

import { useEffect, useState } from 'react';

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

export function currentPath(): string {
  return typeof location === 'undefined' ? '/' : location.pathname || '/';
}

const NAVIGATED = 'trycord:navigate';

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  if (typeof history !== 'undefined' && typeof location !== 'undefined') {
    if (options.replace) history.replaceState(null, '', to);
    else history.pushState(null, '', to);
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
