// The rebuild's root: boot once, then the gate and the route table.
//
// The route table is deliberately short. Every ported page is added to it by
// the same matcher the current client uses, so the rebuild answers the same
// addresses - it does not invent a second URL scheme. An address that is not
// ported yet says so instead of pretending to be a page.

import { useEffect, useState } from 'react';

import { loadStaticConfig } from '../platform/config';
import { matchRoute, usePathname } from '../platform/router';
import { bootSession, session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { Link } from '../ui/Link';
import { AppearanceSettings } from '../screens/AppearanceSettings';
import { ChannelConversation } from '../screens/ChannelConversation';
import { ConnectionSettings } from '../screens/ConnectionSettings';
import { LanguageSettings } from '../screens/LanguageSettings';
import { SecuritySettings } from '../screens/SecuritySettings';
import { UpdatesSettings } from '../screens/UpdatesSettings';
import { MemberSidebar } from '../features/members/MemberSidebar';
import { CommunityOverview } from '../screens/CommunityOverview';
import { DirectMessages } from '../screens/DirectMessages';
import { DmConversation } from '../screens/DmConversation';
import { Friends } from '../screens/Friends';
import { Home } from '../screens/Home';
import { NotificationSettings } from '../screens/NotificationSettings';
import { PrivacySettings } from '../screens/PrivacySettings';
import { SettingsIndex } from '../screens/SettingsIndex';
import { SignIn } from '../screens/SignIn';
import { Shell } from './Shell';
import { Dialog } from '../ui/overlays';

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

const ROUTES = ['/login', '/', '/home', '/dms', '/dms/:id', '/friends', '/server/:id', '/server/:id/channel/:channel', '/settings', '/settings/privacy', '/settings/notifications', '/settings/appearance',
  '/settings/language', '/settings/backend', '/settings/updates', '/settings/security'] as const;

function NotPorted({ pathname }: { pathname: string }) {
  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Not here yet</p>
          <h1 className="tb-title">This page is not available</h1>
          <p className="tb-lede">{pathname} has not been built yet.</p>
        </div>
      </header>
      <Link className="tb-list-link" to="/">Back home</Link>
    </main>
  );
}

// A channel page owns the inspector's open state: the header's control and
// the panel beside it are the same decision.
function ChannelRoute({ serverId, channelId }: { serverId: string; channelId: string }) {
  const [membersOpen, setMembersOpen] = useState(true);
  const [narrowOpen, setNarrowOpen] = useState(false);
  const [narrow, setNarrow] = useState(() => globalThis.matchMedia?.('(max-width: 1100px)').matches ?? false);
  useEffect(() => {
    const media = globalThis.matchMedia?.('(max-width: 1100px)');
    if (!media) return;
    const change = () => { setNarrow(media.matches); setNarrowOpen(false); };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  const inspector = <MemberSidebar serverId={serverId} channelId={channelId} />;
  return (
    <Shell inspector={!narrow && membersOpen ? inspector : undefined}>
      <ChannelConversation
        key={serverId + '/' + channelId}
        serverId={serverId}
        channelId={channelId}
        membersOpen={narrow ? narrowOpen : membersOpen}
        onToggleMembers={() => narrow ? setNarrowOpen((open) => !open) : setMembersOpen((open) => !open)}
      />
      {narrowOpen ? <Dialog open title="Channel details" onClose={() => setNarrowOpen(false)}>{inspector}</Dialog> : null}
    </Shell>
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
  if (match?.pattern === '/dms/:id') {
    return <Shell><DmConversation key={match.params.id} conversationId={match.params.id || ''} /></Shell>;
  }
  if (match?.pattern === '/dms') {
    return <Shell><DirectMessages /></Shell>;
  }
  if (match?.pattern === '/friends') {
    return <Shell><Friends /></Shell>;
  }
  if (match?.pattern === '/server/:id/channel/:channel') {
    return <ChannelRoute serverId={match.params.id || ''} channelId={match.params.channel || ''} />;
  }
  if (match?.pattern === '/server/:id') {
    return <Shell><CommunityOverview serverId={match.params.id || ''} /></Shell>;
  }
  if (match?.pattern === '/settings') {
    return <Shell><SettingsIndex /></Shell>;
  }
  if (match?.pattern === '/settings/privacy') {
    return <Shell><PrivacySettings /></Shell>;
  }
  if (match?.pattern === '/settings/notifications') {
    return <Shell><NotificationSettings /></Shell>;
  }
  if (match?.pattern === '/settings/appearance') {
    return <Shell><AppearanceSettings /></Shell>;
  }
  if (match?.pattern === '/settings/security') {
    return <Shell><SecuritySettings /></Shell>;
  }
  if (match?.pattern === '/settings/language') {
    return <Shell><LanguageSettings /></Shell>;
  }
  if (match?.pattern === '/settings/backend') {
    return <Shell><ConnectionSettings /></Shell>;
  }
  if (match?.pattern === '/settings/updates') {
    return <Shell><UpdatesSettings /></Shell>;
  }
  if (match?.pattern === '/' || match?.pattern === '/home') {
    return <Shell><Home user={state.user} /></Shell>;
  }
  return <Shell><NotPorted pathname={pathname} /></Shell>;
}
