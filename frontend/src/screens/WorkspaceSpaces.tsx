import { useState } from 'react';
import { Api } from '../platform/api';
import { BoardsApi } from '../platform/boardsApi';
import { PagesApi, communityRoute } from '../platform/pagesApi';
import { navigate } from '../platform/router';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { WorkspaceApi, safeWorkspaceLink, visibleInWorkspace, workspaceRoute, type Space, type SpaceItem, type SpaceItemKind } from '../platform/workspaceApi';
import { Button, Card, Notice } from '../ui/primitives';
import { Link } from '../ui/Link';
import { Dialog } from '../ui/overlays';
import { PageLink, useRead } from './PageDirectory';
import { WorkspaceReadState, WorkspaceLayout, useWorkspaceAccess, useWorkspaceAction } from './WorkspaceLayout';

export function movedReference(items: SpaceItem[], index: number, step: number) {
  const to = index + step;
  if (index < 0 || index >= items.length || to < 0 || to >= items.length || !step) return null;
  const order = items.map(entry => entry.id);
  const [picked] = order.splice(index, 1);
  order.splice(to, 0, picked!);
  return order;
}

function externalReference(raw?: string | null) {
  const safe = safeWorkspaceLink(raw?.trim());
  return safe && /^https?:\/\//i.test(safe) ? safe : null;
}

function SpaceEditor({ server, space, owner, onDone, onClose }: {
  server: string; space: Space | null; owner: boolean; onDone: () => void; onClose: () => void;
}) {
  const user = useStore(session).user;
  const [name, setName] = useState(space?.name || '');
  const [description, setDescription] = useState(space?.description || '');
  const [restricted, setRestricted] = useState(!!space?.isPrivate);
  const [role, setRole] = useState(space?.requiredRoleId || '');
  const [ack, setAck] = useState(false);
  const action = useWorkspaceAction();
  const roles = useRead(async (signal) => {
    if (!restricted) return [];
    const all = await PagesApi.roles(server, signal);
    if (owner || !user) return owner ? all : [];
    const page = await Api.serverMembers(server, { q: user.username, limit: 10 });
    const mine = page.items.find(row => String(row.id) === String(user.id));
    const held = new Set(mine?.roles?.map(entry => String(entry.id)) || []);
    return all.filter(entry => held.has(String(entry.id)));
  }, [restricted, server, user?.id, owner]);
  const changedVisibility = !!space?.isPrivate && (!restricted || role !== space.requiredRoleId);
  const valid = !!name.trim() && (!restricted || !!roles.data?.some(row => row.id === role)) && (!changedVisibility || ack);
  return <Card title={space ? 'Edit space' : 'Create a space'}>
    <form className="tp-stack" onSubmit={event => {
      event.preventDefault();
      if (!valid) return;
      void action.run(async () => {
        await WorkspaceApi.saveSpace(server, space?.id || null, {
          name: name.trim(), description: description.trim(), isPrivate: restricted, requiredRoleId: restricted ? role : null,
        });
        onDone();
      });
    }}>
      <label className="tp-field">Name<input className="ui-input" value={name} onChange={event => setName(event.target.value)} required maxLength={64} /></label>
      <label className="tp-field">Description<textarea className="ui-input" value={description} onChange={event => setDescription(event.target.value)} maxLength={1000} /></label>
      <label><input type="checkbox" role="switch" className="ui-switch-input" checked={restricted} onChange={event => { setRestricted(event.target.checked); setAck(false); }} /> Restrict this space to a role</label>
      {restricted ? <>
        <WorkspaceReadState waiting={roles.waiting} error={roles.error} retry={roles.retry}
          empty={roles.data?.length === 0 ? 'You don’t have a role you can use for this space.' : undefined} />
        {roles.data?.length ? <label className="tp-field">Role that can see the space
          <select className="ui-input" value={role} onChange={event => { setRole(event.target.value); setAck(false); }}>
            <option value="">Choose a role</option>
            {roles.data.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}
          </select>
        </label> : null}
      </> : null}
      {changedVisibility ? <Notice><label>
        <input type="checkbox" checked={ack} onChange={event => setAck(event.target.checked)} /> I understand this can change who sees the space and resources stored in it.
      </label></Notice> : null}
      {action.feedback}
      <div className="tp-actions">
        <Button type="submit" disabled={!valid || action.busy}>{space ? 'Save space' : 'Create space'}</Button>
        <Button tone="quiet" disabled={action.busy} onClick={onClose}>Cancel</Button>
      </div>
    </form>
  </Card>;
}

