// A persistent workspace bar holds the brand, named communities, and global
// destinations. The column below it is local to the current page.
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { applyDensity, DENSITIES, storedDensity, type Density } from '../platform/appearance';

import { Api, type ChannelRow, type ChannelTree, type FriendPerson } from '../platform/api';
import { loadChannels } from '../platform/channels';
import { loadPlaces, places } from '../platform/places';
import { matchRoute, navigate, usePathname } from '../platform/router';
import { session, signOut } from '../platform/session';
import { useStore } from '../platform/useStore';
import { Link } from '../ui/Link';
import { Dialog, Menu } from '../ui/overlays';
import { Icon } from '../ui/Icon';
import mark from '../../../assets/trycord-assets/app/favicon.svg';

// The product's settings hierarchy, with only the sections whose screens
// exist in the rebuild. A section appears when its page does.
const SETTINGS_GROUPS: ReadonlyArray<{
  label: string;
  sections: ReadonlyArray<{ to: string; title: string; icon: string }>;
}> = [
  { label: 'You', sections: [
    { to: '/settings', title: 'All settings', icon: 'settings' },
    { to: '/settings/profile', title: 'Profile', icon: 'users' },
  ] },
  {
    label: 'Safety',
    sections: [
      { to: '/settings/security', title: 'Security', icon: 'shield' },
      { to: '/settings/privacy', title: 'Privacy', icon: 'lock' },
      { to: '/settings/notifications', title: 'Notifications', icon: 'bell' },
    ],
  },
  {
    label: 'Preferences',
    sections: [
      { to: '/settings/appearance', title: 'Appearance', icon: 'palette' },
      { to: '/settings/language', title: 'Language', icon: 'globe' },
      { to: '/settings/backend', title: 'Connection', icon: 'server' },
      { to: '/settings/updates', title: 'Updates', icon: 'package' },
    ],
  },
];


function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function WorkspaceBar({ pathname, menuOpen, onOpenColumn }: { pathname: string; menuOpen: boolean; onOpenColumn: () => void }) {
  const state = useStore(places);
  const community = matchRoute(['/server/:id'], pathname);
  const isHome = pathname === '/' || pathname === '/home';
  const isSettings = pathname === '/settings' || pathname.startsWith('/settings/');
  const [menu, setMenu] = useState<{ x: number; y: number; serverId: string; name: string } | null>(null);
  const activeCommunity = community?.params.id;
  const placeStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = placeStrip.current;
    const active = strip?.querySelector<HTMLElement>('.is-current');
    if (!strip || !active) return;
    const bounds = strip.getBoundingClientRect();
    const tab = active.getBoundingClientRect();
    if (tab.left < bounds.left || tab.right > bounds.right) {
      strip.scrollLeft += tab.left - bounds.left - (bounds.width - tab.width) / 2;
    }
  }, [activeCommunity, state.servers]);

  return (
    <nav className="tb-rail" aria-label="Your places">
      <Link className={'tb-rail-link' + (isHome ? ' is-current' : '')} to="/" aria-label="Home" title="Home">
        <img src={mark} alt="" width="22" height="22" /><span className="tb-bar-wordmark">Trycord</span>
      </Link>
      <div ref={placeStrip} className="tb-bar-places">
      {state.servers.map((server) => (
        <Link
          key={server.id}
          className={'tb-rail-link' + (community?.params.id === server.id ? ' is-current' : '')}
          to={'/server/' + server.id}
          title={server.name}
          aria-label={server.name}
          aria-current={activeCommunity === server.id ? 'location' : undefined}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY, serverId: server.id, name: server.name });
          }}
        >
          <span className="tb-bar-glyph" aria-hidden="true">{String(server.name || '?').slice(0, 1).toUpperCase()}</span><span className="tb-bar-community">{server.name}</span>
        </Link>
      ))}
      {state.status === 'loading' ? <span className="tb-rail-note" role="status">…</span> : null}
      {state.status === 'failed' ? (
        <button
          type="button"
          className="tb-rail-link tb-rail-link--retry"
          title={state.error || 'Could not read your communities'}
          aria-label="Retry reading your communities"
          onClick={() => void loadPlaces(true)}
        >
          <Icon name="alert" size={18} />
        </button>
      ) : null}
      </div>
      <div className="tb-bar-tools">
      <Link
        className={'tb-rail-link' + (pathname === '/dms' || pathname.startsWith('/dms/') ? ' is-current' : '')}
        to="/dms" aria-label="Direct messages" title="Direct messages"
      >
        <Icon name="message" size={18} /><span className="tb-bar-label">Messages</span>
      </Link>
      <Link className={'tb-rail-link' + (isSettings ? ' is-current' : '')} to="/settings" aria-label="Settings" title="Settings">
        <Icon name="settings" size={18} /><span className="tb-bar-label">Settings</span>
      </Link>
      <button type="button" className="tb-rail-link tb-rail-column-toggle" aria-label="Open section navigation"
        title="Open section navigation" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={onOpenColumn}>
        <Icon name="menu" size={18} />
      </button>
      </div>
      {menu ? (
        <Menu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          label={menu.name}
          items={[
            { label: 'Open community', onSelect: () => navigate('/server/' + menu.serverId) },
            {
              label: 'Copy link',
              onSelect: () => { void navigator.clipboard?.writeText('/server/' + menu.serverId); },
            },
          ]}
        />
      ) : null}
    </nav>
  );
}

