import { useState } from 'react';
import { ApiError, request, type ChannelTree } from '../platform/api';
import { communityRoute } from '../platform/pagesApi';
import { loadPlaces, places } from '../platform/places';
import { useStore } from '../platform/useStore';
import { Card } from '../ui/primitives';
import { LoadState, Page, PageLink, useRead } from './PageDirectory';

type Flags = { relayDefense?:boolean;relayMissions?:boolean; blackoutSolo?:boolean; sovereignSolo?:boolean; velocitySolo?:boolean; containmentSolo?:boolean; bridgeMultiplayer?: boolean; andromedaSolo?: boolean; bridgeSolo?: boolean; sketch?: boolean; relayPractice?: boolean; relayVersus?: boolean; relayQuickPlay?: boolean };
const launchers = [
  { key: 'relayPractice', mode: 'practice' },
  { key: 'relayVersus', mode: 'versus' },
] as const;

export function ActivitiesDirectory() {
  const communities = useStore(places);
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
  const local = communities.servers.find(row => row.id === server);
  const data = flags.data;
  const roomActivities = !!(data?.sketch || data?.relayDefense || data?.relayPractice || data?.relayVersus || data?.bridgeMultiplayer);
  return <Page group="Workspace" title="Activities" summary="Find an activity to play solo or with others.">
    <LoadState waiting={flags.waiting && 'Checking available activities…'} error={flags.error} retry={flags.retry}
      empty={data && !data.relayMissions && !data.relayQuickPlay && !data.bridgeSolo && !data.andromedaSolo && !data.containmentSolo && !data.blackoutSolo && !data.sovereignSolo && !data.velocitySolo && !roomActivities ? 'No activities are enabled on this instance.' : undefined} />
    {data?.blackoutSolo ? <Card title="Blackout">
      <p className="tp-description">Explore the Nightglass Observatory and get back to the dock with its lens.</p>
      <PageLink to="/home/blackout">Open Blackout</PageLink>
    </Card> : null}
    {data?.sovereignSolo ? <Card title="Sovereign">
      <p className="tp-description">Build infrastructure, provision Ivesh and negotiate accords in Common Ground.</p>
      <PageLink to="/home/sovereign">Open Sovereign</PageLink>
    </Card> : null}
    {data?.velocitySolo ? <Card title="Velocity">
      <p className="tp-description">Race Meridian Loop solo or with AI rivals.</p>
      <PageLink to="/home/velocity">Open Velocity</PageLink>
    </Card> : null}
    {data?.containmentSolo ? <Card title="Containment">
      <p className="tp-description">Run Prism and Echo to stabilize the Shattered Refrain signal.</p>
      <PageLink to="/home/containment">Open Containment</PageLink>
    </Card> : null}
    {data?.andromedaSolo ? <Card title="Andromeda">
      <p className="tp-description">Survey and colonize a seeded galaxy in the early solo campaign.</p>
      <PageLink to="/home/andromeda">Open Andromeda</PageLink>
    </Card> : null}
    {data?.bridgeSolo ? <Card title="Bridge">
      <p className="tp-description">Pilot a rescue ship or take over engineering in a solo mission.</p>
      <PageLink to="/home/bridge">Open Bridge</PageLink>
    </Card> : null}
    {data?.relayMissions ? <Card title="Relay Missions">
      <p className="tp-description">Complete a solo Signal Recovery operation.</p>
      <PageLink to="/home/relay/missions">Open Relay Missions</PageLink>
    </Card> : null}
    {data?.relayQuickPlay ? <Card title="Relay Quick Play">
      <p className="tp-description">Anonymous one-on-one Team Tag. No voice call or shared chat.</p>
      <PageLink to="/home/relay">Open Quick Play</PageLink>
    </Card> : null}
    {roomActivities && data ? <Card title="Play in a voice channel">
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
    </Card> : null}
  </Page>;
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
    const bridge = flags.bridgeMultiplayer === true && await permitted<{ok: boolean}>(
      '/api/voice/channels/' + encodeURIComponent(channel) + '/bridge', value => value.ok === true);
    const defense = flags.relayDefense === true && await permitted<{serverId:string}>(
      '/api/voice/channels/' + encodeURIComponent(channel) + '/relay-defense', value => value.serverId === server);
    return { relay, sketch, bridge, defense };
  }, [server, channel, flags]);
  const base = communityRoute(server, channel);
  const result = response.data;
  return <>
    <LoadState waiting={response.waiting && 'Checking access to activities…'} error={response.error} retry={response.retry}
      empty={result && !result.sketch && !result.bridge && !result.defense && !result.relay.some(Boolean) ? 'You don’t have access to activities in this voice channel.' : undefined} />
    {result ? <div className="tp-actions">
      {result.relay.some(Boolean) ? <PageLink to={base + '/relay/main'}>Open Relay</PageLink> : null}
      {result.defense ? <PageLink to={base + '/relay/defense'}>Open Relay Co-op</PageLink> : null}
      {result.bridge ? <PageLink to={base + '/bridge'}>Open Bridge crew</PageLink> : null}
      {result.sketch ? <PageLink to={base}>Open voice channel for Sketch Together</PageLink> : null}
    </div> : null}
  </>;
}
