import { useState } from 'react';
import { Icon } from '../../ui/Icon';
import { Button } from '../../ui/primitives';
import { DeveloperApi as Dev, type Bot } from '../../platform/developerApi';
import type { ServerSummary } from '../../platform/api';

export type PortalCommunity = { id: string; name: string };
export type PortalApplication = { bot: Bot; community: PortalCommunity };
export type PortalCatalog = { rows: PortalApplication[]; failed: number; ready: Set<string> };

export function portalCommunities(servers: ServerSummary[]): PortalCommunity[] {
  return servers.filter(row => row.is_owner || row.permissions?.some(p => p === '*' || p === 'MANAGE_SERVER'))
    .map(({id, name}) => ({id, name}));
}

export async function readPortalCatalog(communities: PortalCommunity[], signal: AbortSignal): Promise<PortalCatalog> {
  const sources: PortalCatalog = { rows: [], failed: 0, ready: new Set() };
  let index = 0;
  // Iterate independently and bound the read fan-out on larger installations.
  await Promise.all(Array.from({ length: Math.min(4, communities.length) }, async () => {
    while (!signal.aborted && index < communities.length) {
      const community = communities[index++]!;
      try {
        const { applications } = await Dev.apps(community.id, signal);
        sources.ready.add(community.id);
        for (const bot of applications) if (!bot.installationId) sources.rows.push({ bot, community });
      } catch {
        if (!signal.aborted) sources.failed++;
      }
    }
  }));
  sources.rows.sort((a, b) => a.bot.name.localeCompare(b.bot.name) || a.bot.id.localeCompare(b.bot.id));
  return sources;
}

export function PortalAppMark({ name }: { name: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0] || '').join('').toLocaleUpperCase();
  return <span className="td-portal-app-mark" aria-hidden="true">{initials || '◇'}</span>;
}
export function PortalAppStatus({status}: {status: string}) {
  return <span className="td-portal-app-status" data-status={status === 'active' ? 'active' : 'inactive'}>
    <i aria-hidden="true"/>{status}
  </span>;
}

export function PortalApplicationDirectory({rows, open}: {
  rows: PortalApplication[];
  open: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase();
  const shown = rows.filter(({ bot, community }) =>
    !needle || [bot.name, bot.description || '', community.name].some(value => value.toLocaleLowerCase().includes(needle)));
  return <>
    <div className="td-portfolio-tools">
      <label className="td-portal-search"><Icon name="search" size={18}/><span className="td-portal-sr">Search applications</span>
        <input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} placeholder="Search applications" maxLength={100}/></label>
      <span className="td-portal-count" role="status">{shown.length} {shown.length === 1 ? 'application' : 'applications'} shown</span>
    </div>
    {!shown.length ? <div className="td-portal-empty"><strong>No matching applications</strong>
      <p>Try a different name, description or source community.</p>
      <Button tone="quiet" onClick={() => setQuery('')}>Clear search</Button>
    </div> : <ul className="td-portfolio-list" aria-label="Applications">
      {shown.map(({bot, community}) => <li key={bot.id}>
        <button type="button" className="td-portfolio-card" aria-label={'Manage ' + bot.name} onClick={() => open(bot.id)}>
          <span className="td-portfolio-card-top"><PortalAppMark name={bot.name}/><PortalAppStatus status={bot.status}/></span>
          <strong>{bot.name}</strong>
          <span className="td-portfolio-description">{bot.description || 'No description'}</span>
          <span className="td-portfolio-source"><span>{community.name}</span><Icon name="chevron-right" size={17}/></span>
        </button>
      </li>)}
    </ul>}
  </>;
}

export function portalApplicationId() {
  const value = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('app');
  return value && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : '';
}
