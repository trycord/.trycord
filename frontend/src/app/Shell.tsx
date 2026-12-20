// A persistent workspace bar holds the brand, named communities, and global
// destinations. The column below it is local to the current page.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';

import { applyDensity, DENSITIES, storedDensity } from '../platform/appearance';

import { Api, type ChannelRow, type ChannelTree, type DmSummary, type ServerSummary } from '../platform/api';
import { loadChannels } from '../platform/channels';
import { notifyChannelActivity, useChannelActivity, useCommunityActivity } from '../platform/channelActivity';
import { SidebarCreateDialog, type SidebarCreation } from '../features/community/SidebarCreateDialog';
import type { CategoryRow } from '../platform/pagesApi';
import { SidebarChannelEditor } from '../features/community/SidebarChannelEditor';
import { conversationName } from '../features/dms/preview';
import { onInboxChanged } from '../features/dms/changeSignal';
import { dmEvents, mediaUrl, realtime, voiceSession } from '../platform/legacy';
import { loadPlaces, places } from '../platform/places';
import { matchRoute, navigate, routeHref } from '../platform/router';
import { session, signOut } from '../platform/session';
import { useStore } from '../platform/useStore';
import { useIPhoneWebApp } from '../platform/iphoneWebApp';
import { useTranslation } from '../platform/useTranslation';
import { useDirectionalSwipe } from '../ui/useDirectionalSwipe';
import { Link } from '../ui/Link';
import { Dialog, Menu, type MenuItem } from '../ui/overlays';
import { keyboardContext, type ContextAnchor } from '../ui/contextTrigger';
import { Icon } from '../ui/Icon';
import { StageToolbarTarget } from './StageToolbar';
import { resolveWorkspace } from './workspaceLayout';
import { WorkspaceRegions, type ContextualRegions } from './WorkspaceRegions';
import { PanelDivider, usePanelWidth } from './PanelDivider';
import { ProfilePopupContext } from '../features/profiles/profilePopup';
import '../features/profiles/profile-sheet.css';
import './workspace-layout.css';
import './workspace-navigation.css';
import './iphone-web-app.css';
import './iphone-communities.css';
import { workspaceLight } from './workspaceLight';
import { IPhoneVoicePill } from '../features/voice/IPhoneVoicePill';
import { ChannelOccupants, observeChannelOccupants } from '../features/voice/ChannelOccupants';
import { isVoiceRoomDoubleClick, joinVoiceRoom } from '../features/voice/roomEntry';
import { SettingsNavigation } from '../features/settings/SettingsSurface';
import { useSettingsPresentation } from '../features/settings/presentation';
import { FederatedColumn, FederatedRail, useOpenFederatedPlace } from '../features/federation/FederatedNavigation';
import { refreshFederatedPlaces, useFederatedPlaces } from '../platform/federatedPlaces';
import { federatedLocation } from '../platform/federatedRoutes';
import './server-header.css';
import './channel-activity.css';
import mark from '../../assets/trycord-assets/app/favicon.svg?inline';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function copyAppLink(path: string) {
  return navigator.clipboard?.writeText(new URL(routeHref(path), window.location.origin).href);
}

function CommunityMark({ server }: { server: ServerSummary }) {
  const [icon, setIcon] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setIcon(null);
    if (server.icon_url) void mediaUrl(server.icon_url).then(value => {
      if (live) setIcon(value);
    }).catch(() => {});
    return () => { live = false; };
  }, [server.icon_url]);
  const initials = server.name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0] || '').join('');
  return <span className="tb-community-mark" aria-hidden="true">
    {icon ? <img src={icon} width="29" height="29" alt="" onError={() => setIcon(null)} /> : initials.toUpperCase() || '?'}
  </span>;
}

const activitiesPath = '/home/activities';
const GlobalProfile = lazy(() => import('../screens/ProfilePages').then(module => ({ default: module.Profile })));
function activitiesCurrent(pathname: string) {
  return pathname === activitiesPath ? 'page' : (pathname === '/home/relay' || pathname === '/home/relay/missions' || pathname === '/home/bridge' || pathname === '/home/andromeda' || pathname === '/home/containment' || pathname === '/home/velocity' || pathname === '/home/sovereign' || pathname === '/home/blackout') ? 'location' : undefined;
}

