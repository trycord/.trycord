import { useState } from 'react';
import { hasGrant } from '../features/community/RoleEditor';
import { request } from '../platform/api';
import { PagesApi } from '../platform/pagesApi';
import { Dialog } from '../ui/overlays';
import { Card, Notice } from '../ui/primitives';
import { CommunityLinks } from './CommunityPages';
import { DateLabel, LoadState, Page, useRead } from './PageDirectory';
import './community-memory.css';

type Entry = { id: string; title: string; body: string; authorName?: string; updatedAt?: string };

export function CommunityMemory({ serverId }: { serverId: string }) {
  const endpoint = '/api/servers/' + encodeURIComponent(serverId) + '/communityMemory';
  const info = useRead(signal => PagesApi.community(serverId, signal), [serverId]);
  const list = useRead(signal => request<Entry[]>('GET', endpoint, { signal }), [endpoint]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Entry | null>(null);
  const filter = query.trim().toLocaleLowerCase();
  const matches = list.data?.filter(entry => !filter || (entry.title + '\n' + entry.body).toLocaleLowerCase().includes(filter));

  return <Page group={info.data?.name || 'Community'} title="Community Memory"
    summary="Read decisions and guides the community has kept outside chat.">
    <CommunityLinks serverId={serverId} selected="/memory" showManage={hasGrant(info.data, 'MANAGE_SERVER')} />
    {list.data && hasGrant(info.data, 'MEMORIZE')
      ? <Notice>This view is read-only. Creating, editing and deleting notes are not available here yet.</Notice> : null}
    <Card title="Shared notes">
      <LoadState {...list} empty={list.data?.length === 0 ? 'No memories yet.' : undefined} />
      {list.data?.length ? <>
        <label className="ui-field">Search community memory<input className="ui-input" type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        {matches?.length ? <ul className="tb-list tb-memory-list">
          {matches.map(entry => <li key={entry.id}>
            <button type="button" className="tb-setting-tile" onClick={() => setSelected(entry)}>
              <span className="tb-setting-tile-copy">
                <strong>{entry.title}</strong>
                <span className="tb-setting-tile-description">{entry.authorName || 'Community member'}{entry.updatedAt ? <> · <DateLabel value={entry.updatedAt} /></> : null}</span>
              </span>
            </button>
          </li>)}
        </ul> : <p className="tb-muted">No memories match your search.</p>}
      </> : null}
    </Card>
    {selected ? <Dialog open wide title={selected.title} onClose={() => setSelected(null)}>
      <p className="tb-memory-body">{selected.body}</p>
    </Dialog> : null}
  </Page>;
}
