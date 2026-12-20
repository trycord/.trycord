// One community, as the rail opens it: who it is, and the channels that
// belong to it (drawn by the column). GET /api/servers/:token is the same
// authoritative read the product uses.

import { useEffect, useState } from 'react';

import { WinterCommunityGlass } from '../features/community/WinterCommunityGlass';
import { CommunityTemplateOwner } from '../features/community/CommunityTemplateMarket';
import { Api, type ServerSummary } from '../platform/api';
import { communityRoute } from '../platform/pagesApi';
import { navigate } from '../platform/router';
import { PageLink } from './PageDirectory';
import { CommunityLinks } from './CommunityPages';

export function CommunityOverview({ serverId, canonicalize = false }: { serverId: string; canonicalize?: boolean }) {
  const [server, setServer] = useState<ServerSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setServer(null);
    setError(null);
    Api.server(serverId)
      .then((value) => {
        if (!live) return;
        if (canonicalize) navigate(communityRoute(value.id), { replace: true });
        else setServer(value);
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : 'This community could not be read.');
      });
    return () => { live = false; };
  }, [serverId, canonicalize]);

  return (
    <main className="tb-page tb-iphone-community-overview">
      <header className="tb-page-head tc-community-winter-header">
        <div>
          <p className="tb-kicker">Community</p>
          <h1 className="tb-title">{server ? server.name : 'A community'}</h1>
          <p className="tb-lede">{server?.description || 'Its channels are listed beside the page.'}</p>
        </div>
        <WinterCommunityGlass enabled={server?.winter_decorations_2026} />
      </header>
      {error ? <p className="ui-notice ui-notice--bad" role="alert">{error}</p> : null}
      {server ? (
        <>
        <CommunityLinks serverId={server.id} />
        {server.is_owner || server.permissions?.some((permission) => permission === 'MANAGE_SERVER' || permission === 'MANAGE_INVITES')
          ? <div className="tp-actions">
            {server.is_owner || server.permissions?.includes('MANAGE_SERVER') ? <PageLink to={communityRoute(server.id) + '/settings'}>Manage community</PageLink> : null}
            {server.is_owner || server.permissions?.includes('MANAGE_INVITES') ? <PageLink to={communityRoute(server.id) + '/invites'}>Manage invites</PageLink> : null}
          </div> : null}
        {server.is_owner ? <CommunityTemplateOwner serverId={server.id} /> : null}
        <ul className="tb-list">
          <li className="tb-list-row">
            <span className="tb-list-main">
              <span className="tb-list-title">{server.member_count ?? 0} members</span>
              <span className="tb-list-sub">{server.slug ? '/' + server.slug : server.id}</span>
            </span>
          </li>
        </ul>
        </>
      ) : null}
    </main>
  );
}