function WorkspaceBar({ pathname, menuOpen, columnVisible, openLayout, onOpenColumn, onToggleColumn, stageTarget, workspaceTitle, roomLink, desktop, communityReturn, showDestinations }: {
  pathname: string; menuOpen: boolean; columnVisible: boolean; openLayout: boolean; workspaceTitle: string; roomLink?: string; desktop: boolean; communityReturn: boolean; showDestinations: boolean;
  onOpenColumn: () => void; onToggleColumn: () => void; stageTarget: (target: HTMLDivElement | null) => void;
}) {
  const { t } = useTranslation();
  const state = useStore(places);
  const { user } = useStore(session);
  const [destinations,setDestinations] = useState<ContextAnchor|null>(null);
  useEffect(() => { setDestinations(null); }, [pathname,openLayout]);
  const community = matchRoute(['/server/:id'], pathname);
  const activeId = community?.params.id;
  const isDm = /^\/(dms|friends)(\/|$)/.test(pathname);
  const isSettings = pathname === '/extensions' || /^\/(settings|account)(\/|$)/.test(pathname);
  const currentPlace = state.servers.find(row => row.id === activeId);
  const federated = useOpenFederatedPlace(pathname);
  const currentEntry = HOME_LINKS.find(entry => pathname === entry.to || (entry.aliases || []).includes(pathname)
    || (entry.to !== '/' && pathname.startsWith(entry.to + '/')));
  const isActivities = !!activitiesCurrent(pathname);
  const context = currentPlace?.name || federated?.name || (isDm ? 'Messages' : isSettings ? 'Settings' : isActivities ? 'Activities' : currentEntry?.title || workspaceTitle);
  const contextIcon = federated ? 'globe' : currentPlace ? 'layers' : isDm ? 'message' : isSettings ? 'settings' : isActivities ? 'gamepad' : currentEntry?.icon || 'grid';
  return (
    <header className="tb-command" aria-label="Command bar">
      <Link to={openLayout ? '/' : '/dms'} className="tb-command-brand" aria-label={openLayout ? 'Trycord home' : 'Direct messages'} title={openLayout ? 'Trycord home' : 'Direct messages'}
        aria-current={isDm ? 'location' : undefined}>
        <img src={mark} alt="" width="22" height="22" /><span>Trycord</span>
      </Link>
      {openLayout && desktop ? <nav className="tb-open-destinations" aria-label="Workspace destinations">
        <Link to="/dms">{t('nav.messages', 'Messages')}</Link><Link data-secondary-destination to="/communities" aria-current={pathname === '/communities' || pathname === '/menu' ? 'page' : undefined}>{t('nav.communities', 'Communities')}</Link>
        <Link to="/discover" aria-current={pathname === '/discover' ? 'page' : undefined}>{t('nav.discover', 'Discover')}</Link>
        <Link data-secondary-destination to="/discover/templates" aria-current={pathname === '/discover/templates' ? 'page' : undefined}>{t('nav.marketplace', 'Marketplace')}</Link>
        <Link to={activitiesPath} aria-current={isActivities ? 'page' : undefined}>{t('nav.activities', 'Activities')}</Link>
      </nav> : null}
      <div className="tb-command-center">
        <div className="tb-page-toolbar" ref={stageTarget} />
        <div className="tb-command-scope">
          <span className="tb-command-context" title={context}><Icon name={contextIcon} size={13} /><span>{context}</span></span>
        </div>
      </div>
      <div className="tb-bar-tools">
        {communityReturn && activeId ? <Link to={"/server/" + encodeURIComponent(activeId) + "/channels"} className="tb-command-action tb-voice-community" aria-label="Back to community channels" title="Back to community channels"><Icon name="layers" size={17} /></Link> : null}
        {roomLink && roomLink !== pathname ? <Link to={roomLink} className="tb-command-action tb-active-call" aria-label="Return to active voice call" title="Return to active voice call"><Icon name="volume" size={17} /></Link> : null}
        {showDestinations && desktop ? <button type="button" className="tb-command-action tb-destination-menu" aria-label="All destinations" title="All destinations"
          aria-haspopup="menu" aria-expanded={!!destinations} onClick={event => {
            const origin=event.currentTarget, rect=origin.getBoundingClientRect();
            setDestinations({ x:rect.left, y:rect.bottom+5, origin });
          }}><Icon name="more" size={18}/></button> : null}
        <Link className="tb-command-action" to="/search" aria-label="Search" title="Search"
          aria-current={pathname === '/search' ? 'page' : undefined}><Icon name="search" size={17} /><span className="tb-global-search-label">Search Trycord</span></Link>
        <Link className="tb-command-action" to="/notifications" aria-label="Notifications" title="Notifications"
          aria-current={pathname === '/notifications' ? 'page' : undefined}><Icon name="bell" size={18} /></Link>
        <Link className="tb-command-action" to="/settings" aria-label="Settings" title="Settings"
          aria-current={isSettings ? 'location' : undefined}><Icon name="settings" size={18} /></Link>
        {!openLayout ? <button type="button" className="tb-command-action tb-command-desktop-toggle"
          aria-label="Toggle section navigation" title="Toggle section navigation" aria-expanded={columnVisible}
          onClick={onToggleColumn}><Icon name="sidebar" size={18} /></button> : null}
        <button type="button" className="tb-command-action tb-command-mobile-toggle"
          aria-label="Open section navigation" title="Open section navigation" aria-haspopup="dialog"
          aria-expanded={menuOpen} onClick={onOpenColumn}><Icon name="sidebar" size={18} /></button>
      </div>
      {destinations && showDestinations && desktop ? <Menu label="All destinations" x={destinations.x} y={destinations.y}
        returnFocus={destinations.origin} onClose={()=>setDestinations(null)} items={[
          { label:'Messages', icon:<Icon name="message"/>, onSelect:()=>navigate('/dms') },
          { label:'Activities', icon:<Icon name="gamepad"/>, onSelect:()=>navigate(activitiesPath) },
          ...HOME_LINKS.map(entry => ({ label:t(entry.localeKey, entry.title), icon:<Icon name={entry.icon}/>, onSelect:()=>navigate(entry.to) })),
          ...(user?.isAdmin ? [{ label:'Administration', icon:<Icon name="shield"/>, onSelect:()=>navigate('/admin') }] : []),
        ]}/> : null}
    </header>
  );
}