const kindLabel: Record<SpaceItemKind, string> = { channel: 'Channel', document: 'Document', board: 'Board', resource: 'Link' };
function ReferenceEditor({ server, space, onDone, onClose }: { server: string; space: Space; onDone: () => void; onClose: () => void }) {
  const [kind, setKind] = useState<SpaceItemKind>('resource');
  const [target, setTarget] = useState('');
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const action = useWorkspaceAction();
  const choices = useRead(async (signal): Promise<{ id: string; name: string }[]> => {
    if (kind === 'resource') return [];
    if (kind === 'channel') return (await Api.channels(server)).channels || [];
    const spaces = await WorkspaceApi.spaces(server, signal);
    const rows = kind === 'document'
      ? (await WorkspaceApi.documents(server, search, 0, signal)).map(row => ({ ...row, name: row.title }))
      : await BoardsApi.list(server, signal);
    return rows.filter(row => visibleInWorkspace(row, spaces));
  }, [server, kind, search]);
  const link = externalReference(url);
  const valid = kind === 'resource' ? !!link && !!label.trim() : !!choices.data?.some(row => row.id === target);
  return <Card title="Add a reference">
    <form className="tp-stack" onSubmit={event => {
      event.preventDefault();
      if (!valid) return;
      void action.run(async () => {
        await WorkspaceApi.addSpaceItem(server, space.id, kind === 'resource'
          ? { kind, title: label.trim(), url: link! } : { kind, targetId: target });
        onDone();
      });
    }}>
      <label className="tp-field">Reference type<select className="ui-input" value={kind}
        onChange={event => { setKind(event.target.value as SpaceItemKind); setTarget(''); setSearch(''); setQuery(''); }}>
        {Object.entries(kindLabel).map(([value, name]) => <option value={value} key={value}>{name}</option>)}
      </select></label>
      {kind === 'resource' ? <>
        <label className="tp-field">Link title<input className="ui-input" value={label} onChange={event => setLabel(event.target.value)} maxLength={255} required /></label>
        <label className="tp-field">Link address<input className="ui-input" type="url" value={url} onChange={event => setUrl(event.target.value)} required /></label>
      </> : <>
        {kind === 'document' ? <div className="tp-form-row">
          <label className="tp-field">Find a document<input className="ui-input" value={query} onChange={event => setQuery(event.target.value)} maxLength={200} /></label>
          <Button tone="quiet" type="button" onClick={() => { setTarget(''); setSearch(query.trim()); }}>Search documents</Button>
        </div> : null}
        <WorkspaceReadState waiting={choices.waiting} error={choices.error} retry={choices.retry}
          empty={choices.data?.length === 0 ? 'No visible results.' : undefined} />
        {choices.data?.length ? <label className="tp-field">{kindLabel[kind]}
          <select className="ui-input" aria-label={kindLabel[kind]} value={target} onChange={event => setTarget(event.target.value)}>
            <option value="">Choose one</option>
            {choices.data.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select></label> : null}
      </>}
      {action.feedback}
      <div className="tp-actions">
        <Button type="submit" disabled={!valid || action.busy}>Add reference</Button>
        <Button tone="quiet" disabled={action.busy} onClick={onClose}>Cancel</Button>
      </div>
    </form>
  </Card>;
}

export function WorkspaceSpaces({ server, item }: { server: string; item?: string }) {
  const { can, overview } = useWorkspaceAccess(server);
  const manage = can('MANAGE_CHANNELS');
  const spaces = useRead((signal) => item ? Promise.resolve([]) : WorkspaceApi.spaces(server, signal), [server, item]);
  const detail = useRead((signal) => item ? WorkspaceApi.space(server, item, signal) : Promise.resolve(null), [server, item]);
  const [form, setForm] = useState<'space' | 'reference' | null>(null);
  const [confirm, setConfirm] = useState<SpaceItem | 'space' | null>(null);
  const action = useWorkspaceAction();
  const space = detail.data;
  if (item) return <WorkspaceLayout area="spaces" server={server} title={space?.name || 'Space'}
    summary={space?.description || 'References visible to members of this space.'}
    actions={manage && space && !form ? <>
      <Button tone="quiet" onClick={() => setForm('space')}>Edit space</Button>
      <Button onClick={() => setForm('reference')}>Add a reference</Button>
    </> : null}>
    <WorkspaceReadState waiting={detail.waiting} error={detail.error} retry={detail.retry} />
    {space?.isPrivate ? <p className="tp-meta">Restricted to members with the selected role.</p> : null}
    {space && manage && form === 'space' ? <SpaceEditor server={server} space={space} owner={!!overview.data?.is_owner}
      onClose={() => setForm(null)} onDone={() => { setForm(null); detail.retry(); }} /> : null}
    {space && manage && form === 'reference' ? <ReferenceEditor server={server} space={space}
      onClose={() => setForm(null)} onDone={() => { setForm(null); detail.retry(); }} /> : null}
    {!confirm ? action.feedback : null}
    {space ? <Card title="Space references">
      <WorkspaceReadState empty={space.items.length === 0 ? 'There are no visible references in this space yet.' : undefined} />
      {space.items.length ? <ul className="tp-result-list">
        {space.items.map((row, index) => {
          const label = row.title || kindLabel[row.kind as SpaceItemKind] || row.kind;
          const target = row.targetId && (row.kind === 'channel' ? communityRoute(server, row.targetId)
            : row.kind === 'document' ? workspaceRoute(server, 'documents', row.targetId)
            : row.kind === 'board' ? workspaceRoute(server, 'boards', row.targetId) : null);
          const external = row.kind === 'resource' ? externalReference(row.url) : null;
          return <li className="tp-result" key={row.id}><div className="tp-result-body">
            {target ? <Link className="tb-list-link" to={target}><strong>{label}</strong></Link>
              : external ? <a href={external} target="_blank" rel="noopener noreferrer">{label}</a> : <strong>{label}</strong>}
            <span className="tp-meta">{kindLabel[row.kind as SpaceItemKind] || row.kind}</span>
          </div>{manage ? <div className="tp-actions">
            {([-1, 1] as const).map(step => {
              const order = movedReference(space.items, index, step);
              const direction = step < 0 ? 'up' : 'down';
              return order ? <Button tone="quiet" key={step} disabled={action.busy} aria-label={'Move ' + label + ' ' + direction}
                onClick={() => void action.run(async () => { await WorkspaceApi.orderSpaceItems(server, item, order); detail.retry(); }, 'Reference order saved.')}>
                {step < 0 ? '↑' : '↓'}
              </Button> : null;
            })}
            <Button tone="quiet" disabled={action.busy} aria-label={'Remove ' + label} onClick={() => { action.clear(); setConfirm(row); }}>Remove</Button>
          </div> : null}</li>;
        })}
      </ul> : null}
    </Card> : null}
    {space && manage ? <Button tone="quiet" onClick={() => { action.clear(); setConfirm('space'); }}>Delete space</Button> : null}
    {manage && space && confirm ? <Dialog open title={confirm === 'space' ? 'Delete space?' : 'Remove reference?'}
      onClose={() => { if (!action.busy) setConfirm(null); }}>
      <p>{confirm === 'space'
        ? space.isPrivate
          ? 'The space and its references will be deleted. Documents, boards, and events stored in it remain and may become visible to more community members.'
          : 'The space and its references will be deleted. The resources they point to are not deleted.'
        : 'Only this reference is removed. The resource itself is not deleted.'}</p>
      {action.feedback}
      <div className="tp-actions">
        <Button tone="quiet" disabled={action.busy} onClick={() => setConfirm(null)}>Cancel</Button>
        <Button disabled={action.busy} onClick={() => void action.run(async () => {
          if (confirm === 'space') {
            await WorkspaceApi.deleteSpace(server, item);
            setConfirm(null);
            navigate(workspaceRoute(server, 'spaces'));
          } else {
            await WorkspaceApi.deleteSpaceItem(server, item, confirm.id);
            setConfirm(null);
            detail.retry();
          }
        })}>{confirm === 'space' ? 'Delete space' : 'Remove reference'}</Button>
      </div>
    </Dialog> : null}
  </WorkspaceLayout>;
  return <WorkspaceLayout area="spaces" server={server} title="Spaces" summary="Find related channels, documents and resources together."
    actions={manage && !form ? <Button onClick={() => setForm('space')}>New space</Button> : null}>
    {manage && form === 'space' ? <SpaceEditor server={server} space={null} owner={!!overview.data?.is_owner}
      onClose={() => setForm(null)} onDone={() => { setForm(null); spaces.retry(); }} /> : null}
    <WorkspaceReadState skeleton="cards" waiting={(spaces.waiting) && 'Loading spaces…'} error={spaces.error} retry={spaces.retry}
      empty={spaces.data?.length === 0 ? 'No spaces are visible to you yet.' : undefined} />
    {spaces.data?.length ? <div className="tp-card-grid">{spaces.data.map(row => <Card key={row.id} title={row.name}
      footer={<PageLink to={workspaceRoute(server, 'spaces', row.id)}>Open space</PageLink>}>
      <p className="tp-description">{row.description || 'No description yet.'}</p>
      <p className="tp-meta">{row.items.length} visible references{row.isPrivate ? ' · Restricted space' : ''}</p>
    </Card>)}</div> : null}
  </WorkspaceLayout>;
}
