import { useState, type MouseEvent } from 'react';
import { ApiError, request, type ChannelTree } from '../platform/api';
import { communityRoute } from '../platform/pagesApi';
import { loadPlaces, places } from '../platform/places';
import { useStore } from '../platform/useStore';
import { backendUrl } from '../platform/config';
import { session } from '../platform/session';
import { Link } from '../ui/Link';
import { Icon } from '../ui/Icon';
import './activities-directory.css';
import { LoadState, PageLink, useRead } from './PageDirectory';

type Flags = { relayDefense?:boolean;relayMissions?:boolean; blackoutSolo?:boolean; sovereignSolo?:boolean; velocitySolo?:boolean; containmentSolo?:boolean; bridgeMultiplayer?: boolean; andromedaSolo?: boolean; bridgeSolo?: boolean; sketch?: boolean; relayPractice?: boolean; relayVersus?: boolean; relayQuickPlay?: boolean };
const launchers = [
  { key: 'relayPractice', mode: 'practice' },
  { key: 'relayVersus', mode: 'versus' },
] as const;

const catalog = [
  { id: 'relayQuickPlay', title: 'Relay Quick Play', category: 'Multiplayer', genre: 'Team Tag', art: 'relay', url: '/home/relay', description: 'Anonymous one-on-one Team Tag. No voice call or shared chat.' },
  { id: 'andromedaSolo', title: 'Andromeda', category: 'Solo', genre: 'Space strategy', art: 'andromeda', url: '/home/andromeda', description: 'Survey and colonize a seeded galaxy in the early solo campaign.' },
  { id: 'velocitySolo', title: 'Velocity', category: 'Solo', genre: 'Racing', art: 'velocity', url: '/home/velocity', description: 'Race Meridian Loop solo or with AI rivals.' },
  { id: 'bridgeSolo', title: 'Bridge', category: 'Solo', genre: 'Starship simulator', art: 'bridge', url: '/home/bridge', description: 'Pilot a rescue ship or take over engineering in a solo mission.' },
  { id: 'blackoutSolo', title: 'Blackout', category: 'Solo', genre: 'Survival', art: 'blackout', url: '/home/blackout', description: 'Explore the Nightglass Observatory and get back to the dock with its lens.' },
  { id: 'sovereignSolo', title: 'Sovereign', category: 'Solo', genre: 'Strategy', art: 'sovereign', url: '/home/sovereign', description: 'Build infrastructure, provision Ivesh and negotiate accords in Common Ground.' },
  { id: 'containmentSolo', title: 'Containment', category: 'Solo', genre: 'Facility simulation', art: 'containment', url: '/home/containment', description: 'Run Prism and Echo to stabilize the Shattered Refrain signal.' },
  { id: 'relayMissions', title: 'Relay Missions', category: 'Solo', genre: 'Signal Recovery', art: 'relay', url: '/home/relay/missions', description: 'Complete a solo Signal Recovery operation.' },
] as const;
type Game = typeof catalog[number];
type Filter = 'All' | Game['category'];

// These are promotional illustrations, not screenshots of the games.
const covers = import.meta.glob<string>('../assets/activity-covers/*.webp', {
  eager: true, import: 'default', query: '?url',
});

function GameArtwork({ game, featured = false }: { game: Game; featured?: boolean }) {
  const cover = covers['../assets/activity-covers/' + game.art + '.webp'];
  return <div className="ef-activity-art" data-title={game.art}>
    <img src={cover} alt="" width={624} height={312}
      loading={featured ? 'eager' : 'lazy'} decoding="async" fetchPriority={featured ? 'high' : undefined} />
    {featured ? <span className="ef-activity-art-caption">Illustrated cover</span> : null}
  </div>;
}