function PlaceRail({ pathname, embedded = false, onPreview }: {
  pathname: string; embedded?: boolean; onPreview?: (path: string, origin?: HTMLElement) => void;
}) {
  const state = useStore(places);
  const viewerId = useStore(session).user?.id;
  const activity = useCommunityActivity(viewerId, state.servers.length > 0);
  const activeId = matchRoute(['/server/:id'], pathname)?.params.id;
  const { rows: federatedRows } = useFederatedPlaces();
  const [menu, setMenu] = useState<{ x: number; y: number; serverId: string; name: string; origin: HTMLElement } | null>(null);
  const placeStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = placeStrip.current;
    const active = strip?.querySelector<HTMLElement>('.is-current');
    if (!strip || !active) return;
    const bounds = strip.getBoundingClientRect();
    const tab = active.getBoundingClientRect();
    if (tab.left < bounds.left || tab.right > bounds.right || tab.top < bounds.top || tab.bottom > bounds.bottom) {
      active.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }, [pathname, state.servers, federatedRows]);
  useEffect(() => setMenu(null), [pathname]);

  return <>
    <nav className={'tb-rail' + (embedded ? ' tb-rail--embedded' : ' tb-rail--desktop')} aria-label="Your places">
      <Link className={'tb-rail-link tb-rail-trycord' + (/^\/(dms|friends)(\/|$)/.test(pathname) ? ' is-current' : '')}
        to="/dms" aria-label="Direct messages" title="Direct messages"
        aria-current={/^\/(dms|friends)(\/|$)/.test(pathname) ? 'location' : undefined}>
        <img src={mark} width={22} height={22} alt="" />
      </Link>
      {!embedded ? <Link className={'tb-rail-link' + (activitiesCurrent(pathname) ? ' is-current' : '')}
        to={activitiesPath} aria-label="Activities" title="Activities" aria-current={activitiesCurrent(pathname)}>
        <Icon name="gamepad" size={19} />
      </Link> : null}
      <span className="tb-rail-sep" aria-hidden="true" />
      <div ref={placeStrip} className="tb-bar-places">
        <Link className={'tb-rail-link' + (pathname === '/' || pathname === '/home' ? ' is-current' : '')}
          to="/" aria-label="Home" title="Home" aria-current={pathname === '/' || pathname === '/home' ? 'page' : undefined}>
          <Icon name="home" size={19} />
        </Link>
        {state.servers.length || state.status === 'loading' || state.status === 'failed'
          ? <div className="tc-rail-section" role="group" aria-label="Local servers">
            {state.servers.map(server => {
              const selected = activeId === server.id;
              const path = '/server/' + server.id;
              const signal = activity.get(String(server.id));
              const mentions = signal?.mentions || 0;
              const unread = signal?.unread || mentions > 0;
              const label = server.name + (unread ? ', unread messages' : '')
                + (mentions ? ', ' + mentions + (mentions === 1 ? ' mention' : ' mentions') : '');
              const content = <>
                <CommunityMark server={server} />
                {unread ? <span className="tb-community-activity-badge" aria-hidden="true">
                  {mentions ? (mentions > 99 ? '99+' : mentions) : null}
                </span> : null}
              </>;
              const shared = {
                className: 'tb-rail-link tb-rail-community' + (selected ? ' is-current' : '')
                  + (unread ? ' is-unread' : '') + (mentions ? ' has-mentions' : ''),
                title: label,
                'aria-label': label,
                onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => keyboardContext(event, (anchor) =>
                  setMenu({ ...anchor, serverId: server.id, name: server.name })),
                onContextMenu: (event: MouseEvent<HTMLElement>) => {
                  event.preventDefault();
                  setMenu({ x: event.clientX, y: event.clientY, serverId: server.id, name: server.name, origin: event.currentTarget });
                },
              };
              return onPreview
                ? <button key={server.id} type="button" {...shared} aria-pressed={selected} onClick={event => onPreview(path, event.currentTarget)}>
                  {content}
                </button>
                : <Link key={server.id} to={path} {...shared} aria-current={selected ? 'location' : undefined}>
                  {content}
                </Link>;
            })}
            {state.status === 'loading' ? <span className="tb-rail-note" role="status" aria-label="Loading communities">…</span> : null}
            {state.status === 'failed' ? <button type="button" className="tb-rail-link tb-rail-link--retry"
              title="Retry loading communities" aria-label="Retry loading communities" onClick={() => void loadPlaces(true)}>
              <Icon name="refresh" size={18} />
            </button> : null}
          </div> : null}
        <FederatedRail pathname={pathname} onPreview={onPreview} />
        <div className="tc-rail-section tc-rail-actions" role="group" aria-label="Community actions">
          <span className="tc-rail-divider" aria-hidden="true" />
          <Link className="tb-rail-link tb-rail-add" to="/servers/new" title="Create a community" aria-label="Create a community">
            <Icon name="plus" size={19} />
          </Link>
          <Link className={'tb-rail-link' + ((pathname === '/discover' || pathname === '/discover/templates') ? ' is-current' : '')}
            to="/discover" title="Discover" aria-label="Discover" aria-current={(pathname === '/discover' || pathname === '/discover/templates') ? 'page' : undefined}>
            <Icon name="compass" size={19} />
          </Link>
        </div>
      </div>
    </nav>
    {menu ? <Menu x={menu.x} y={menu.y} returnFocus={menu.origin} onClose={() => setMenu(null)} label={menu.name} items={[
      { label: 'Open community', icon: <Icon name="layers" />, onSelect: () => navigate('/server/' + menu.serverId) },
      { label: 'Open workspace', icon: <Icon name="grid" />, onSelect: () => navigate('/server/' + menu.serverId + '/workspace') },
      { label: 'Copy link', icon: <Icon name="link" />, onSelect: () => { void copyAppLink('/server/' + menu.serverId)?.catch(() => {}); } },
    ]} /> : null}
  </>;
}

const HOME_LINKS = [
  { to: '/', title: 'Home', localeKey: 'nav.home', icon: 'home', aliases: ['/home'] },
  { to: '/communities', title: 'Communities', localeKey: 'nav.communities', icon: 'layers', aliases: ['/menu'] },
  { to: '/discover', title: 'Discover', localeKey: 'nav.discover', icon: 'compass' },
  { to: '/discover/templates', title: 'Marketplace', localeKey: 'nav.marketplace', icon: 'grid' },
  { to: '/search', title: 'Search', localeKey: 'action.search', icon: 'search' },
  { to: '/notifications', title: 'Notifications', localeKey: 'nav.notifications', icon: 'bell' },
  { to: '/collections', title: 'Collections', localeKey: 'nav.collections', icon: 'bookmark' },
  { to: '/you', title: 'You', localeKey: 'nav.you', icon: 'users' },
  { to: '/settings', title: 'Settings', localeKey: 'nav.settings', icon: 'settings' },
  { to: '/federation', title: 'Federation', localeKey: 'nav.federation', icon: 'globe', aliases: ['/instances'] },
];
function HomeColumn({ pathname, adminShortcut = true }: { pathname: string; adminShortcut?: boolean }) {
  const { t } = useTranslation();
  const { user } = useStore(session);
  return (
    <>
      <p className="tb-column-title">{t('nav.places', 'Your places')}</p>
      {HOME_LINKS.map((entry) => {
        const active = pathname === entry.to || (entry.aliases || []).includes(pathname)
          || (entry.to === '/collections' && pathname.startsWith('/collections/'));
        return <Link key={entry.to} className={'tb-column-link' + (active ? ' is-current' : '')}
          to={entry.to} aria-current={active ? 'page' : undefined}>
          <Icon name={entry.icon} size={15} />
          <span>{t(entry.localeKey, entry.title)}</span>
        </Link>;
      })}
      {adminShortcut && user?.isAdmin === true ? <Link className={'tb-column-link' + (pathname.startsWith('/admin') ? ' is-current' : '')}
        to="/admin" aria-current={pathname === '/admin' ? 'page' : undefined}>
        <Icon name="shield" size={15} /><span>Administration</span>
      </Link> : null}
    </>
  );
}

