import { useEffect, useState, type FormEvent } from 'react';
import { Api } from '../platform/api';
import { loadChannels } from '../platform/channels';
import { PagesApi, communityRoute } from '../platform/pagesApi';
import { loadPlaces } from '../platform/places';
import { navigate } from '../platform/router';
import { Link } from '../ui/Link';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, LoadState, Page, readable, useRead } from './PageDirectory';

export const communitySections = [
  { path: '/members', label: 'Members' },
  { path: '/channels', label: 'Channels' },
  { path: '/roles', label: 'Roles' },
  { path: '/categories', label: 'Categories' },
  { path: '/invites', label: 'Invites' },
  { path: '/settings', label: 'Settings' },
] as const;

export function CommunityLinks({ serverId, selected, showManage }: {
  serverId: string; selected?: string; showManage?: boolean;
}) {
  const home = communityRoute(serverId);
  return <nav className="tp-subnav" aria-label="Community pages">
    <Link to={home}>Overview</Link>
    {communitySections.filter((item) => showManage || (item.path !== '/invites' && item.path !== '/settings')).map((item) => (
      <Link key={item.path} to={home + item.path} aria-current={selected === item.path ? 'page' : undefined}>{item.label}</Link>
    ))}
  </nav>;
}

export function CommunityMembers({ serverId }: { serverId: string }) {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const roster = useRead(() => Api.serverMembers(serverId, { limit: 30, offset, q: query }), [serverId, offset, query]);
  return <Page group="Community" title="Members" summary="Browse and find people in this community.">
    <CommunityLinks serverId={serverId} selected="/members" />
    <Card>
      <form className="tp-form-row" onSubmit={(event) => {
        event.preventDefault();
        setOffset(0);
        setQuery(draft.trim());
      }}>
        <label className="tp-field">Find a member<input className="ui-input" type="search" value={draft} maxLength={100}
          onChange={(event) => setDraft(event.currentTarget.value)} /></label>
        <Button type="submit">Search</Button>
      </form>
    </Card>
    <Card title="Roster">
      <LoadState waiting={roster.waiting} error={roster.error} retry={roster.retry}
        empty={roster.data?.items.length === 0 ? 'No matching members.' : undefined} />
      {roster.data?.items.length ? <ul className="tp-result-list">
        {roster.data.items.map((row) => {
          const nickname = row.nickname === row.username ? null : row.nickname;
          const label = nickname || row.displayName || row.display_name || row.username || 'Member';
          const roles = (row.roles || []).map((role) => role.name).filter(Boolean).join(' · ');
          return <li className="tp-result" key={row.id}>
            <span className="tp-letter" aria-hidden="true">{label.slice(0, 1)}</span>
            <div className="tp-result-body">
              <Link className="tb-list-link" to={'/users/' + encodeURIComponent(row.id)}>{label}</Link>
              <p className="tp-meta">{[row.username ? '@' + row.username : '', (row.isOwner || row.is_owner) ? 'Owner' : '', roles].filter(Boolean).join(' · ')}</p>
            </div>
          </li>;
        })}
      </ul> : null}
      {offset > 0 || roster.data?.hasMore ? <div className="tp-pager">
        <Button tone="quiet" disabled={!offset || roster.waiting} onClick={() => setOffset((value) => Math.max(0, value - 30))}>Previous</Button>
        <span>Page {Math.floor(offset / 30) + 1}</span>
        <Button tone="quiet" disabled={!roster.data?.hasMore} onClick={() => setOffset((value) => value + 30)}>Next</Button>
      </div> : null}
    </Card>
  </Page>;
}

function CommunityForm({ initialName = '', initialDescription = '', submit, label, publicState }: {
  initialName?: string; initialDescription?: string; label: string;
  submit: (entry: { name: string; description: string; isPublic?: boolean; isDiscoverable?: boolean }) => Promise<void>;
  publicState?: { isPublic: boolean; isDiscoverable: boolean };
}) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [isPublic, setPublic] = useState(publicState?.isPublic ?? false);
  const [isDiscoverable, setDiscoverable] = useState(publicState?.isDiscoverable ?? false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setSaved(false);
    setProblem(null);
    try {
      await submit({ name: name.trim(), description: description.trim(), ...(publicState
        ? { isPublic, isDiscoverable: isPublic && isDiscoverable } : {}) });
      setSaved(true);
    } catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  return <form className="tp-stack" onSubmit={(event) => void save(event)}>
    <label className="tp-field">Community name<input className="ui-input" value={name} onChange={(event) => setName(event.currentTarget.value)}
      required minLength={2} maxLength={60} /></label>
    <label className="tp-field">Description<textarea className="ui-input" rows={4} value={description}
      onChange={(event) => setDescription(event.currentTarget.value)} maxLength={500} /></label>
    {publicState ? <fieldset className="tp-fieldset"><legend>Visibility</legend>
      <label><input type="checkbox" checked={isPublic} onChange={(event) => setPublic(event.currentTarget.checked)} /> Public community</label>
      <label><input type="checkbox" checked={isDiscoverable && isPublic} disabled={!isPublic}
        onChange={(event) => setDiscoverable(event.currentTarget.checked)} /> List in Discover</label>
    </fieldset> : null}
    {problem ? <Notice tone="bad">{problem}</Notice> : saved ? <Notice tone="good">Saved.</Notice> : null}
    <div><Button type="submit" disabled={busy || name.trim().length < 2}>{busy ? 'Saving…' : label}</Button></div>
  </form>;
}

