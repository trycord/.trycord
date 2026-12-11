// The rebuild's root: boot once, then the gate and the route table.
//
// The route table is deliberately short. Every ported page is added to it by
// the same matcher the current client uses, so the rebuild answers the same
// addresses - it does not invent a second URL scheme. An address that is not
// ported yet says so instead of pretending to be a page.

import { useEffect } from 'react';

import { loadStaticConfig } from '../platform/config';
import { matchRoute, usePathname } from '../platform/router';
import { bootSession, session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { Home } from '../screens/Home';
import { NotificationSettings } from '../screens/NotificationSettings';
import { PrivacySettings } from '../screens/PrivacySettings';
import { SettingsIndex } from '../screens/SettingsIndex';
import { SignIn } from '../screens/SignIn';
import { Shell } from './Shell';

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

const ROUTES = ['/login', '/', '/settings', '/settings/privacy', '/settings/notifications'] as const;

function NotPorted({ pathname }: { pathname: string }) {
  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Not here yet</p>
          <h1 className="tb-title">This page is not in the rebuild</h1>
          <p className="tb-lede">
            {pathname} is still served by the current client. The rebuild adds
            screens one at a time.
          </p>
        </div>
      </header>
    </main>
  );
}

export function App() {
  const pathname = usePathname();
  const state = useStore(session);

  useEffect(() => { void boot(); }, []);

  const match = matchRoute(ROUTES, pathname);

  if (state.status === 'loading') {
    return <p className="tb-boot" role="status">Opening Trycord…</p>;
  }
  if (state.status !== 'signed-in') return <SignIn />;
  if (match?.pattern === '/login') return <SignIn />;
  if (match?.pattern === '/settings') {
    return <Shell><SettingsIndex /></Shell>;
  }
  if (match?.pattern === '/settings/privacy') {
    return <Shell><PrivacySettings /></Shell>;
  }
  if (match?.pattern === '/settings/notifications') {
    return <Shell><NotificationSettings /></Shell>;
  }
  if (match?.pattern === '/') return <Shell><Home user={state.user} /></Shell>;
  return <Shell><NotPorted pathname={pathname} /></Shell>;
}