const HOME_LINKS = [
  { to: '/', title: 'Home', icon: 'home', aliases: ['/home'] },
  { to: '/communities', title: 'Communities', icon: 'layers', aliases: ['/menu'] },
  { to: '/discover', title: 'Discover', icon: 'compass' },
  { to: '/search', title: 'Search', icon: 'search' },
  { to: '/notifications', title: 'Inbox', icon: 'bell' },
  { to: '/collections', title: 'Collections', icon: 'bookmark' },
  { to: '/you', title: 'You', icon: 'users' },
  { to: '/settings', title: 'Settings', icon: 'settings' },
  { to: '/developer', title: 'Developer', icon: 'code' },
  { to: '/federation', title: 'Federation', icon: 'globe', aliases: ['/instances'] },
];
function HomeColumn({ pathname }: { pathname: string }) {
  const { user } = useStore(session);
  return (
    <>
      <p className="tb-column-title">Your places</p>
      {HOME_LINKS.map((entry) => {
        const active = pathname === entry.to || (entry.aliases || []).includes(pathname)
          || (entry.to === '/collections' && pathname.startsWith('/collections/'))
          || (entry.to === '/developer' && pathname.startsWith('/developer/'));
        return <Link key={entry.to} className={'tb-column-link' + (active ? ' is-current' : '')}
          to={entry.to} aria-current={active ? 'page' : undefined}>
          <Icon name={entry.icon} size={15} />
          <span>{entry.title}</span>
        </Link>;
      })}
      {user?.isAdmin === true ? <Link className={'tb-column-link' + (pathname.startsWith('/admin') && pathname !== '/admin/announcements' ? ' is-current' : '')}
        to="/admin" aria-current={pathname === '/admin' ? 'page' : undefined}>
        <Icon name="shield" size={15} /><span>Administration</span>
      </Link> : null}
      {user?.isAdmin === true ? <Link className={'tb-column-link' + (pathname === '/admin/announcements' ? ' is-current' : '')}
        to="/admin/announcements" aria-current={pathname === '/admin/announcements' ? 'page' : undefined}>
        <Icon name="shield" size={15} /><span>Announcements</span>
      </Link> : null}
    </>
  );
}

// The conversation area's column: the people this account has friended, each
// one a press away from their conversation. The list is the server's.
function DmsColumn({ pathname }: { pathname: string }) {
  const [friends, setFriends] = useState<FriendPerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Api.friends()
      .then((rows) => { if (live) setFriends(Array.isArray(rows) ? rows : []); })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, []);

  async function open(friend: FriendPerson): Promise<void> {
    try {
      const dm = await Api.createDm(friend.id);
      navigate('/dms/' + dm.id);
    } catch (e) {
      setError(message(e));
    }
  }

  return (
    <>
      <p className="tb-column-title">Messages</p>
      <Link className={'tb-column-link' + (pathname === '/dms' ? ' is-current' : '')} to="/dms">
        <span>All conversations</span>
      </Link>
      <Link className={'tb-column-link' + (pathname === '/friends' ? ' is-current' : '')} to="/friends">
        <span>Friends</span>
      </Link>
      <p className="tb-column-title">Friends</p>
      {error ? <p className="tb-column-note">{error}</p>
        : friends === null ? <p className="tb-column-note" role="status">Reading your friends…</p>
          : friends.length === 0 ? <p className="tb-column-note">No friends yet.</p>
            : friends.map((friend) => (
              <button
                key={friend.id}
                type="button"
                className="tb-column-link tb-column-person"
                onClick={() => void open(friend)}
              >
                <span>{friend.displayName || friend.username}</span>
              </button>
            ))}
    </>
  );
}