function recentGames(key: string) {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) || 'null');
    return Array.isArray(data) ? data.filter(row => catalog.some(game => game.id === row)).slice(0, 3) as Game['id'][] : [];
  } catch { return []; }
}
function rememberGame(event: MouseEvent<HTMLAnchorElement>, key: string, id: Game['id']) {
  if (!key || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
  try { localStorage.setItem(key, JSON.stringify([id, ...recentGames(key).filter(row => row !== id)].slice(0, 3))); } catch { /* Optional local history. */ }
}

export function ActivitiesDirectory() {
  const communities = useStore(places);
  const viewer = useStore(session).user?.id;
  const recentKey = viewer ? 'trycord.activity-library.recent.1:'+encodeURIComponent(backendUrl())+':'+encodeURIComponent(viewer) : '';
  const flags = useRead<Flags>(async signal => {
    try {
      return await request<Flags>('GET', '/api/voice/activities', { signal, cache: 'no-store' });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return {};
      throw error;
    }
  }, []);
  const [server, setServer] = useState('');
  const [channel, setChannel] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const local = communities.servers.find(row => row.id === server);
  const data = flags.data;
  const roomActivities = !!(data?.sketch || data?.relayDefense || data?.relayPractice || data?.relayVersus || data?.bridgeMultiplayer);
  const games = catalog.filter(game => data?.[game.id] === true);
  const featured = games[0];
  const visible = filter === 'All' ? games : games.filter(game => game.category === filter);
  const recent = recentKey ? recentGames(recentKey).flatMap(id => games.filter(game => game.id === id)) : [];
  const play = (game: Game, context: 'featured' | 'recent' | 'library' = 'library') => <Link
    className={'ui-button ui-button--' + (context === 'featured' ? 'primary' : 'quiet')} to={game.url}
    onClick={event => rememberGame(event,recentKey,game.id)}>
    {context === 'featured' ? 'Play ' + game.title : context === 'recent' ? 'Reopen ' + game.title
      : 'Open ' + (game.id === 'relayQuickPlay' ? 'Quick Play' : game.title)}
    </Link>;
  return <section className="ef-activity-library" aria-labelledby="ef-activity-title">
    <header className="ef-activity-head">
      <div><p className="tb-kicker">Trycord library</p><h1 className="tb-title" id="ef-activity-title">Activities</h1>
        <p className="tb-lede">Find a game to play solo or with others.</p></div>
      {roomActivities ? <a href="#ef-room-activities" className="ui-button ui-button--quiet"><Icon name="headphones" /> Play in a voice channel</a> : null}
    </header>
    <LoadState waiting={flags.waiting && 'Checking available activities…'} error={flags.error} retry={flags.retry}
      empty={data && !games.length && !roomActivities ? 'No activities are enabled on this instance.' : undefined} />
    {featured ? <section className="ef-activity-feature" aria-labelledby="ef-featured-title">
      <div className="ef-activity-feature-copy"><p className="tb-kicker">Featured · {featured.genre}</p>
        <h2 id="ef-featured-title">{featured.title}</h2><p>{featured.description}</p>{play(featured, 'featured')}</div>
      <GameArtwork game={featured} featured />
    </section> : null}
    {recent.length ? <section className="ef-activity-recent" aria-labelledby="ef-recent-title"><h2 id="ef-recent-title">Recently opened</h2>
      <ul>{recent.map(game => <li key={game.id}>{play(game, 'recent')}</li>)}</ul>
    </section> : null}
    {games.length ? <section className="ef-activity-list" aria-labelledby="ef-library-title">
      <div className="ef-activity-list-head"><h2 id="ef-library-title">Game library</h2>
        <div className="ef-activity-filters" role="group" aria-label="Filter by play mode">
          {(['All','Solo','Multiplayer'] as const).map(item => <button key={item} type="button" className="ui-button ui-button--quiet"
            aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}
        </div>
      </div>
      {visible.length ? <ul className="ef-activity-grid">{visible.map(game => <li key={game.id} className="ef-activity-card">
        <GameArtwork game={game} /><div className="ef-activity-card-copy"><p className="tb-kicker">{game.category} · {game.genre}</p>
          <h3>{game.title}</h3><p>{game.description}</p>{play(game)}</div>
      </li>)}</ul> : <p className="tb-muted" role="status">No {filter.toLowerCase()} titles are enabled for direct launch.{filter === 'Multiplayer' && roomActivities ? ' You can check voice channel activities below.' : ''}</p>}
    </section> : null}
    {roomActivities && data ? <section id="ef-room-activities" className="ef-activity-room" data-eg-material="solid" aria-labelledby="ef-room-title">
      <h2 id="ef-room-title">Play in a voice channel</h2>
      <p className="tp-description">Choose a community and voice channel you can access.</p>
      <LoadState waiting={communities.status === 'loading' && 'Reading your communities…'} error={communities.error}
        retry={() => void loadPlaces(true)}
        empty={communities.status === 'ready' && !communities.servers.length ? 'Join a community to see its voice channels.' : undefined} />
      {communities.servers.length ? <label className="tp-field">Community
        <select aria-label="Community" className="ui-input" value={local?.id || ''} onChange={event => {
          setServer(event.currentTarget.value); setChannel('');
        }}>
          <option value="">Choose a community</option>
          {communities.servers.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </label> : null}
      {local ? <VoiceChannels key={local.id} server={local.id} channel={channel} setChannel={setChannel} flags={data} /> : null}
    </section> : null}
  </section>;
}

function VoiceChannels({ server, channel, setChannel, flags }: {
  server: string; channel: string; setChannel: (id: string) => void; flags: Flags;
}) {
  const response = useRead(signal => request<ChannelTree>('GET', '/api/servers/' + encodeURIComponent(server) + '/channels', { signal }), [server]);
  const rows = response.data?.channels?.filter(row => row.type === 'voice') || [];
  const selected = rows.find(row => row.id === channel);
  return <div className="tp-stack">
    <LoadState waiting={response.waiting && 'Reading visible voice channels…'} error={response.error} retry={response.retry}
      empty={response.data && !rows.length ? 'No voice channels are visible in this community.' : undefined} />
    {rows.length ? <label className="tp-field">Voice channel
      <select aria-label="Voice channel" className="ui-input" value={selected?.id || ''} onChange={event => setChannel(event.currentTarget.value)}>
        <option value="">Choose a voice channel</option>
        {rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    </label> : null}
    {selected ? <ChannelLaunchers key={selected.id} server={server} channel={selected.id} flags={flags} /> : null}
  </div>;
}

function ChannelLaunchers({ server, channel, flags }: { server: string; channel: string; flags: Flags }) {
  const response = useRead(async signal => {
    async function permitted<T>(path: string, accepts: (value: T) => boolean) {
      try { return accepts(await request<T>('GET', path, { signal, cache: 'no-store' })); }
      catch (error) {
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return false;
        throw error;
      }
    }
    const relay = await Promise.all(launchers.map(mode => flags[mode.key] === true
      && permitted<{ serverId: string }>('/api/voice/channels/' + encodeURIComponent(channel) + '/relay/entry?mode=' + mode.mode,
        value => value.serverId === server)));
    const sketch = flags.sketch === true && await permitted<{ effective: string[] }>(
      '/api/servers/' + encodeURIComponent(server) + '/channels/' + encodeURIComponent(channel) + '/overrides',
      value => value.effective.includes('CONNECT') || value.effective.includes('*'));
    let crew: { id: string; status: string } | undefined;
    const bridge = flags.bridgeMultiplayer === true && await permitted<{
      ok: boolean;
      session?: { id: string; status: string } | null;
    }>('/api/voice/channels/' + encodeURIComponent(channel) + '/bridge', value => {
      if (value.ok && typeof value.session?.id === 'string') crew = value.session;
      return value.ok === true;
    });
    let bridgeResume: string | null = null;
    if (crew && ['lobby','playing'].includes(crew.status)) {
      const sessionId = crew.id;
      const isMember = await permitted<{ok: boolean; session?: {id: string; status: string}}>(
        '/api/voice/bridge/sessions/' + encodeURIComponent(sessionId),
        value => value.ok === true && value.session?.id === sessionId && ['lobby','playing'].includes(value.session.status));
      if (isMember) bridgeResume = sessionId;
    }
    const defense = flags.relayDefense === true && await permitted<{serverId:string}>(
      '/api/voice/channels/' + encodeURIComponent(channel) + '/relay-defense', value => value.serverId === server);
    return { relay, sketch, bridge, bridgeStatus: crew?.status, bridgeResume, defense };
  }, [server, channel, flags]);
  const base = communityRoute(server, channel);
  const result = response.data;
  return <>
    <LoadState waiting={response.waiting && 'Checking access to activities…'} error={response.error} retry={response.retry}
      empty={result && !result.sketch && !result.bridge && !result.defense && !result.relay.some(Boolean) ? 'You don’t have access to activities in this voice channel.' : undefined} />
    {result ? <div className="tp-actions">
      {result.relay.some(Boolean) ? <PageLink to={base + '/relay/main'}>Open Relay</PageLink> : null}
      {result.defense ? <PageLink to={base + '/relay/defense'}>Open Relay Co-op</PageLink> : null}
      {result.bridgeResume ? <PageLink to={'/home/bridge/crew/' + encodeURIComponent(result.bridgeResume)}>Resume Bridge crew</PageLink>
        : result.bridge ? <PageLink to={base + '/bridge'}>{result.bridgeStatus === 'lobby' ? 'Open Bridge crew lobby' : 'Open Bridge crew'}</PageLink> : null}
      {result.sketch ? <PageLink to={base}>Open voice channel for Sketch Together</PageLink> : null}
    </div> : null}
  </>;
}
