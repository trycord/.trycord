import { ActivityPlatformGate } from '../features/activities/ActivityPlatformGate';
import { directActivityPlatform, scraplinePath, velocityWorkshopPath, velocityWorkshopPreview } from '../features/activities/activityCatalog';
import { scraplineAuthRoute, scraplineSignInReturn } from '../features/activities/scraplineAuthEntry';
import { AetherGameBoot } from '../features/activities/AetherGameStage';
import { useWorkspaceRegions } from './WorkspaceRegions';
import { WorkspaceError } from './WorkspaceError';
import { ActivityViewport } from '../features/activities/ActivityViewport';
import { signalBackendFailure, startBackendAvailability } from '../platform/backendAvailability';
import { RouteLoading, type LoadingView } from './RouteLoading';
import { FEDERATED_ROUTES } from '../platform/federatedRoutes';
import { SettingsSurface } from '../features/settings/SettingsSurface';
// Exact child routes prevent unsupported addresses from falling through to a parent screen.

import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';

import { backendUrl, chooseHealthyBackend, loadStaticConfig } from '../platform/config';
import { realtime, setSharedBackend } from '../platform/legacy';
import { ADMIN_COMPAT_ROUTES, matchRoute, navigate, resolveAdminSection, TWO_STEP_ENTRY, TWO_STEP_SETTINGS, usePathname } from '../platform/router';
import { bootSession, recoverBootSession, session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { WORKSPACE_ROUTES, type WorkspacePattern } from '../platform/workspaceRoutes';
import { CommunityEmojiProvider } from '../features/community/CommunityEmoji';
import { SignIn } from '../screens/SignIn';
import { Dialog } from '../ui/overlays';
import { Page, PageLink, Discover, Search, Inbox, PlacesDirectory, ServiceStatus, You } from '../screens/PageDirectory';

const BlackoutEntry = lazy(() => import('../features/activities/BlackoutEntry'));
const SovereignEntry = lazy(() => import('../features/activities/SovereignEntry'));
const ScraplineSignInEntry = lazy(() => import('../features/activities/ScraplineSignInEntry'));
const ScraplineEntry = lazy(() => import('../features/activities/ScraplineEntry'));
const VelocityEntry = lazy(() => import('../features/activities/VelocityEntry'));
const ContainmentEntry = lazy(() => import('../features/activities/ContainmentEntry'));
const AndromedaEntry = lazy(() => import('../features/activities/AndromedaEntry'));
const BridgeCrew = lazy(() => import('../features/activities/BridgeCrew'));
const BridgeEntry = lazy(() => import('../features/activities/BridgeEntry'));
const RelayWindow = lazy(() => import('../features/activities/RelayWindow'));
const RequiredTwoStepSettings = lazy(() => import('../screens/TwoStepSettings').then(m => ({ default: m.RequiredTwoStepSettings })));
const MemberSidebar = lazy(() => import('../features/members/MemberSidebar').then(m => ({ default: m.MemberSidebar })));
const DirectMessages = lazy(() => import('../screens/DirectMessages').then(m => ({ default: m.DirectMessages })));
const Friends = lazy(() => import('../screens/Friends').then(m => ({ default: m.Friends })));
const ActivitiesDirectory = lazy(() => import('../screens/ActivitiesDirectory').then(m => ({ default: m.ActivitiesDirectory })));
const Home = lazy(() => import('../screens/Home').then(m => ({ default: m.Home })));
const SettingsIndex = lazy(() => import('../screens/SettingsIndex').then(m => ({ default: m.SettingsIndex })));
const Shell = lazy(() => import('./Shell').then(m => ({ default: m.Shell })));
const BotInstallConsent = lazy(() => import('../features/bot-installs/BotInstallConsent').then(m => ({ default: m.BotInstallConsent })));
const SupportDesk = lazy(() => import('../features/support/SupportDesk').then(m => ({ default: m.SupportDesk })));
const AppearanceSettings = lazy(() => import('../screens/AppearanceSettings').then(m => ({ default: m.AppearanceSettings })));
const ConnectionSettings = lazy(() => import('../screens/ConnectionSettings').then(m => ({ default: m.ConnectionSettings })));
const NotificationSettings = lazy(() => import('../screens/NotificationSettings').then(m => ({ default: m.NotificationSettings })));
const PrivacySettings = lazy(() => import('../screens/PrivacySettings').then(m => ({ default: m.PrivacySettings })));
const SecuritySettings = lazy(() => import('../screens/SecuritySettings').then(m => ({ default: m.SecuritySettings })));
const UpdatesSettings = lazy(() => import('../screens/UpdatesSettings').then(m => ({ default: m.UpdatesSettings })));
const LanguageSettings = lazy(() => import('../screens/LanguageSettings').then(m => ({ default: m.LanguageSettings })));
const AccountAccess = lazy(() => import('../screens/AccountAccess').then((m) => ({ default: m.AccountAccess })));
const ChannelConversation = lazy(() => import('../screens/ChannelConversation').then((m) => ({ default: m.ChannelConversation })));
const DmConversation = lazy(() => import('../screens/DmConversation').then((m) => ({ default: m.DmConversation })));
const PublicDocument = lazy(() => import('../screens/AccountAccess').then((m) => ({ default: m.PublicDocument })));
const Profile = lazy(() => import('../screens/ProfilePages').then((m) => ({ default: m.Profile })));
const ProfileStudioWorkspace = lazy(() => import('../features/profiles/ProfileStudioWorkspace').then(m => ({ default: m.ProfileStudioWorkspace })));
const ProfileSettings = lazy(() => import('../screens/ProfilePages').then((m) => ({ default: m.ProfileSettings })));
const CommunityOverview = lazy(() => import('../screens/CommunityOverview').then((m) => ({ default: m.CommunityOverview })));
const ExtensionsConsole = lazy(() => import('../screens/ExtensionsConsole').then(m => ({ default: m.ExtensionsConsole })));
const EncryptionSettings = lazy(() => import('../screens/EncryptionSettings').then(m => ({ default: m.EncryptionSettings })));
const ThemePackages = lazy(() => import('../screens/ThemePackages').then(m => ({ default: m.ThemePackages })));
const CommunityBlockedTerms = lazy(() => import('../screens/CommunityBlockedTerms').then(m => ({ default: m.CommunityBlockedTerms })));
const CommunityOnboarding = lazy(() => import('../screens/CommunityOnboarding').then(m => ({ default: m.CommunityOnboarding })));
const CommunityMemory = lazy(() => import('../screens/CommunityMemory').then(m => ({ default: m.CommunityMemory })));
const CommunityMedia = lazy(() => import('../screens/CommunityMedia').then(m => ({ default: m.CommunityMedia })));
const CommunityChannels = lazy(() => import('../screens/ChannelPages').then((m) => ({ default: m.CommunityChannels })));
const PinnedMessages = lazy(() => import('../screens/ChannelPages').then((m) => ({ default: m.PinnedMessages })));
const CommunityInvites = lazy(() => import('../screens/CommunityPages').then((m) => ({ default: m.CommunityInvites })));
const CommunityMembers = lazy(() => import('../screens/CommunityPages').then((m) => ({ default: m.CommunityMembers })));
const CommunitySettingsLayout = lazy(() => import('../features/community/CommunitySettingsLayout').then((m) => ({ default: m.CommunitySettingsLayout })));
const CommunitySettings = lazy(() => import('../screens/CommunityPages').then((m) => ({ default: m.CommunitySettings })));
const CommunityStructure = lazy(() => import('../screens/CommunityPages').then((m) => ({ default: m.CommunityStructure })));
const JoinInvite = lazy(() => import('../screens/CommunityPages').then((m) => ({ default: m.JoinInvite })));
const NewCommunity = lazy(() => import('../screens/CommunityPages').then((m) => ({ default: m.NewCommunity })));
const Collections = lazy(() => import('../features/account-surfaces/Collections').then((m) => ({ default: m.Collections })));
const PlatformAdmin = lazy(() => import('../screens/PlatformAdmin').then(m => ({ default: m.PlatformAdmin })));
const DeveloperConsole = lazy(() => import('../screens/DeveloperConsole').then(m => ({ default: m.DeveloperConsole })));
const FederatedWorkspace = lazy(() => import('../screens/FederatedWorkspace').then(m => ({ default: m.FederatedWorkspace })));
const ContinuumDirectory = lazy(() => import('../screens/ContinuumDirectory').then(m => ({ default: m.ContinuumDirectory })));
const WorkspacePage = lazy(() => import('../screens/WorkspacePages').then((m) => ({ default: m.WorkspacePage })));

let bootPromise: Promise<void> | null = null;

function boot(): Promise<void> {
  if (!bootPromise) {
    bootPromise = (async () => {
      await loadStaticConfig();
      await chooseHealthyBackend();
      setSharedBackend(backendUrl());
      startBackendAvailability(recoverBootSession);
      realtime.on('connection-lost', () => signalBackendFailure(backendUrl()));
      await bootSession();
    })();
  }
  return bootPromise;
}

const ROUTES = [TWO_STEP_ENTRY, '/login', '/register', '/forgot', '/reset-password/:token', '/verify-email/:token', '/reset-password', '/verify-email',
  ...WORKSPACE_ROUTES,
  ...FEDERATED_ROUTES,
  ...ADMIN_COMPAT_ROUTES,
  '/discover/templates', '/discover', '/status', '/support', '/support/tickets', '/legal/:doc', '/terms', '/privacy',
  '/extensions', '/settings/extensions', '/developer', '/developer/:section', '/portal', '/portal/:section', '/federation', '/instances',
  '/search', '/notifications', '/collections/:collectionId', '/collections', '/admin/announcements', '/admin', '/admin/:section', '/admin/:section/:id', '/communities', '/menu', '/you', '/users/:id', '/invite/:code', '/bot-install/:code', '/servers/new',
  '/server/:id/members', '/server/:id/memory', '/server/:id/emojis', '/server/:id/onboarding', '/server/:id/roles', '/server/:id/categories', '/server/:id/invites', '/server/:id/settings',
  '/home/activities', '/home/relay', '/home/relay/missions', '/home/bridge', '/home/bridge/crew/:session', '/server/:id/channel/:channel/bridge', '/home/andromeda', '/home/containment', '/home/velocity', velocityWorkshopPath, scraplinePath, '/home/sovereign', '/home/blackout', '/server/:id/channel/:channel/relay/:mode', '/server/:id/channels', '/server/:id/settings/:section', '/server/:id/channel/:channel/pins',
  '/c/:slug', '/settings/profile', '/settings/profile/studio', '/', '/home', '/dms', '/dms/:id', '/friends', '/server/:id', '/server/:id/channel/:channel', '/settings', '/settings/privacy', '/settings/notifications', '/settings/appearance',
  '/settings/encryption', '/settings/themes', '/settings/language', '/settings/backend', '/settings/updates', '/settings/security'] as const;

function TwoStepSetupEntry() {
  useEffect(() => { navigate(TWO_STEP_SETTINGS, { replace: true }); }, []);
  return <RouteLoading pathname={TWO_STEP_SETTINGS} view="settings" frame />;
}

function NotPorted() {
  return <Page group="Workspace" title="Page not available" summary="That page may have moved. Go back home or search Trycord for what you need.">
    <div className="tp-actions"><PageLink to="/">Back home</PageLink><PageLink to="/search">Search Trycord</PageLink></div>
  </Page>;
}

// A channel page owns the inspector's open state: the header's control and
// the panel beside it are the same decision.
function ChannelRoute({ serverId, channelId }: { serverId: string; channelId: string }) {
  const [membersOpen, setMembersOpen] = useState(true);
  const [voice, setVoice] = useState(false);
  const [narrowOpen, setNarrowOpen] = useState(false);
  const [narrow, setNarrow] = useState(() => globalThis.matchMedia?.('(max-width: 1150px)').matches ?? false);
  useEffect(() => {
    const media = globalThis.matchMedia?.('(max-width: 1150px)');
    if (!media) return;
    const change = () => { setNarrow(media.matches); setNarrowOpen(false); };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  const inspector = useMemo(() => <Suspense fallback={<p role="status">Loading channel details…</p>}>
    <MemberSidebar serverId={serverId} channelId={channelId} />
  </Suspense>, [serverId, channelId]);
  const floating = narrow || voice;
  useWorkspaceRegions({ voice, inspector: !floating && membersOpen ? inspector : undefined });
  return (
    <>
      <Suspense fallback={<RouteLoading pathname="/channel" view="chat" />}>
        <CommunityEmojiProvider key={serverId} serverId={serverId}>
          <ChannelConversation
            key={serverId + '/' + channelId}
            serverId={serverId}
            channelId={channelId}
            membersOpen={floating ? narrowOpen : membersOpen}
            onVoiceLayout={setVoice}
            onToggleMembers={() => floating ? setNarrowOpen((open) => !open) : setMembersOpen((open) => !open)}
          />
        </CommunityEmojiProvider>
      </Suspense>
      {floating && narrowOpen ? <Dialog open mobileProfile title="Channel details" onClose={() => setNarrowOpen(false)}>{inspector}</Dialog> : null}
    </>
  );
}

export function App() {
  const pathname = usePathname();
  const state = useStore(session);

  useEffect(() => { void boot(); }, []);

  const canonical = pathname === '/account' || pathname.startsWith('/account/')
    ? '/settings' + pathname.slice('/account'.length) : pathname;
  const candidate = matchRoute(ROUTES, canonical);
  const match = candidate?.rest.length === 0 ? candidate : null;
  const path = match?.pattern;
  const signedIn = state.status === 'signed-in';

  if (state.status === 'loading') {
    return <RouteLoading pathname={canonical} frame />;
  }
  if (state.status === 'two-step-required') return <main><SettingsSurface>
    <Suspense fallback={<RouteLoading pathname={TWO_STEP_SETTINGS} view="settings" />}>
      <RequiredTwoStepSettings />
    </Suspense>
  </SettingsSurface></main>;
  const inside = (screen: ReactNode, view?: LoadingView) => {
    const content = <Suspense fallback={<RouteLoading pathname={canonical} view={view} />}>{screen}</Suspense>;
    return signedIn ? content : <main className="tp-public-page">{content}</main>;
  };
  const activityViewport=(title:string, game:ReactNode)=>{
    const platform = path ? directActivityPlatform(path) : undefined;
    const viewport = <ActivityViewport title={title}>
      <Suspense fallback={<AetherGameBoot title={title} />}>{game}</Suspense>
    </ActivityViewport>;
    return platform === 'desktop-only'
      ? <ActivityPlatformGate key={canonical} title={title} platform={platform}>{viewport}</ActivityPlatformGate>
      : viewport;
  };
  const render = () => {
  if (path === '/discover' || path === '/discover/templates') {
    return inside(<Discover key={path} signedIn={signedIn} section={path !== '/discover' ? 'templates' : 'communities'} />);
  }
  if (path === '/status') return inside(<ServiceStatus />);
  if (path === '/support' || path === '/support/tickets') return inside(<SupportDesk />);
  if (path === '/terms' || path === '/privacy' || path === '/legal/:doc') {
    return inside(<PublicDocument name={path === '/legal/:doc' ? match?.params.doc || '' : path.slice(1)} />);
  }
  if (path === '/register' || path === '/forgot' || path === '/reset-password/:token' || path === '/verify-email/:token' || path === '/reset-password' || path === '/verify-email') {
    const mode = path === '/register' ? 'register' : path === '/forgot' ? 'forgot' : path?.startsWith('/reset-password') ? 'reset' : 'verify';
    const token = match?.params.token;
    return <Suspense fallback={<RouteLoading pathname={canonical} view="auth" frame />}>
      <AccountAccess key={mode + ':' + (token || '')} mode={mode} token={token} />
    </Suspense>;
  }
  if (path === '/developer' || path === '/developer/:section' || path === '/portal') {
    const section = match?.params.section;
    return <OpenDeveloperPortal section={section === 'keys' || section === 'webhooks' ? section : 'applications'} />;
  }
  if (path === '/portal/:section' && signedIn) {
    const section = match?.params.section;
    if (section === 'keys' || section === 'applications' || section === 'webhooks') {
      return <Suspense fallback={<RouteLoading pathname={canonical} frame />}>
        <DeveloperConsole key={section} section={section} />
      </Suspense>;
    }
  }
  if(signedIn && match && (path==='/home/relay' || path==='/home/relay/missions' || path==='/server/:id/channel/:channel/relay/:mode')) {
    const popout=new URLSearchParams(location.search).get('popout')==='1';
    const game=<RelayWindow key={canonical} mode={path==='/home/relay'?'quick':path==='/home/relay/missions'?'signal-recovery':match.params.mode}
      server={match.params.id} channel={match.params.channel} popout={popout}
      onClose={(path === '/home/relay' || path === '/home/relay/missions') && !popout ? () => navigate('/home/activities') : undefined}/>;
    const viewport=activityViewport('Relay',game);
    return popout ? viewport : inside(viewport);
  }
  if (signedIn && match && (path === '/server/:id/channel/:channel/bridge' || path === '/home/bridge/crew/:session'))
    return inside(activityViewport('Bridge',<BridgeCrew key={canonical} channelId={match.params.channel} sessionId={match.params.session}
      onClose={() => navigate(match.params.channel ? '/server/'+match.params.id+'/channel/'+match.params.channel : '/home/activities')} />));
  if (signedIn && path === '/home/blackout') return inside(activityViewport('Blackout',<BlackoutEntry />));
  if (signedIn && path === '/home/sovereign') return inside(activityViewport('Sovereign',<SovereignEntry />));
  if (scraplineAuthRoute(path)) return inside(activityViewport('Scrapline',signedIn
    ? <ScraplineEntry /> : <ScraplineSignInEntry sessionIssue={state.error || undefined} />));
  if (signedIn && path === velocityWorkshopPath && velocityWorkshopPreview) return inside(activityViewport('Velocity Workshop',<VelocityEntry workshop />));
  if (signedIn && path === '/home/velocity') return inside(activityViewport('Velocity',<VelocityEntry />));
  if (signedIn && path === '/home/containment') return inside(activityViewport('Containment',<ContainmentEntry />));
  if (signedIn && path === '/home/andromeda') return inside(activityViewport('Andromeda',<AndromedaEntry />));
  if (signedIn && path === '/home/bridge') return inside(activityViewport('Bridge',<BridgeEntry />));
  if (signedIn && path === '/home/activities') return inside(<ActivitiesDirectory />);
  if (!signedIn) return <SignIn sessionIssue={state.error || undefined} />;
  if (path === TWO_STEP_ENTRY) return <TwoStepSetupEntry />;
  if (path === '/login') {
    const gameReturn=scraplineSignInReturn(location.search);
    if(gameReturn)return <ReturnToGameSignIn path={gameReturn} />;
    return inside(<Home user={state.user} />, 'home');
  }
  const settingsScreen = (screen: ReactNode, settingsPath = path || canonical) => (
    <SettingsSurface path={settingsPath}>
      <Suspense fallback={<RouteLoading pathname={settingsPath} view="settings" />}>{screen}</Suspense>
    </SettingsSurface>
  );
  if (path === '/extensions' || path === '/settings/extensions') return settingsScreen(<ExtensionsConsole />, '/settings/extensions');
  if (path === '/search') return inside(<Search />);
  if (match && (path === FEDERATED_ROUTES[0] || path === FEDERATED_ROUTES[1])) {
    return inside(<FederatedWorkspace instance={match.params.instance || ''} community={match.params.community || ''} channel={match.params.channel} />);
  }
  if ((path === '/federation' || path === '/instances') && !match?.rest.length) return inside(<ContinuumDirectory />);
  if (path === '/notifications') return inside(<Inbox />);
  if (match && path && WORKSPACE_ROUTES.includes(path as WorkspacePattern)) {
    return inside(<WorkspacePage key={pathname} pattern={path as WorkspacePattern}
      server={match.params.id || ''} item={match.params.item} card={match.params.card} viewerId={state.user?.id || ''} />);
  }
  if (match && (path === '/admin' || path === '/admin/announcements' || path === '/admin/:section' || path === '/admin/:section/:id'
      || ADMIN_COMPAT_ROUTES.some(route => route === path))) {
    const section = resolveAdminSection(match);
    return <Suspense fallback={<RouteLoading pathname={canonical} view="admin" frame />}>
      <PlatformAdmin section={section} item={match?.params.id} />
    </Suspense>;
  }
  if (path === '/collections' || path === '/collections/:collectionId') {
    const id = match?.params.collectionId || new URLSearchParams(location.search).get('id') || undefined;
    return inside(<Collections key={id || 'directory'} collectionId={id} userId={state.user?.id || ''} />);
  }
  if (path === '/communities' || path === '/menu') return inside(<PlacesDirectory />);
  if (path === '/you') return inside(<You userId={state.user?.id || ''} />);
  if (path === '/users/:id') return inside(<Profile key={match?.params.id} userId={match?.params.id || ''} viewerId={state.user?.id || ''} />);
  if (path === '/bot-install/:code') return inside(<BotInstallConsent key={JSON.stringify([state.user?.id, match?.params.code])}
    code={match?.params.code || ''} />);
  if (path === '/invite/:code') return inside(<JoinInvite key={match?.params.code} code={match?.params.code || ''} />);
  if (path === '/servers/new') return inside(<NewCommunity />);
  if (path === '/settings/profile/studio') return inside(<ProfileStudioWorkspace />, 'settings');
  if (path === '/settings/profile') return settingsScreen(<ProfileSettings />);
  if (path === '/c/:slug') return inside(<CommunityOverview key={match?.params.slug} serverId={match?.params.slug || ''} canonicalize />);
  if (path === '/server/:id/channel/:channel/pins') {
    return inside(<PinnedMessages serverId={match?.params.id || ''} channelId={match?.params.channel || ''} />);
  }
  if (path === '/server/:id/channels') return inside(<CommunityChannels key={match?.params.id} serverId={match?.params.id || ''} />);
  if (path === '/server/:id/onboarding') return inside(<CommunityOnboarding key={pathname} serverId={match?.params.id || ''} manage={false} />);
  if (path === '/server/:id/memory') return inside(<CommunityMemory key={pathname} serverId={match?.params.id || ''} />);
  if (path === '/server/:id/emojis') return inside(<CommunityMedia key={match?.params.id} serverId={match?.params.id || ''} kind="emojis" />);
  if (path === '/server/:id/settings' || path === '/server/:id/settings/:section') {
    const id = match?.params.id || '';
    const section = match?.params.section || 'overview';
    let screen: ReactNode;
    if (section === 'memory') screen = <CommunityMemory key={pathname} serverId={id} />;
    if (section === 'blocked-terms') screen = <CommunityBlockedTerms key={pathname} serverId={id} />;
    if (section === 'onboarding') screen = <CommunityOnboarding key={pathname} serverId={id} manage />;
    if (section === 'emojis' || section === 'branding') screen = <CommunityMedia key={pathname} serverId={id} kind={section} />;
    if (section === 'overview') screen = <CommunitySettings key={id} serverId={id} />;
    if (section === 'channels') screen = <CommunityChannels key={id} serverId={id} />;
    if (section === 'members') screen = <CommunityMembers key={id} serverId={id} />;
    if (section === 'invites') screen = <CommunityInvites key={id} serverId={id} />;
    if (section === 'roles' || section === 'categories') screen = <CommunityStructure key={pathname} serverId={id} selected={section} />;
    if (screen) return <Suspense fallback={<RouteLoading pathname={canonical} view="settings" frame />}>
      <CommunitySettingsLayout key={id} serverId={id} selected={section}>{screen}</CommunitySettingsLayout>
    </Suspense>;
  }
  if (path === '/server/:id/members') return inside(<CommunityMembers key={match?.params.id} serverId={match?.params.id || ''} />);
  if (path === '/server/:id/invites') return inside(<CommunityInvites key={match?.params.id} serverId={match?.params.id || ''} />);
  if (path === '/server/:id/roles' || path === '/server/:id/categories') {
    return inside(<CommunityStructure key={pathname} serverId={match?.params.id || ''} selected={path.endsWith('/roles') ? 'roles' : 'categories'} />);
  }
  if (match?.pattern === '/dms/:id') {
    return inside(<DmConversation key={match.params.id} conversationId={match.params.id || ''} />);
  }
  if (match?.pattern === '/dms') {
    return inside(<DirectMessages />, 'inbox');
  }
  if (match?.pattern === '/friends') {
    return inside(<Friends />, 'directory');
  }
  if (match?.pattern === '/server/:id/channel/:channel') {
    return <ChannelRoute key={canonical} serverId={match.params.id || ''} channelId={match.params.channel || ''} />;
  }
  if (match?.pattern === '/server/:id') {
    return inside(<CommunityOverview key={match.params.id} serverId={match.params.id || ''} />);
  }
  if (path === '/settings') return settingsScreen(<SettingsIndex />);
  if (path === '/settings/privacy') return settingsScreen(<PrivacySettings />);
  if (path === '/settings/notifications') return settingsScreen(<NotificationSettings />);
  if (path === '/settings/appearance') return settingsScreen(<AppearanceSettings />);
  if (path === '/settings/security') return settingsScreen(<SecuritySettings />);
  if (path === '/settings/encryption') return settingsScreen(<EncryptionSettings />);
  if (path === '/settings/themes') return settingsScreen(<ThemePackages />);
  if (path === '/settings/language') return settingsScreen(<LanguageSettings />);
  if (path === '/settings/backend') return settingsScreen(<ConnectionSettings />);
  if (path === '/settings/updates') return settingsScreen(<UpdatesSettings />);
  if (match?.pattern === '/' || match?.pattern === '/home') {
    return inside(<Home user={state.user} />, 'home');
  }
  return <NotPorted />;
  };
  const screen = <WorkspaceError path={canonical}>{render()}</WorkspaceError>;
  return signedIn ? <Shell pathname={canonical}>{screen}</Shell> : screen;
}


function OpenDeveloperPortal({ section }: { section: 'keys' | 'applications' | 'webhooks' }) {
  const to = '/portal/' + section;
  useEffect(() => { navigate(to, { replace: true }); }, [to]);
  return <RouteLoading pathname={to} frame />;
}

function ReturnToGameSignIn({path}:{path:string}){
  useEffect(()=>{navigate(path,{replace:true});},[path]);
  return <RouteLoading pathname={path} frame />;
}