export function NewCommunity() {
  return <Page group="Community" title="Create a community" summary="Start with a name and a description. Your community is private by default.">
    <Card title="Community details"><CommunityForm label="Create community" submit={async (entry) => {
      const row = await PagesApi.createCommunity(entry);
      void loadPlaces(true);
      navigate(communityRoute(row.serverId));
    }} /></Card>
  </Page>;
}
export function CommunitySettings({ serverId }: { serverId: string }) {
  const result = useRead((signal) => PagesApi.community(serverId, signal), [serverId]);
  const permitted = result.data?.is_owner || result.data?.permissions?.includes('MANAGE_SERVER');
  return <Page group="Community" title="Community settings" summary="Update the community’s identity and how it can be found.">
    <CommunityLinks serverId={serverId} selected="/settings" showManage={!!permitted} />
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
    {result.data ? permitted ? <Card title={result.data.name}>
      <CommunityForm key={result.data.id} initialName={result.data.name} initialDescription={result.data.description || ''}
        publicState={{ isPublic: !!result.data.is_public, isDiscoverable: !!result.data.is_discoverable }} label="Save changes"
        submit={async (entry) => {
          await PagesApi.updateCommunity(serverId, entry);
          void loadPlaces(true);
        }} />
    </Card> : <Notice>Only people who can manage this community can change its settings.</Notice> : null}
  </Page>;
}

export function CommunityStructure({ serverId, selected }: { serverId: string; selected: 'roles' | 'categories' }) {
  const list = useRead((signal) => selected === 'roles' ? PagesApi.roles(serverId, signal) : PagesApi.categories(serverId, signal),
    [serverId, selected]);
  const info = useRead((signal) => PagesApi.community(serverId, signal), [serverId]);
  const permit = info.data?.is_owner || info.data?.permissions?.includes(selected === 'roles' ? 'MANAGE_ROLES' : 'MANAGE_CHANNELS');
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { setName(''); setEditing(null); setProblem(null); }, [serverId, selected]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || !name.trim()) return;
    setSaving(true);
    setProblem(null);
    try {
      if (selected === 'roles') {
        if (editing) await PagesApi.renameRole(serverId, editing, name.trim());
        else await PagesApi.createRole(serverId, name.trim());
      } else {
        if (editing) await PagesApi.renameCategory(serverId, editing, name.trim());
        else await PagesApi.createCategory(serverId, name.trim());
        void loadChannels(serverId, true);
      }
      setName('');
      setEditing(null);
      list.retry();
    } catch (error) { setProblem(readable(error)); }
    finally { setSaving(false); }
  }
  const role = selected === 'roles';
  const noun = role ? 'role' : 'category';
  return <Page group="Community" title={role ? 'Roles' : 'Categories'}
    summary={role ? 'See the community’s roles and the permissions they carry.' : 'See how the community groups its channels.'}>
    <CommunityLinks serverId={serverId} selected={'/' + selected} showManage={!!info.data?.is_owner} />
    {permit ? <Card title={editing ? 'Rename ' + noun : 'Create ' + noun}>
      <form className="tp-form-row" onSubmit={(event) => void submit(event)}>
        <label className="tp-field">{role ? 'Role name' : 'Category name'}
          <input className="ui-input" value={name} maxLength={50} required onChange={(event) => setName(event.currentTarget.value)} />
        </label>
        {editing ? <Button tone="quiet" onClick={() => { setEditing(null); setName(''); setProblem(null); }}>Cancel</Button> : null}
        <Button type="submit" disabled={saving || !name.trim()}>{saving ? 'Saving…' : editing ? 'Save name' : 'Create'}</Button>
      </form>
      {problem ? <Notice tone="bad">{problem}</Notice> : null}
    </Card> : null}
    <Card title={role ? 'Community roles' : 'Channel categories'}>
      <LoadState waiting={list.waiting} error={list.error} retry={list.retry}
        empty={list.data?.length === 0 ? 'No ' + selected + ' yet.' : undefined} />
      {list.data?.length ? <ul className="tp-result-list">{list.data.map((row) => (
        <li className="tp-result" key={row.id}>
          <div className="tp-result-body"><strong>{row.name}</strong>
            {'permissions' in row && Array.isArray(row.permissions) && row.permissions.length
              ? <p className="tp-meta">{row.permissions.map((permission: string) => permission.replaceAll('_', ' ').toLowerCase()).join(' · ')}</p> : null}
          </div>
          {permit ? <Button tone="quiet" onClick={() => { setEditing(row.id); setName(row.name); setProblem(null); }}>Rename</Button> : null}
        </li>
      ))}</ul> : null}
    </Card>
  </Page>;
}