function SettingsColumn({ pathname }: { pathname: string }) {
  return (
    <>
      {SETTINGS_GROUPS.map((group) => (
        <section key={group.label} className="tb-channel-group">
          <p className="tb-column-title">{group.label}</p>
          {group.sections.map((section) => (
            <Link
              key={section.to}
              className={'tb-column-link' + (pathname === section.to ? ' is-current' : '')}
              to={section.to}
            >
              <Icon name={section.icon} size={15} />
              <span>{section.title}</span>
            </Link>
          ))}
        </section>
      ))}
    </>
  );
}

// A channel's icon says what kind of room it is; the type is the server's.
function channelIcon(type?: string): string {
  const value = String(type || 'text');
  if (value === 'voice' || value === 'stage') return 'volume';
  if (value === 'forum') return 'message';
  if (value === 'announcement') return 'bell';
  return 'hash';
}

// The channels of one community, grouped by the categories the server sent.
// A category collapses; the state is this visit's, not a stored preference.
function CommunityColumn({ serverId, pathname }: { serverId: string; pathname: string }) {
  const [tree, setTree] = useState<ChannelTree | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ x: number; y: number; channel: ChannelRow } | null>(null);
  const state = useStore(places);
  const server = state.servers.find((entry) => String(entry.id) === String(serverId));

  useEffect(() => {
    let live = true;
    setTree(null);
    setError(null);
    loadChannels(serverId)
      .then((value) => { if (live) setTree(value); })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, [serverId]);

  const toggle = (id: string) => setCollapsed((previous) => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const categories = (tree?.categories || []) as Array<{ id: string; name: string; position?: number }>;
  const channels = (tree?.channels || []).slice()
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const inCategory = (categoryId: string | null) => channels.filter(
    (channel) => String(channel.category_id || '') === String(categoryId || ''),
  );

  const channelRow = (channel: ChannelRow) => (
    <Link
      key={channel.id}
      className={'tb-column-link tb-channel'
        + (pathname.endsWith('/' + channel.id) ? ' is-current' : '')}
      to={'/server/' + serverId + '/channel/' + channel.id}
      title={channel.name}
      onContextMenu={(event) => {
        event.preventDefault();
        setMenu({ x: event.clientX, y: event.clientY, channel });
      }}
    >
      <Icon name={channelIcon(channel.type)} size={15} />
      <span className="tb-channel-name">{channel.name}</span>
    </Link>
  );

  return (
    <>
      <Link className="tb-column-place" to={'/server/' + serverId}>
        <span className="tb-column-place-face" aria-hidden="true">
          {String(server?.name || '?').slice(0, 1).toUpperCase()}
        </span>
        <span className="tb-column-place-name">{server ? server.name : 'This community'}</span>
        <Icon name="chevron-right" size={14} />
      </Link>
      <Link className={'tb-column-link' + (pathname.startsWith('/server/' + serverId + '/workspace') ? ' is-current' : '')}
        to={'/server/' + serverId + '/workspace'}>
        <Icon name="layers" size={15} /><span>Workspace</span>
      </Link>
      {error ? <p className="tb-column-note">{error}</p>
        : tree === null ? <p className="tb-column-note" role="status">Reading the channels…</p>
          : channels.length === 0 ? <p className="tb-column-note">No channels yet.</p>
            : (
              <div className="tb-channel-list">
                {inCategory(null).map(channelRow)}
                {categories.map((category) => (
                  <section key={category.id} className="tb-channel-group">
                    <button
                      type="button"
                      className="tb-category"
                      aria-expanded={!collapsed.has(category.id)}
                      onClick={() => toggle(category.id)}
                    >
                      <Icon name={collapsed.has(category.id) ? 'chevron-right' : 'chevron-down'} size={12} />
                      <span>{category.name}</span>
                    </button>
                    {collapsed.has(category.id) ? null : inCategory(category.id).map(channelRow)}
                  </section>
                ))}
              </div>
            )}
      {menu ? (
        <Menu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          label={menu.channel.name}
          items={[
            {
              label: 'Open channel',
              onSelect: () => navigate('/server/' + serverId + '/channel/' + menu.channel.id),
            },
            {
              label: 'Copy link',
              onSelect: () => {
                void navigator.clipboard?.writeText('/server/' + serverId + '/channel/' + menu.channel.id);
              },
            },
          ]}
        />
      ) : null}
    </>
  );
}

function Column({ pathname }: { pathname: string }) {
  const community = matchRoute(['/server/:id'], pathname);
  if (community) return <CommunityColumn serverId={community.params.id || ''} pathname={pathname} />;
  const canonical = pathname === '/account' || pathname.startsWith('/account/')
    ? '/settings' + pathname.slice('/account'.length) : pathname;
  if (canonical === '/settings' || canonical.startsWith('/settings/')) return <SettingsColumn pathname={canonical} />;
  if (pathname === '/dms' || pathname.startsWith('/dms/') || pathname === '/friends') {
    return <DmsColumn pathname={pathname} />;
  }
  return <HomeColumn pathname={pathname} />;
}

export function Shell({ children, inspector }: { children: ReactNode; inspector?: ReactNode }) {
  const pathname = usePathname();
  const sessionState = useStore(session);
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const drawerOpen = drawerPath === pathname;
  useEffect(() => { setDrawerPath(null); }, [pathname]);
  const [leaving, setLeaving] = useState(false);
  const [density, setDensity] = useState<Density>(storedDensity);
  const [accountMenu, setAccountMenu] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => { void loadPlaces(); }, []);

  async function leave(): Promise<void> {
    setLeaving(true);
    try {
      await signOut();
      navigate('/login');
    } finally {
      setLeaving(false);
    }
  }

  return (
    <div className={'tb-workspace' + (inspector ? ' has-inspector' : '')}>
      <WorkspaceBar pathname={pathname} menuOpen={drawerOpen} onOpenColumn={() => setDrawerPath(pathname)} />
      <aside className="tb-column" aria-label="This place">
        <div className="tb-column-body">
          <Column pathname={pathname} />
        </div>
        <div className="tb-column-foot">
          <div
            className="tb-user"
            onContextMenu={(event) => {
              event.preventDefault();
              setAccountMenu({ x: event.clientX, y: event.clientY });
            }}
          >
            <span className="tb-user-face" aria-hidden="true">
              {String(sessionState.user?.displayName || sessionState.user?.username || '?').slice(0, 1).toUpperCase()}
            </span>
            <span className="tb-user-main">
              <span className="tb-user-name">
                {sessionState.user ? sessionState.user.displayName || sessionState.user.username : ''}
              </span>
              {sessionState.user?.username
                ? <span className="tb-user-sub">@{sessionState.user.username}</span>
                : null}
            </span>
            {/* A right-click is a shortcut, not the only door: the same menu
                opens from this button with the keyboard. */}
            <button
              type="button"
              className="tb-tool"
              aria-label="Account actions"
              aria-haspopup="menu"
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                setAccountMenu({ x: rect.left, y: rect.top - 8 });
              }}
            >
              <Icon name="more" size={15} />
            </button>
          </div>
          {accountMenu ? (
            <Menu
              x={accountMenu.x}
              y={accountMenu.y}
              onClose={() => setAccountMenu(null)}
              label="Your account"
              items={[
                { label: 'Appearance settings', onSelect: () => navigate('/settings/appearance') },
                { separator: true },
                ...DENSITIES.map((name) => ({
                  label: name.charAt(0).toUpperCase() + name.slice(1) + ' density',
                  checked: density === name,
                  onSelect: () => setDensity(applyDensity(name)),
                })),
                { separator: true },
                {
                  label: leaving ? 'Signing out…' : 'Sign out',
                  danger: true,
                  disabled: leaving,
                  onSelect: () => void leave(),
                },
              ]}
            />
          ) : null}
        </div>
      </aside>
      <main className="tb-stage" id="stage">{children}</main>
      {inspector ? <aside className="tb-inspector" aria-label="Details">{inspector}</aside> : null}
      {drawerOpen ? <div className="tb-mobile-column">
        <Dialog open title="Section navigation" onClose={() => setDrawerPath(null)}>
          <div className="tb-mobile-column-body">
            <Column pathname={pathname} />
            <button type="button" className="tb-column-link" disabled={leaving} onClick={() => void leave()}>
              {leaving ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </Dialog>
      </div> : null}
    </div>
  );
}
