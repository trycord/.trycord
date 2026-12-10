// The rebuild's root: boot once, then the gate and the route table.
//
// The route table is deliberately short. Every ported page is added to it by
// the same matcher the current client uses, so the rebuild answers the same
// addresses - it does not invent a second URL scheme.

import { useEffect } from 'react';

import { loadStaticConfig } from '../platform/config';
import { matchRoute, usePathname } from '../platform/router';
import { bootSession, session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { Home } from '../screens/Home';
import { SignIn } from '../screens/SignIn';

let bootPromise: Promise<void> | null = null;

function boot(): Promise<void> {
  if (!bootPromise) {
    bootPromise = (async () => {
      await loadStaticConfig();
      await bootSession();
    })();
  }
  return bootPromise;
}

const ROUTES = ['/login', '/'] as const;

export function App() {
  const pathname = usePathname();
  const state = useStore(session);

  useEffect(() => { void boot(); }, []);

  const match = matchRoute(ROUTES, pathname);

  if (state.status === 'loading') {
    return <p className="tb-boot" role="status">Opening Trycord…</p>;
  }
  if (state.status === 'signed-in' && match && match.pattern === '/') {
    return <Home user={state.user} />;
  }
  return <SignIn />;
}