export function CommunityInvites({ serverId }: { serverId: string }) {
  const result = useRead((signal) => PagesApi.invites(serverId, signal), [serverId]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  async function run(action: () => Promise<unknown>, success: string, refresh = true) {
    setBusy(true);
    setFeedback(null);
    try {
      await action();
      setFeedback({ ok: true, text: success });
      setRevoking(null);
      if (refresh) result.retry();
    } catch (error) { setFeedback({ ok: false, text: readable(error) }); }
    finally { setBusy(false); }
  }
  return <Page group="Community" title="Invites" summary="Create and revoke invitations to this community."
    actions={result.data ? <Button disabled={busy} onClick={() => void run(
      () => PagesApi.createInvite(serverId), 'Invite created.',
    )}>Create invite</Button> : null}>
    <CommunityLinks serverId={serverId} selected="/invites" showManage />
    {feedback ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.text}</Notice> : null}
    <Card title="Invite codes">
      <LoadState waiting={result.waiting} error={result.error} retry={result.retry}
        empty={result.data?.length === 0 ? 'No invites yet.' : undefined} />
      {result.data?.length ? <ul className="tp-result-list">{result.data.map((row) => <li className="tp-result" key={row.id}>
        <div className="tp-result-body"><code>{row.code}</code>{row.revoked ? <span className="tp-meta">Revoked</span> : null}<p className="tp-meta">
          {row.uses ?? 0} uses{(row.maxUses ?? row.max_uses) ? ' of ' + (row.maxUses ?? row.max_uses) : ''}
          {(row.expiresAt || row.expires_at) ? <> · Expires <DateLabel value={row.expiresAt || row.expires_at} /></> : ''}
        </p></div>
        <div className="tp-actions">
          <Button tone="quiet" disabled={busy} onClick={() => void run(async () => {
            if (!navigator.clipboard) throw new Error('Clipboard unavailable. Select and copy the invite code instead.');
            await navigator.clipboard.writeText(row.code);
          }, 'Invite code copied.', false)}>Copy code</Button>
          {row.revoked ? null : revoking === row.id ? <>
            <Button tone="quiet" onClick={() => setRevoking(null)}>Cancel</Button>
            <Button tone="danger" disabled={busy} onClick={() => void run(
              () => PagesApi.revokeInvite(serverId, row.id), 'Invite revoked.',
            )}>Confirm revoke</Button>
          </> : <Button tone="quiet" disabled={busy} onClick={() => setRevoking(row.id)}>Revoke</Button>}
        </div>
      </li>)}</ul> : null}
    </Card>
  </Page>;
}

export function JoinInvite({ code }: { code: string }) {
  const result = useRead((signal) => PagesApi.invitePreview(code, signal), [code]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function join() {
    setBusy(true);
    setProblem(null);
    try {
      const joined = await PagesApi.acceptInvite(code);
      const serverId = joined.serverId || joined.server?.id || joined.id;
      if (!serverId) throw new Error('The server did not include a community address.');
      void loadPlaces(true);
      navigate(communityRoute(serverId));
    } catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  return <Page group="Community" title="Join by invitation" summary="Check the invitation and community details before joining.">
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
    {result.data ? <Card title={result.data.server.name}>
      <p className="tp-description">{result.data.server.description || 'No description yet.'}</p>
      <Button disabled={busy || Boolean(result.data.invite?.state && result.data.invite.state !== 'valid')}
        onClick={() => void join()}>{busy ? 'Joining…' : 'Join community'}</Button>
      {result.data.invite?.state && result.data.invite.state !== 'valid' ? <Notice>This invitation is {result.data.invite.state}.</Notice> : null}
    </Card> : null}
    {problem ? <Notice tone="bad">{problem}</Notice> : null}
  </Page>;
}