// The local column lists actual conversations, rather than creating a new DM
// from a friend every time the reader chooses an existing thread.
function DmsColumn({ pathname }: { pathname: string }) {
  const [query, setQuery] = useState('');
  const [conversations, setConversations] = useState<DmSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; origin: HTMLElement; dm: DmSummary } | null>(null);
  useEffect(() => {
    let live = true;
    let version = 0;
    async function read() {
      const current = ++version;
      try {
        const rows = await Api.dms();
        if (live && current === version) {
          setConversations(Array.isArray(rows) ? rows.slice().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')) : []);
          setError(null);
        }
      } catch (e) { if (live && current === version) setError(message(e)); }
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refresh() { clearTimeout(timer); timer = setTimeout(() => void read(), 240); }
    void read();
    const offLocal = onInboxChanged(refresh);
    const offConversation = realtime.on(dmEvents.conversation, refresh);
    const offMessage = realtime.on(dmEvents.message, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      live = false; clearTimeout(timer); offLocal(); offConversation(); offMessage();
      window.removeEventListener('focus', refresh);
    };
  }, [pathname]);
  useEffect(() => setMenu(null), [pathname]);

  const visible = conversations?.filter(dm => conversationName(dm).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <>
    <label className="tb-find-dm">
      <Icon name="search" size={15} />
      <input type="search" aria-label="Find a conversation" placeholder="Find a conversation"
        value={query} onChange={event => setQuery(event.currentTarget.value)} />
    </label>
    <Link className={'tb-column-link' + (pathname === '/dms' ? ' is-current' : '')}
      to="/dms" aria-current={pathname === '/dms' ? 'page' : undefined}>
      <Icon name="message" size={15} /><span>All conversations</span>
    </Link>
    <Link className={'tb-column-link' + (pathname === '/friends' ? ' is-current' : '')}
      to="/friends" aria-current={pathname === '/friends' ? 'page' : undefined}>
      <Icon name="users" size={15} /><span>Friends</span>
    </Link>
    <p className="tb-column-title">Recent conversations</p>
    {error ? <p className="tb-column-note" role="alert">{error}</p> : null}
    {conversations === null && !error ? <p className="tb-column-note" role="status">Reading conversations…</p>
      : conversations?.length === 0 ? <p className="tb-column-note">No conversations yet.</p>
        : visible?.length === 0 ? <p className="tb-column-note">No conversations match.</p>
        : visible?.map(dm => {
          const address = '/dms/' + dm.id;
          const name = conversationName(dm);
          const active = pathname === address;
          return <Link key={dm.id} to={address} className={'tb-column-link tb-dm-side-link' + (active ? ' is-current' : '')}
            title={name} aria-current={active ? 'page' : undefined}
            onKeyDown={(event) => keyboardContext(event, (anchor) => setMenu({ ...anchor, dm }))}
            onContextMenu={event => {
              event.preventDefault();
              setMenu({ x: event.clientX, y: event.clientY, origin: event.currentTarget, dm });
            }}>
            <span className="tb-dm-side-face" aria-hidden="true">
              {dm.isGroup ? <Icon name="users" size={13} /> : Array.from(name)[0]?.toUpperCase() || '?'}
            </span>
            <span className="tb-channel-name">{name}</span>
            {!!dm.unreadCount && !active ? <span className="tb-dm-side-unread" aria-label={dm.unreadCount + ' unread messages'}>
              {dm.unreadCount > 99 ? '99+' : dm.unreadCount}
            </span> : null}
          </Link>;
        })}
    {menu ? <Menu x={menu.x} y={menu.y} returnFocus={menu.origin} label={conversationName(menu.dm)} onClose={() => setMenu(null)} items={[
      { label: 'Open conversation', icon: <Icon name="message" />, onSelect: () => navigate('/dms/' + menu.dm.id) },
      { label: 'Copy link', icon: <Icon name="link" />, onSelect: () => { void copyAppLink('/dms/' + menu.dm.id)?.catch(() => {}); } },
    ]} /> : null}
  </>;
}


function channelIcon(type?: string): string {
  const value = String(type || 'text');
  if (value === 'voice' || value === 'stage') return 'volume';
  if (value === 'forum') return 'message';
  if (value === 'announcement') return 'bell';
  return 'hash';
}

// The channels of one community, grouped by the categories the server sent.
// A category collapses; the state is this visit's, not a stored preference.
function CommunityColumn({ serverId, pathname, visible }: { serverId: string; pathname: string; visible: boolean }) {
  const [serverMenu, setServerMenu] = useState<{ x: number; y: number; origin: HTMLElement } | null>(null);
  const [createMenu, setCreateMenu] = useState<(ContextAnchor & { category?: CategoryRow }) | null>(null);
  const [creation, setCreation] = useState<SidebarCreation | null>(null);
  const [editingChannel, setEditingChannel] = useState<{ row: ChannelRow; origin: HTMLElement } | null>(null);
  const [createNotice, setCreateNotice] = useState('');
  const createTrigger = useRef<HTMLButtonElement>(null);
  const [serverCopy, setServerCopy] = useState('');
  const [serverInfo, setServerInfo] = useState<{ address: string; details: ServerSummary } | null>(null);
  const [branding, setBranding] = useState<{ id: string; url: string } | null>(null);
  const [tree, setTree] = useState<ChannelTree | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ x: number; y: number; channel: ChannelRow; origin: HTMLElement } | null>(null);
  const [muted, setMuted] = useState<Set<string>>(new Set());
  const [muteBusy, setMuteBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const state = useStore(places);
  const viewerId = useStore(session).user?.id;
  const activity = useChannelActivity(serverId, viewerId, visible);
  const server = state.servers.find((entry) => String(entry.id) === String(serverId))
    || (serverInfo?.address === serverId ? serverInfo.details : undefined);
  const communityPath = '/server/' + encodeURIComponent(serverId);
  const grants = (permission: string) => !!(server?.is_owner || server?.permissions?.includes('*') || server?.permissions?.includes(permission));
  const canCreate = grants('MANAGE_CHANNELS');
  function openCreationMenu(anchor: ContextAnchor, category?: CategoryRow) {
    setMenu(null); setServerMenu(null);
    setCreateMenu({ ...anchor, category });
  }
  function creationActions(category?: CategoryRow): MenuItem[] {
    return [
      { label: 'Create channel', icon: <Icon name="plus" />, onSelect: () => { setCreateNotice(''); setCreation({ kind: 'channel', category }); } },
      { label: 'Create category', icon: <Icon name="folder" />, onSelect: () => { setCreateNotice(''); setCreation({ kind: 'category' }); } },
    ];
  }
  function created(categoryId?: string) {
    setCreateNotice(creation?.kind === 'category' ? 'Category created.' : 'Channel created.');
    setCreation(null);
    if (categoryId) setCollapsed((previous) => {
      const next = new Set(previous);
      next.delete(categoryId);
      return next;
    });
    void loadChannels(serverId, true).then(setTree).catch(() => setCreateNotice('Created, but the sidebar could not refresh. Reload to see it.'));
  }
  useEffect(() => {
    let live = true;
    async function readBanner() {
      const summary = server || await Api.server(serverId);
      if (live && !server) setServerInfo({ address: serverId, details: summary });
      const address = summary.banner_url;
      const url = address ? await mediaUrl(address) : null;
      if (live) setBranding(url ? { id: serverId, url } : null);
    }
    void readBanner().catch(() => { if (live) setBranding(null); });
    return () => { live = false; };
  }, [serverId, server?.banner_url]);
  useEffect(() => { setServerMenu(null); setServerCopy(''); setCreateMenu(null); setCreation(null); setCreateNotice(''); }, [pathname]);


  useEffect(() => {
    let live = true;
    setTree(null);
    setError(null);
    loadChannels(serverId)
      .then((value) => { if (live) setTree(value); })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, [serverId]);

  const hasVoiceRosters = tree?.channels?.some(channel => Array.isArray(channel.participants)) ?? false;
  useEffect(() => {
    if (!hasVoiceRosters || !visible) return;
    return observeChannelOccupants(serverId, setTree);
  }, [hasVoiceRosters, serverId, visible]);

  useEffect(() => {
    let live = true;
    Api.mutes().then(value => {
      if (live && Array.isArray(value)) setMuted(new Set(value.map(String)));
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  async function changeMute(channelId: string, next: boolean) {
    setActionError(null);
    setMuteBusy(channelId);
    try {
      if (next) await Api.muteChannel(channelId);
      else await Api.unmuteChannel(channelId);
      setMuted(previous => {
        const updated = new Set(previous);
        if (next) updated.add(channelId);
        else updated.delete(channelId);
        return updated;
      });
      notifyChannelActivity(serverId);
    } catch (failure) {
      setActionError(message(failure));
    } finally { setMuteBusy(null); }
  }

  const toggle = (id: string) => setCollapsed((previous) => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const categories = (tree?.categories || []) as CategoryRow[];
  const channels = (tree?.channels || []).slice()
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const inCategory = (categoryId: string | null) => channels.filter(
    (channel) => String(channel.category_id || '') === String(categoryId || ''),
  );

  const channelPath = (id: string) => '/server/' + serverId + '/channel/' + id;
  const channelRow = (channel: ChannelRow) => {
    // Stage entry stays explicit until its listen-only policy can be enforced.
    const quickJoin = channel.type === 'voice';
    const isMuted = muted.has(String(channel.id));
    const signal = isMuted ? undefined : activity.get(channel.id);
    const count = signal?.mentions || 0;
    const unread = signal?.unread || false;
    const status = [isMuted ? 'muted' : '', unread ? 'unread messages' : '',
      count ? count + (count === 1 ? ' mention' : ' mentions') : ''].filter(Boolean).join(', ');
    const statusId = 'channel-activity-' + channel.id;
    return (
    <div key={channel.id} className="tb-channel-row">
      <Link
        className={'tb-column-link tb-channel'
          + (pathname.endsWith('/' + channel.id) ? ' is-current' : '')
          + (isMuted ? ' is-muted' : '') + (unread ? ' is-unread' : '')}
        aria-current={pathname.endsWith('/' + channel.id) ? 'page' : undefined}
        aria-describedby={status ? statusId : undefined}
        to={channelPath(channel.id)}
        title={channel.name}
        onClick={quickJoin ? event => {
          // The first click opens the room. The second must not add another history entry.
          if (event.detail > 1 && isVoiceRoomDoubleClick(event)) event.preventDefault();
        } : undefined}
        onDoubleClick={quickJoin ? event => {
          if (!isVoiceRoomDoubleClick(event)) return;
          event.preventDefault();
          void joinVoiceRoom({ id: channel.id, name: channel.name, serverId, type: 'voice' }, viewerId);
        } : undefined}
        onKeyDown={(event) => keyboardContext(event, (anchor) => setMenu({ ...anchor, channel }))}
        onContextMenu={(event) => {
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          setMenu({ x: event.clientX, y: event.clientY, channel, origin: event.currentTarget });
        }}
      >
        {unread ? <span className="tb-channel-unread-marker" aria-hidden="true" /> : null}
        <Icon name={channelIcon(channel.type)} size={15} />
        <span className="tb-channel-name">{channel.name}</span>
        {count > 0 ? <span className="tb-channel-mention-badge" aria-hidden="true"
          title={count + (count === 1 ? ' mention' : ' mentions')}>{count > 99 ? '99+' : count}</span> : null}
        {isMuted ? <span className="tb-channel-muted" title="Muted" aria-label="Muted">
          <Icon name="bell" size={13} />
        </span> : null}
      </Link>
      <button type="button" className="tb-tool tb-channel-actions" aria-label={'Actions for ' + channel.name}
        aria-haspopup="menu" aria-expanded={menu?.channel.id === channel.id} onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({ x: rect.right - 190, y: rect.bottom + 5, channel, origin: event.currentTarget });
        }}>
        <Icon name="more" size={15} />
      </button>
      {status ? <span id={statusId} hidden>{status}</span> : null}
      <ChannelOccupants channel={channel} actions={{ serverId, viewerId, owner: server?.is_owner, permissions: server?.permissions }} />
    </div>
    );
  };

  return (
    <div className="tb-community-column" onContextMenu={(event) => {
      if (!canCreate || event.defaultPrevented || !(event.target instanceof Element) ||
        event.target.closest('a, button, input, select, textarea, [role="menu"], [role="dialog"]')) return;
      const origin = createTrigger.current;
      if (!origin) return;
      event.preventDefault();
      openCreationMenu({ x: event.clientX, y: event.clientY, origin });
    }}>
      <button type="button" className={'tb-column-place tb-community-banner tb-server-header' + (branding?.id === serverId ? ' has-banner' : '')}
        aria-label={(server?.name || 'Community') + ' menu'} aria-haspopup="menu" aria-expanded={!!serverMenu}
        onKeyDown={(event) => keyboardContext(event, (anchor) => {
          setMenu(null); setServerMenu(anchor); setServerCopy('');
        })}
        onClick={(event) => {
          const origin = event.currentTarget;
          const rect = origin.getBoundingClientRect();
          setMenu(null); setServerMenu(previous => previous ? null : { x: rect.left, y: rect.bottom + 5, origin }); setServerCopy('');
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          const origin = event.currentTarget;
          origin.focus({ preventScroll: true });
          setMenu(null); setServerMenu({ x: event.clientX, y: event.clientY, origin }); setServerCopy('');
        }}>
        {branding?.id === serverId ? <img className="tb-community-banner-img" src={branding.url} alt="" onError={() => setBranding(null)} /> : null}
        <span className="tb-column-place-face" aria-hidden="true">
          {server ? <CommunityMark server={server} /> : '?'}
        </span>
        <span className="tb-column-place-name">{server ? server.name : 'This community'}</span>
        <Icon name="chevron-down" size={14} />
      </button>
      {serverMenu ? <Menu x={serverMenu.x} y={serverMenu.y} returnFocus={serverMenu.origin} onClose={() => setServerMenu(null)}
        label={(server?.name || 'Community') + ' actions'} items={[
          { label: 'Community overview', icon: <Icon name="home" />, onSelect: () => navigate(communityPath) },
          { label: 'Member directory', icon: <Icon name="users" />, onSelect: () => navigate(communityPath + '/members') },
          ...(['MANAGE_SERVER', 'MANAGE_ROLES', 'MANAGE_CHANNELS', 'MANAGE_INVITES', 'MANAGE_REPORTS', 'KICK_MEMBERS', 'BAN_MEMBERS'].some(grants) ? [
            { label: 'Community settings', icon: <Icon name="settings" />, onSelect: () => navigate(communityPath + '/settings') },
          ] : []),
          ...(grants('MANAGE_INVITES') ? [
            { label: 'Manage invites', icon: <Icon name="link" />, onSelect: () => navigate(communityPath + '/settings/invites') },
          ] : []),
          ...(canCreate ? [{ separator: true }, ...creationActions()] : []),
          { separator: true },
          { label: 'Copy community link', icon: <Icon name="link" />, onSelect: () => {
            setActionError(null);
            const copy = copyAppLink(communityPath);
            if (!copy) setActionError('Clipboard access is not available.');
            else void copy.then(() => setServerCopy('Community link copied.')).catch(() => setActionError('The community link could not be copied.'));
          } },
        ]} /> : null}
      {serverCopy ? <p className="tb-column-note" role="status">{serverCopy}</p> : null}
      <Link className={'tb-column-link' + (pathname.startsWith('/server/' + serverId + '/workspace') ? ' is-current' : '')}
        to={'/server/' + serverId + '/workspace'}>
        <Icon name="layers" size={15} /><span>Workspace</span>
      </Link>
      <Link className={'tb-column-link' + (pathname === '/server/' + serverId + '/memory' ? ' is-current' : '')}
        to={'/server/' + serverId + '/memory'}>
        <Icon name="bookmark" size={15} /><span>Memory</span>
      </Link>
      {canCreate ? <div className="tb-channel-create-bar">
        <span className="tb-column-title">Channels</span>
        <button ref={createTrigger} type="button" className="tb-tool tb-channel-create-trigger"
          aria-label="Channel list actions" aria-haspopup="menu" aria-expanded={!!createMenu && !createMenu.category}
          onClick={(event) => {
            const origin = event.currentTarget;
            const box = origin.getBoundingClientRect();
            openCreationMenu({ x: box.left, y: box.bottom, origin });
          }}
          onKeyDown={(event) => keyboardContext(event, openCreationMenu)}
          onContextMenu={(event) => {
            event.preventDefault();
            openCreationMenu({ x: event.clientX, y: event.clientY, origin: event.currentTarget });
          }}><Icon name="plus" size={15} /></button>
      </div> : <h2 className="tb-iphone-channel-heading">Channels</h2>}
      {createNotice ? <p className="tb-column-note" role="status">{createNotice}</p> : null}
      {canCreate && createMenu ? <Menu x={createMenu.x} y={createMenu.y} returnFocus={createMenu.origin}
        label={createMenu.category ? createMenu.category.name + ' actions' : 'Channel list actions'}
        onClose={() => setCreateMenu(null)} items={creationActions(createMenu.category)} /> : null}
      {canCreate && creation ? <SidebarCreateDialog request={creation} categories={categories}
        serverId={serverId} close={() => setCreation(null)} saved={created} /> : null}
      {actionError ? <p className="tb-column-note" role="alert">{actionError}</p> : null}
      {error ? <p className="tb-column-note">{error}</p>
        : tree === null ? <p className="tb-column-note" role="status">Reading the channels…</p>
          : channels.length === 0 && categories.length === 0 ? <p className="tb-column-note">No channels yet.</p>
            : (
              <div className="tb-channel-list">
                {inCategory(null).map(channelRow)}
                {categories.map((category) => (
                  <section key={category.id} className="tb-channel-group">
                    <button
                      type="button"
                      className="tb-category"
                      aria-expanded={!collapsed.has(category.id)}
                      onKeyDown={(event) => { if (canCreate) keyboardContext(event, (anchor) => openCreationMenu(anchor, category)); }}
                      onContextMenu={(event) => {
                        if (!canCreate) return;
                        event.preventDefault();
                        openCreationMenu({ x: event.clientX, y: event.clientY, origin: event.currentTarget }, category);
                      }}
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
      {editingChannel && canCreate ? <SidebarChannelEditor key={editingChannel.row.id}
        serverId={serverId} channel={editingChannel.row} categories={categories}
        close={() => {
          const origin = editingChannel.origin;
          setEditingChannel(null);
          requestAnimationFrame(() => { if (origin.isConnected) origin.focus(); });
        }}
        saved={() => void loadChannels(serverId, true).then(setTree)
          .catch(() => setActionError('Saved, but the channel list could not refresh.'))} /> : null}
      {menu ? (
        <Menu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          label={menu.channel.name}
          returnFocus={menu.origin}
          items={[
            {
              label: 'Open channel', icon: <Icon name={channelIcon(menu.channel.type)} />,
              onSelect: () => navigate(channelPath(menu.channel.id)),
            },
            {
              label: 'Copy link', icon: <Icon name="link" />,
              onSelect: () => {
                const copy = copyAppLink(channelPath(menu.channel.id));
                if (!copy) setActionError('Clipboard access is not available.');
                else void copy.catch(() => setActionError('The channel link could not be copied.'));
              },
            },
            ...(canCreate ? [{
              label: 'Edit Channel', icon: <Icon name="settings" />,
              onSelect: () => setEditingChannel({ row: menu.channel, origin: menu.origin }),
            }] : []),
            { separator: true },
            {
              label: muted.has(String(menu.channel.id)) ? 'Unmute channel' : 'Mute channel',
              icon: <Icon name={muted.has(String(menu.channel.id)) ? 'bell' : 'volume-off'} />,
              disabled: muteBusy !== null,
              onSelect: () => void changeMute(String(menu.channel.id), !muted.has(String(menu.channel.id))),
            },
          ]}
        />
      ) : null}
    </div>
  );
}

function Column({ pathname, visible = true, adminShortcut = true }: { pathname: string; visible?: boolean; adminShortcut?: boolean }) {
  if (federatedLocation(pathname)) return <FederatedColumn pathname={pathname} />;
  const community = matchRoute(['/server/:id'], pathname);
  if (community) return <CommunityColumn key={community.params.id} serverId={community.params.id || ''} pathname={pathname} visible={visible} />;
  const canonical = pathname === '/account' || pathname.startsWith('/account/')
    ? '/settings' + pathname.slice('/account'.length) : pathname === '/extensions' ? '/settings/extensions' : pathname;
  if (canonical === '/settings' || canonical.startsWith('/settings/')) {
    return <SettingsNavigation pathname={canonical.replace(/\/$/, '')} />;
  }
  if (pathname === '/dms' || pathname.startsWith('/dms/') || pathname === '/friends') {
    return <DmsColumn pathname={pathname} />;
  }
  return <HomeColumn pathname={pathname} adminShortcut={adminShortcut} />;
}

export function Shell({ children, pathname }: { children: ReactNode; pathname: string }) {
  const iphoneWebApp = useIPhoneWebApp();
  const { t } = useTranslation();
  const [registered, setRegistered] = useState<{ path: string; regions: ContextualRegions } | null>(null);
  const register = useCallback((regions: ContextualRegions) => {
    const next = { path: pathname, regions };
    setRegistered(next);
    return () => setRegistered(current => current === next ? null : current);
  }, [pathname]);
  const active = registered?.path === pathname ? registered.regions : undefined;
  const workspace = resolveWorkspace(pathname, active?.voice);
  const inspector = active?.inspector;
  const [navigationWidth, setNavigationWidth] = usePanelWidth('navigation', 248, 180, 328);
  const [inspectorWidth, setInspectorWidth] = usePanelWidth('inspector', 264, 212, 348);
  useEffect(() => { document.title = workspace.title + ' · Trycord'; }, [pathname, workspace.title]);
  const sessionState = useStore(session);
  const [stageTarget, setStageTarget] = useState<HTMLDivElement | null>(null);
  const [desktopWidth, setDesktopWidth] = useState(() => globalThis.matchMedia?.('(min-width: 901px)')?.matches ?? false);
  // A wide iPhone rotated to landscape is still a compact installed shell.
  const desktop = desktopWidth && !iphoneWebApp;
  const [, setVoiceRevision] = useState(0);
  useEffect(() => voiceSession.subscribe(() => setVoiceRevision(value => value + 1)), []);
  const seat = voiceSession.current();
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const drawerOpen = drawerPath === pathname;
  const [atlasPath, setAtlasPath] = useState<string | null>(null);
  const scope = atlasPath ?? pathname;
  const atlasBackControl = useRef<HTMLButtonElement>(null);
  const atlasPreviewOrigin = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (iphoneWebApp && atlasPath) atlasBackControl.current?.focus({ preventScroll: true });
  }, [iphoneWebApp, atlasPath]);
  const openAtlas = () => { setAtlasPath(null); setDrawerPath(pathname); };
  const closeAtlas = () => { setDrawerPath(null); setAtlasPath(null); };
  const atlasLift = useDirectionalSwipe('up', drawerOpen ? undefined : openAtlas);
  const atlasLower = useDirectionalSwipe('down', drawerOpen ? closeAtlas : undefined);
  const [collapsed, setCollapsed] = useState({community:false,settings:false});
  const columnKey = workspace.navigation === 'settings' ? 'settings' : 'community';
  const columnVisible = !collapsed[columnKey];
  useEffect(() => { setDrawerPath(null); }, [pathname]);
  useEffect(() => {
    const wide = window.matchMedia?.('(min-width: 901px)');
    if (!wide?.addEventListener) return;
    const updateWidth = () => {
      setDesktopWidth(wide.matches);
      if (wide.matches && !iphoneWebApp) setDrawerPath(null);
    };
    wide.addEventListener('change', updateWidth);
    return () => wide.removeEventListener('change', updateWidth);
  }, [iphoneWebApp]);
  const [profile, setProfile] = useState<{ id:string; path:string; expanded?:boolean } | null>(null);
  useEffect(() => { setProfile(null); }, [pathname]);
  const openProfile = (id: string) => setProfile({ id, path: pathname });
  const viewerId = sessionState.user?.id;
  const openLayout = workspace.navigation === 'top';
  const hasRail = workspace.navigation === 'community';
  const accountOwnsTop = openLayout || workspace.navigation === 'settings';
  const deck = workspace.navigation === 'settings';
  const personalProfile = useMemo(() => viewerId ? openProfile : null, [viewerId, pathname]);
  const roomLink = seat.joined && seat.channel?.serverId && seat.channel.id
    ? '/server/' + encodeURIComponent(seat.channel.serverId) + '/channel/' + encodeURIComponent(seat.channel.id) : undefined;
  const pillRoomLink = iphoneWebApp && roomLink !== pathname ? roomLink : undefined;
  const [leaving, setLeaving] = useState(false);
  const advancedSettings = useSettingsPresentation() === 'advanced';
  const [accountMenu, setAccountMenu] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => { void loadPlaces(); }, []);
  useEffect(() => {
    void refreshFederatedPlaces();
    const refreshVisible = () => { if (document.visibilityState === 'visible') void refreshFederatedPlaces(true); };
    document.addEventListener('visibilitychange', refreshVisible);
    return () => document.removeEventListener('visibilitychange', refreshVisible);
  }, [sessionState.user?.id]);

  async function leave(): Promise<void> {
    setLeaving(true);
    try {
      await signOut();
      navigate('/login');
    } finally {
      setLeaving(false);
    }
  }

  if (workspace.navigation === 'owned') return <div className="tc-owned-workspace" data-workspace={workspace.kind}>{children}</div>;
  return (
    <WorkspaceRegions.Provider value={register}>
    <ProfilePopupContext.Provider value={personalProfile}>
    <div data-shell-mode={iphoneWebApp ? 'iphone-web-app' : undefined}
      data-workspace-layout={openLayout ? 'open' : deck ? 'settings' : 'contextual'} data-workspace={workspace.kind}
      data-workspace-width={workspace.width} data-workspace-light={workspaceLight(pathname)}
      style={{'--tf-navigation': navigationWidth + 'px', '--tf-inspector': inspectorWidth + 'px'} as CSSProperties} className={'tb-workspace' + (inspector ? ' has-inspector' : '') + (columnVisible ? '' : ' hides-column')}>
      <WorkspaceBar pathname={pathname} menuOpen={drawerOpen} columnVisible={columnVisible} openLayout={openLayout}
        workspaceTitle={workspace.title} roomLink={pillRoomLink ? undefined : roomLink} desktop={desktop} communityReturn={workspace.kind === "voice"} showDestinations={openLayout || deck}
        onOpenColumn={openAtlas} onToggleColumn={() => setCollapsed(value => ({...value,[columnKey]:!value[columnKey]}))} stageTarget={setStageTarget} />
      {/* Do not mount invisible desktop navigation on phones. Its data reads,
          realtime subscriptions and community artwork belong to the open Atlas. */}
      {desktop && !openLayout ? <>
        {hasRail ? <PlaceRail pathname={pathname} /> : null}
        {columnVisible ? <aside className="tb-column" aria-label={deck ? 'Settings sections' : 'This place'}>
          <div className="tb-column-body"><Column pathname={pathname} visible /></div>
          {hasRail ? <PanelDivider label="Channel navigation width" value={navigationWidth} min={180} max={328} onChange={setNavigationWidth} /> : null}
        </aside> : null}
      </> : null}
      {desktop ? <footer className="tb-column-foot" data-account-top={accountOwnsTop || undefined} aria-label="Your account controls">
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
            {seat.joined ? <>
              <button type="button" className="tb-tool tb-account-voice" disabled={seat.listenOnly}
                aria-label={seat.muted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={seat.muted}
                onClick={() => voiceSession.setMuted(!seat.muted)}>
                <Icon name={seat.muted ? 'mic-off' : 'mic'} size={17} />
              </button>
              <button type="button" className="tb-tool tb-account-voice"
                aria-label={seat.deafened ? 'Turn listening back on' : 'Deafen'} aria-pressed={seat.deafened}
                onClick={() => voiceSession.setDeafened(!seat.deafened)}>
                <Icon name={seat.deafened ? 'headphones-off' : 'headphones'} size={17} />
              </button>
            </> : null}
            <Link to="/settings" className="tb-tool tb-account-settings" aria-label="Account settings" title="Account settings">
              <Icon name="settings" size={17} />
            </Link>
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
                ...(advancedSettings ? [
                  { separator: true },
                  ...DENSITIES.map((name) => ({
                    label: name.charAt(0).toUpperCase() + name.slice(1) + ' density',
                    checked: storedDensity() === name,
                    onSelect: () => { applyDensity(name); },
                  })),
                ] : []),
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
      </footer> : null}
      <main className="tb-stage" id="stage"><span className="tc-workspace-seam" aria-hidden="true" />
      {pillRoomLink ? <IPhoneVoicePill key={pillRoomLink} seat={seat} roomLink={pillRoomLink} /> : null}
      <StageToolbarTarget.Provider value={desktop && !openLayout ? stageTarget : null}>
        {children}
      </StageToolbarTarget.Provider></main>
      {inspector ? <aside className="tb-inspector" aria-label="Details"><PanelDivider label="Inspector width" value={inspectorWidth} min={212} max={348} onChange={setInspectorWidth} reverse />{inspector}</aside> : null}
      {!desktop ? <nav className="tb-thumb-dock" aria-label="Mobile shortcuts"
        data-atlas-open={iphoneWebApp && drawerOpen ? true : undefined}>
        <Link to="/dms" aria-current={/^\/(dms|friends)(\/|$)/.test(pathname) ? 'location' : undefined}>
          <Icon name="message" size={19} /><span>{t('nav.messages', 'Messages')}</span>
        </Link>
        <Link to="/notifications" aria-current={pathname === '/notifications' ? 'page' : undefined}>
          <Icon name="bell" size={19} /><span>{t('nav.alerts', 'Alerts')}</span>
        </Link>
        <button type="button" className="tb-atlas-launch" aria-haspopup="dialog" aria-expanded={drawerOpen}
          aria-label="Open Atlas" style={{ '--atlas-lift': -atlasLift.offset + 'px' } as CSSProperties}
          onClick={openAtlas} {...atlasLift.handlers}>
          <span className="tb-atlas-grip" aria-hidden="true" />
          <Icon name="compass" size={20} /><span>Atlas</span>
        </button>
        <Link to="/search" aria-current={pathname === '/search' ? 'page' : undefined}>
          <Icon name="search" size={19} /><span>{t('action.search', 'Search')}</span>
        </Link>
        <Link to="/settings" aria-current={/^\/(settings|account)(\/|$)/.test(pathname) ? 'location' : undefined}>
          <Icon name="settings" size={19} /><span>{t('nav.settings', 'Settings')}</span>
        </Link>
      </nav> : null}
      {!desktop && drawerOpen ? <Dialog open navigation title="Atlas" onClose={closeAtlas}
        handle={<button type="button" className="tb-atlas-dismiss" aria-label="Close Atlas"
          onClick={closeAtlas} {...atlasLower.handlers}><span className="tb-atlas-grip"
            style={{ '--atlas-lift': Math.min(20, atlasLower.offset / 3) + 'px' } as CSSProperties} aria-hidden="true" /></button>}>
        <div className="tb-mobile-navigation" data-iphone-atlas={iphoneWebApp || undefined} onClick={event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          const link = (event.target as Element).closest('a[href]');
          if (link?.getAttribute('href') === routeHref(pathname)) closeAtlas();
        }}>
          {iphoneWebApp && atlasPath ? <button type="button" className="tb-atlas-preview-back" ref={atlasBackControl}
            onClick={() => {
              setAtlasPath(null);
              atlasPreviewOrigin.current?.focus({ preventScroll: true });
            }}>
            <Icon name="chevron-left" size={18} /><span>{t('action.back', 'Back')} · Atlas</span>
          </button> : <p className="tb-atlas-intro">{/^\/(settings|account)(\/|$)/.test(scope) ? 'Choose a settings section or switch to a community.' : 'Open a community, find somewhere new, or switch sections.'}</p>}
          <PlaceRail pathname={scope} embedded onPreview={(path, origin) => {
            const currentCommunity = matchRoute(['/server/:id'], pathname);
            if (iphoneWebApp && !atlasPath) {
              atlasPreviewOrigin.current = origin ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
            }
            setAtlasPath(currentCommunity && path === '/server/' + currentCommunity.params.id ? null : path);
          }} />
          <div className="tb-mobile-column-body" key={scope}>
            <Link to={activitiesPath} className={'tb-column-link' + (activitiesCurrent(pathname) ? ' is-current' : '')}
              aria-current={activitiesCurrent(pathname)}>
              <Icon name="gamepad" size={17} /><span>Activities</span>
            </Link>
            {sessionState.user?.isAdmin === true ? <Link to="/admin" className="tb-column-link">
              <Icon name="shield" size={17} /><span>Administration</span>
            </Link> : null}
            <Column pathname={scope} adminShortcut={false} />
            {seat.joined ? <div className="tb-atlas-voice" aria-label="Active voice controls">
              <button type="button" className="tb-tool" disabled={seat.listenOnly}
                aria-label={seat.muted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={seat.muted}
                onClick={() => voiceSession.setMuted(!seat.muted)}><Icon name={seat.muted ? 'mic-off' : 'mic'} size={18} /></button>
              <button type="button" className="tb-tool"
                aria-label={seat.deafened ? 'Turn listening back on' : 'Deafen'} aria-pressed={seat.deafened}
                onClick={() => voiceSession.setDeafened(!seat.deafened)}><Icon name={seat.deafened ? 'headphones-off' : 'headphones'} size={18} /></button>
            </div> : null}
            <button type="button" className="tb-column-link" disabled={leaving} onClick={() => void leave()}>
              <Icon name="logout" size={15} />{leaving ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      </Dialog> : null}
      {profile && profile.path === pathname && viewerId ? <Dialog open mobileProfile profileExpanded={profile.expanded} title="Member profile" onClose={()=>setProfile(null)}>
        <Suspense fallback={<p role="status">Opening profile…</p>}>
          <GlobalProfile key={profile.id} userId={profile.id} viewerId={viewerId} onClose={()=>setProfile(null)}
            onExpand={profile.expanded ? undefined : () => setProfile(current => current ? { ...current, expanded:true } : null)} />
        </Suspense>
      </Dialog> : null}
    </div>
    </ProfilePopupContext.Provider>
    </WorkspaceRegions.Provider>
  );
}
