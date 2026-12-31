import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CommunityMemberProfile } from '../features/members/CommunityMemberProfile';
import { CommunityProfilePreview, type CommunityPreviewDraft } from '../features/community/CommunitySettingsLayout';
import { FileMemberReport } from '../features/community/FileMemberReport';
import { MemberManagement, ModerationRecords, canModerate, memberControls } from '../features/community/MemberManagement';
import { OverrideEditor } from '../features/community/OverrideEditor';
import { RoleEditor, canManageRole, hasGrant, movedIds } from '../features/community/RoleEditor';
import { CommunityAdminApi } from '../platform/communityAdminApi';
import { session } from '../platform/session';
import { WINTER_FROST_END } from '../platform/appearancePreset';
import { useStore } from '../platform/useStore';
import { Dialog } from '../ui/overlays';
import { Api, ApiError, type ServerMember } from '../platform/api';
import { loadChannels } from '../platform/channels';
import { PagesApi, communityRoute, type InviteRow, type RoleRow } from '../platform/pagesApi';
import { loadPlaces } from '../platform/places';
import { navigate, routeHref } from '../platform/router';
import { Link } from '../ui/Link';
import { Icon } from '../ui/Icon';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, LoadState, Page, PageLink, readable, useRead } from './PageDirectory';

export const communitySections = [
  { path: '/members', label: 'Members' },
  { path: '/emojis', label: 'Emojis' },
  { path: '/memory', label: 'Memory' },
  { path: '/onboarding', label: 'Getting started' },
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
  const [profile, setProfile] = useState<{ member: ServerMember; edit?: boolean } | null>(null);
  const [managing, setManaging] = useState<ServerMember | null>(null);
  const [moderating, setModerating] = useState(false);
  const [reporting, setReporting] = useState<ServerMember | null>(null);
  const { user } = useStore(session);
  const info = useRead((signal) => PagesApi.community(serverId, signal), [serverId]);
  const roles = useRead((signal) => PagesApi.roles(serverId, signal), [serverId]);
  const roster = useRead(() => Api.serverMembers(serverId, { limit: 30, offset, q: query }), [serverId, offset, query]);
  const currentMember = roster.data?.items.find(row => row.id === managing?.id) || managing;
  return <Page group="Community" title="Members" summary="Browse and find people in this community."
    actions={<>
      {user && roster.data ? <Button tone="quiet" onClick={() => setProfile({ member: roster.data?.items.find(row => row.id === user.id) || { id: user.id }, edit: true })}>
        Edit my community profile
      </Button> : null}
      {canModerate(info.data) ? <Button tone="quiet" onClick={() => setModerating(true)}>Moderation records</Button> : null}
    </>}>
    {profile ? <CommunityMemberProfile key={profile.member.id} serverId={serverId} member={profile.member}
      viewerId={user?.id} editingAtStart={profile.edit} onClose={() => setProfile(null)} onSaved={roster.retry}
      onMessage={user && user.id !== profile.member.id ? async () => {
        const conversation = await Api.createDm(profile.member.id);
        navigate('/dms/' + encodeURIComponent(conversation.id));
      } : undefined} /> : null}
    <CommunityLinks serverId={serverId} selected="/members" showManage={hasGrant(info.data, 'MANAGE_SERVER')} />
    {currentMember && info.data ? <MemberManagement key={currentMember.id} server={serverId} member={currentMember} info={info.data}
      roles={roles.data} myId={user?.id} done={() => { roster.retry(); roles.retry(); }} close={() => setManaging(null)} /> : null}
    {reporting ? <FileMemberReport server={serverId} member={reporting} close={() => setReporting(null)} /> : null}
    {moderating ? <ModerationRecords server={serverId} onClose={() => setModerating(false)} canBan={hasGrant(info.data, 'BAN_MEMBERS')} canQueue={['MANAGE_REPORTS', 'BAN_MEMBERS', 'KICK_MEMBERS', 'MANAGE_SERVER']
        .some(grant => hasGrant(info.data, grant))} /> : null}
    <Card title="Search the roster">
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
      {typeof roster.data?.total === 'number' ? <p className="tp-meta" role="status">
        {roster.data.total} {query ? 'matching ' : ''}{roster.data.total === 1 ? 'member' : 'members'}
      </p> : null}
      <LoadState waiting={roster.waiting} error={roster.error} retry={roster.retry}
        empty={roster.data?.items.length === 0 ? 'No matching members.' : undefined} />
      {roster.data?.items.length ? <ul className="tp-result-list">
        {roster.data.items.map((row) => {
          const nickname = row.nickname === row.username ? null : row.nickname;
          const label = nickname || row.displayName || row.display_name || row.username || 'Member';
          const summary = (row.roles || []).map((role) => role.name).filter(Boolean).join(' · ');
          const controls = memberControls(info.data, roles.data, row, user?.id);
          return <li className="tp-result tc-settings-roster-row" key={row.id}>
            <span className="tp-letter" aria-hidden="true">{label.slice(0, 1)}</span>
            <div className="tp-result-body">
              <button type="button" className="tb-list-link tc-member-roster-link" onClick={() => setProfile({ member: row })}>{label}</button>
              <p className="tp-meta">{[row.username ? '@' + row.username : '', (row.isOwner || row.is_owner) ? 'Owner' : '', summary].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="tp-actions">
              {Object.values(controls).some(Boolean) ? <Button tone="quiet" onClick={() => setManaging(row)}
                aria-label={'Manage ' + label}>Manage</Button> : null}
              {user && user.id !== row.id ? <Button tone="quiet" onClick={() => setReporting(row)}
                aria-label={'Report ' + label}>Report</Button> : null}
            </div>
          </li>;
        })}
      </ul> : null}
      {offset > 0 || roster.data?.hasMore ? <nav className="tp-pager" aria-label="Roster pages">
        <Button tone="quiet" disabled={!offset || roster.waiting} onClick={() => setOffset((value) => Math.max(0, value - 30))}>Previous</Button>
        <span>Page {Math.floor(offset / 30) + 1}</span>
        <Button tone="quiet" disabled={!roster.data?.hasMore} onClick={() => setOffset((value) => value + 30)}>Next</Button>
      </nav> : null}
    </Card>
  </Page>;
}

function CommunityForm({ initialName = '', initialDescription = '', submit, label, publicState, preview, federationState, winterDecorationsState }: {
  initialName?: string; initialDescription?: string; label: string;
  submit: (entry: { name: string; description: string; isPublic?: boolean; isDiscoverable?: boolean; federated?: boolean; winterDecorations2026?: boolean }) => Promise<void>;
  federationState?: boolean;
  winterDecorationsState?: boolean;
  publicState?: { isPublic: boolean; isDiscoverable: boolean };
  preview?: (draft: CommunityPreviewDraft) => ReactNode;
}) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [isPublic, setPublic] = useState(publicState?.isPublic ?? false);
  const [isDiscoverable, setDiscoverable] = useState(!!(publicState?.isPublic && publicState.isDiscoverable));
  const [federated, setFederated] = useState(federationState === true && publicState?.isPublic === true);
  const [winterDecorations2026, setWinterDecorations] = useState(winterDecorationsState === true);
  const canEditWinter = winterDecorationsState !== undefined && Date.now() < WINTER_FROST_END;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const federationHelp = useId();
  const visibilityHelp = useId();
  const values = { name: name.trim(), description: description.trim(), isPublic, isDiscoverable: isPublic && isDiscoverable, federated: isPublic && federated, winterDecorations2026 };
  const [saved, setSaved] = useState<typeof values | null>(null);
  const hasSavedValues = !!saved && saved.name === values.name && saved.description === values.description
    && saved.isPublic === values.isPublic && saved.isDiscoverable === values.isDiscoverable && saved.federated === values.federated
    && saved.winterDecorations2026 === values.winterDecorations2026;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setSaved(null);
    setProblem(null);
    try {
      await submit({ name: values.name, description: values.description, ...(publicState
        ? { isPublic: values.isPublic, isDiscoverable: values.isDiscoverable } : {}),
        ...(federationState !== undefined ? { federated: values.federated } : {}),
        ...(canEditWinter ? { winterDecorations2026: values.winterDecorations2026 } : {}) });
      setSaved(values);
    } catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  const form = <form className="tp-stack" onSubmit={(event) => void save(event)}>
    <label className="tp-field">Community name<input className="ui-input" value={name} onChange={(event) => setName(event.currentTarget.value)}
      required minLength={2} maxLength={60} /></label>
    <label className="tp-field">Description<textarea className="ui-input" rows={4} value={description}
      onChange={(event) => setDescription(event.currentTarget.value)} maxLength={500} /></label>
    {publicState ? <fieldset className="tp-fieldset tc-settings-visibility" aria-describedby={visibilityHelp}><legend>Visibility</legend>
      <p className="tp-meta" id={visibilityHelp}>{isPublic
        ? 'People can join this community without an invitation. The Discover listing is a separate choice.'
        : 'People need an invitation to join. Private communities cannot appear in Discover.'}</p>
      <label><input type="checkbox" role="switch" className="ui-switch-input" checked={isPublic} onChange={(event) => {
        const enabled = event.currentTarget.checked;
        setPublic(enabled);
        if (!enabled) { setDiscoverable(false); setFederated(false); }
      }} /> Public community</label>
      <label><input type="checkbox" role="switch" className="ui-switch-input" checked={isDiscoverable && isPublic} disabled={!isPublic}
        onChange={(event) => setDiscoverable(event.currentTarget.checked)} /> Show this community in Trycord Discover</label>
    </fieldset> : null}
    {federationState !== undefined ? <fieldset className="tp-fieldset tc-settings-visibility"><legend>Federation</legend>
      <label><input type="checkbox" role="switch" className="ui-switch-input" checked={federated && isPublic} disabled={!isPublic || busy}
        aria-describedby={federationHelp} onChange={(event) => setFederated(event.currentTarget.checked)} /> Federate this community</label>
      <p className="tp-meta" id={federationHelp}>{isPublic
        ? 'Off keeps this community local, even if it is public. On shares eligible new activity when instance federation is enabled. Turning it off stops new sharing but cannot erase copies another instance already received.'
        : 'Private communities cannot federate.'}</p>
    </fieldset> : null}
    {canEditWinter ? <fieldset className="tp-fieldset tc-settings-visibility"><legend>Seasonal decorations</legend>
      <label><input type="checkbox" role="switch" className="ui-switch-input" checked={winterDecorations2026} disabled={busy}
        onChange={event => setWinterDecorations(event.currentTarget.checked)} /> Christmas baubles and light snow</label>
      <p className="tp-meta">Shown December 24 through January 9 (Bucharest time). This does not change members’ personal themes.</p>
    </fieldset> : null}
    {problem ? <Notice tone="bad">{problem}</Notice> : hasSavedValues ? <Notice tone="good">Saved.</Notice> : null}
    <div><Button type="submit" disabled={busy || name.trim().length < 2}>{busy ? 'Saving…' : label}</Button></div>
  </form>;
  return preview ? <div className="tc-settings-profile-grid">
    <Card title="Profile details">{form}</Card>
    {preview({ name, description, isPublic, discoverable: isDiscoverable, winterDecorations2026 })}
  </div> : form;
}

export function NewCommunity() {
  return <Page group="Community" title="Create a community" summary="Start with a name and a description. Your community is private by default.">
    <Link to="/discover/templates" className="tp-template-door">
      <span className="tp-result-icon"><Icon name="layers" size={18} /></span>
      <span className="tp-result-body"><strong>Browse free templates</strong>
        <span className="tp-meta">Start with a shared layout or import a template file.</span>
      </span>
      <Icon name="chevron-right" size={16} />
    </Link>
    <Card title="Start from scratch"><CommunityForm label="Create community" publicState={{ isPublic: false, isDiscoverable: false }} submit={async (entry) => {
      const row = await PagesApi.createCommunity(entry);
      void loadPlaces(true);
      navigate(communityRoute(row.serverId));
    }} /></Card>
  </Page>;
}
export function CommunitySettings({ serverId }: { serverId: string }) {
  const result = useRead((signal) => PagesApi.community(serverId, signal), [serverId]);
  const permitted = hasGrant(result.data, 'MANAGE_SERVER');
  const profile = result.data;
  return <Page group="Community settings" title="Community profile" summary="Update the community’s identity and how it can be found.">
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
    {profile ? permitted ? <CommunityForm key={profile.id} initialName={profile.name} initialDescription={profile.description || ''}
      publicState={{ isPublic: !!profile.is_public, isDiscoverable: !!profile.is_discoverable }} federationState={profile.federated} winterDecorationsState={profile.winter_decorations_2026} label="Save changes"
      preview={draft => <CommunityProfilePreview community={profile} draft={draft} editable />}
      submit={async (entry) => {
        await PagesApi.updateCommunity(serverId, entry);
        void loadPlaces(true);
      }} /> : <div className="tc-settings-profile-grid">
      <Notice>Only people who can manage this community can change its settings.</Notice>
      <CommunityProfilePreview community={profile} draft={{
        name: profile.name, description: profile.description || '', isPublic: !!profile.is_public, discoverable: !!profile.is_discoverable,
      }} />
    </div> : null}
  </Page>;
}

export function CommunityStructure({ serverId, selected }: { serverId: string; selected: 'roles' | 'categories' }) {
  const list = useRead((signal) => selected === 'roles' ? PagesApi.roles(serverId, signal) : PagesApi.categories(serverId, signal),
    [serverId, selected]);
  const info = useRead((signal) => PagesApi.community(serverId, signal), [serverId]);
  const permit = hasGrant(info.data, selected === 'roles' ? 'MANAGE_ROLES' : 'MANAGE_CHANNELS');
  const roleAccess = useRead((signal) => selected === 'roles' ? CommunityAdminApi.roleAccess(serverId, signal) : Promise.resolve(null),
    [serverId, selected]);
  const [roleEditor, setRoleEditor] = useState<RoleRow | null>(null);
  const [override, setOverride] = useState<{ id: string; name: string } | null>(null);
  const [categoryDelete, setCategoryDelete] = useState<{ id: string; name: string } | null>(null);
  const [success, setSuccess] = useState('');
  async function mutate(work: () => Promise<unknown>, feedback: string) {
    if (saving) return;
    setSaving(true); setProblem(null); setSuccess('');
    try {
      await work();
      setSuccess(feedback); setCategoryDelete(null); setRoleEditor(null);
      if (selected === 'categories') void loadChannels(serverId, true);
      list.retry();
    } catch (error) { setProblem(readable(error)); }
    finally { setSaving(false); }
  }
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
    setSuccess('');
    try {
      if (selected === 'roles') {
        if (editing) await PagesApi.renameRole(serverId, editing, name.trim());
        else await PagesApi.createRole(serverId, name.trim());
      } else {
        if (editing) await PagesApi.renameCategory(serverId, editing, name.trim());
        else await PagesApi.createCategory(serverId, name.trim());
        void loadChannels(serverId, true);
      }
      setSuccess((selected === 'roles' ? 'Role' : 'Category') + (editing ? ' renamed.' : ' created.'));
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
    <CommunityLinks serverId={serverId} selected={'/' + selected} showManage={hasGrant(info.data, 'MANAGE_SERVER')} />
    {success ? <Notice tone="good">{success}</Notice> : null}
    {role ? <LoadState waiting={roleAccess.waiting} error={roleAccess.error} retry={roleAccess.retry} /> : null}
    {roleEditor ? <RoleEditor key={roleEditor.id} server={serverId} role={roleEditor}
      done={(feedback) => { setSuccess(feedback); setRoleEditor(null); list.retry(); }} close={() => setRoleEditor(null)} /> : null}
    {override ? <OverrideEditor key={override.id} server={serverId} kind="categories" item={override} close={() => setOverride(null)} /> : null}
    {categoryDelete ? <Dialog open title={'Delete category: ' + categoryDelete.name} onClose={() => { if (!saving) setCategoryDelete(null); }}>
      <div className="tp-stack">
        <p>Channels in this category will become uncategorized. The category’s permission overrides will be removed.</p>
        {problem ? <Notice tone="bad">{problem}</Notice> : null}
        <div className="tp-actions"><Button tone="quiet" disabled={saving} onClick={() => setCategoryDelete(null)}>Cancel</Button>
          <Button tone="danger" disabled={saving} onClick={() => void mutate(
            () => CommunityAdminApi.deleteResource(serverId, 'categories', categoryDelete.id), 'Category deleted.',
          )}>Confirm delete category</Button></div>
      </div>
    </Dialog> : null}
    {permit ? <Card title={editing ? 'Rename ' + noun : 'Create ' + noun}>
      <form className="tp-form-row" onSubmit={(event) => void submit(event)}>
        <label className="tp-field">{role ? 'Role name' : 'Category name'}
          <input className="ui-input" value={name} maxLength={role ? 32 : 50} required onChange={(event) => setName(event.currentTarget.value)} />
        </label>
        {editing ? <Button tone="quiet" onClick={() => { setEditing(null); setName(''); setProblem(null); }}>Cancel</Button> : null}
        <Button type="submit" disabled={saving || !name.trim()}>{saving ? 'Saving…' : editing ? 'Save name' : 'Create'}</Button>
      </form>
      {problem ? <Notice tone="bad">{problem}</Notice> : null}
    </Card> : null}
    <Card title={role ? 'Community roles' : 'Channel categories'}>
      <LoadState waiting={list.waiting} error={list.error} retry={list.retry}
        empty={list.data?.length === 0 ? 'No ' + selected + ' yet.' : undefined} />
      {list.data?.length ? <ul className="tp-result-list">{list.data.map((row, _index, rows) => {
        const baseline = role && !!(row as RoleRow).is_default;
        const manageable = permit && (!role || (!!roleAccess.data && canManageRole(roleAccess.data, rows as RoleRow[], row as RoleRow)));
        const moveable = role ? !!roleAccess.data?.is_owner && !baseline : permit;
        const custom = role ? rows.filter(item => !(item as RoleRow).is_default) : rows;
        const position = custom.findIndex(item => item.id === row.id);
        const reorder = (delta: -1 | 1) => {
          const order = movedIds(custom, row.id, delta).concat(role ? rows.filter(item => (item as RoleRow).is_default).map(item => item.id) : []);
          return mutate(() => role ? CommunityAdminApi.reorderRoles(serverId, order) : CommunityAdminApi.reorderCategories(serverId, order), 'Order saved.');
        };
        return (
        <li className="tp-result tc-settings-resource-row" key={row.id}>
          <div className="tp-result-body">
            {role ? <strong className="tc-role-chip"><span aria-hidden="true"
              style={typeof (row as RoleRow).color === 'string' && /^#[0-9a-f]{6}$/i.test((row as RoleRow).color!)
                ? { backgroundColor: (row as RoleRow).color! } : undefined} />{row.name}</strong> : <strong>{row.name}</strong>}
            {'permissions' in row && Array.isArray(row.permissions) && row.permissions.length
              ? <p className="tp-meta">{row.permissions.map((permission: string) => permission.replaceAll('_', ' ').toLowerCase()).join(' · ')}</p> : null}
          </div>
          {manageable ? <div className="tp-actions">
            {!baseline ? <Button tone="quiet" disabled={saving} onClick={() => { setEditing(row.id); setName(row.name); setProblem(null); }}>Rename</Button> : null}
            {role ? <Button tone="quiet" disabled={saving} onClick={() => setRoleEditor(row as RoleRow)}>Manage role</Button> : <>
              <Button tone="quiet" disabled={saving} onClick={() => setOverride(row)}>Permissions</Button>
              <Button tone="quiet" disabled={saving} onClick={() => { setCategoryDelete(row); setProblem(null); }}>Delete</Button>
            </>}
            {moveable && custom.length > 1 ? <>
              <Button tone="quiet" disabled={saving || position <= 0} onClick={() => void reorder(-1)}
                aria-label={'Move ' + row.name + ' up'}>Up</Button>
              <Button tone="quiet" disabled={saving || position === custom.length - 1} onClick={() => void reorder(1)}
                aria-label={'Move ' + row.name + ' down'}>Down</Button>
            </> : null}
          </div> : null}
        </li>);
      })}</ul> : null}
    </Card>
  </Page>;
}

function inactiveInvite(row: InviteRow) {
  const expiry = row.expiresAt || row.expires_at;
  const max = row.maxUses ?? row.max_uses;
  if (row.revoked) return 'Revoked';
  if (expiry && new Date(expiry).getTime() <= Date.now()) return 'Expired';
  if (max != null && (row.uses ?? 0) >= max) return 'Used up';
  return null;
}

function inviteLink(code: string) {
  return new URL(routeHref('/invite/' + encodeURIComponent(code)), window.location.origin).href;
}

function InviteLinkField({ row, copied }: { row: InviteRow; copied: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const url = inviteLink(row.code);
  async function copy() {
    if (inactiveInvite(row)) {
      copied('This link is no longer active.');
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(url);
      copied('Invite link copied.');
    } catch {
      input.current?.focus();
      input.current?.select();
      copied('Link selected. Copy it using your browser or keyboard.');
    }
  }
  return <div className="tp-form-row">
    <label className="tp-field">Invite URL<input ref={input} className="ui-input" value={url} readOnly
      onFocus={event => event.currentTarget.select()} /></label>
    <Button tone="quiet" onClick={() => void copy()}>Copy invite link</Button>
  </div>;
}

export function CommunityInvites({ serverId }: { serverId: string }) {
  const result = useRead((signal) => PagesApi.invites(serverId, signal), [serverId]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setFeedback(null);
    try {
      await action();
      setFeedback({ ok: true, text: success });
      setRevoking(null);
      result.retry();
    } catch (error) { setFeedback({ ok: false, text: readable(error) }); }
    finally { setBusy(false); }
  }
  return <Page group="Community" title="Invites" summary="Create and share an invite link to this community. Revoke a link to stop new people using it."
    actions={result.data ? <Button disabled={busy} onClick={() => void run(
      () => PagesApi.createInvite(serverId), 'Invite link created. Copy it below.',
    )}>Create invite</Button> : null}>
    <CommunityLinks serverId={serverId} selected="/invites" showManage />
    {feedback ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.text}</Notice> : null}
    <Card title="Invite links">
      <LoadState waiting={result.waiting} error={result.error} retry={result.retry}
        empty={result.data?.length === 0 ? 'No invites yet.' : undefined} />
      {result.data?.length ? <ul className="tp-result-list">{result.data.map((row) => {
        const inactive = inactiveInvite(row);
        const max = row.maxUses ?? row.max_uses;
        return <li className="tp-result tc-settings-resource-row" key={row.id}>
          <div className="tp-result-body">
            {inactive ? <p className="tp-meta"><strong>{inactive}</strong> · <code>{row.code}</code></p>
              : <InviteLinkField row={row} copied={text => setFeedback({ ok: true, text })} />}
            <p className="tp-meta">
              {row.uses ?? 0} uses{max != null ? ' of ' + max : ''}
              {(row.expiresAt || row.expires_at) ? <> · Expires <DateLabel value={row.expiresAt || row.expires_at} /></> : ''}
            </p>
          </div>
          <div className="tp-actions">
            {row.revoked ? null : revoking === row.id ? <>
              <Button tone="quiet" onClick={() => setRevoking(null)}>Cancel</Button>
              <Button tone="danger" disabled={busy} onClick={() => void run(
                () => PagesApi.revokeInvite(serverId, row.id), 'Invite revoked.',
              )}>Confirm revoke</Button>
            </> : <Button tone="quiet" disabled={busy} onClick={() => setRevoking(row.id)}>Revoke</Button>}
          </div>
        </li>;
      })}</ul> : null}
    </Card>
  </Page>;
}

const inviteClosed = {
  invalid: ['Invitation not found', 'Check that you have the full link, or ask the sender for a new invitation.'],
  expired: ['Invitation expired', 'This link is no longer active. Ask the sender for a new invitation.'],
  revoked: ['Invitation revoked', 'This link was withdrawn. Ask an authorised community member for a new invitation.'],
  exhausted: ['Invitation used up', 'This link has reached its join limit. Ask the sender for a new invitation.'],
} as const;
type ClosedInvite = keyof typeof inviteClosed;
type InviteIssue = ClosedInvite | 'verification_required' | 'signed_out';
type InvitePreview = Awaited<ReturnType<typeof PagesApi.invitePreview>>;

function invitationIssue(error: unknown): InviteIssue | undefined {
  if (!(error instanceof ApiError)) return undefined;
  switch (error.code) {
    case 'INVITE_INVALID': return 'invalid';
    case 'INVITE_EXPIRED': return 'expired';
    case 'INVITE_REVOKED': return 'revoked';
    case 'INVITE_EXHAUSTED': return 'exhausted';
    case 'EMAIL_NOT_VERIFIED': return 'verification_required';
  }
  if (error.status === 401) return 'signed_out';
}

function ClosedInvitation({ reason }: { reason: ClosedInvite }) {
  const [title, detail] = inviteClosed[reason];
  return <Card title={title}><p className="tp-description">{detail}</p></Card>;
}

function inviteSignIn(code: string) {
  return '/login?next=' + encodeURIComponent('/invite/' + code);
}

export function JoinInvite({ code }: { code: string }) {
  const account = useStore(session);
  const localCode = /^[a-z\d][a-z\d-]{1,22}[a-z\d]$/i.test(code);
  return <Page group="Community" title="Join by invitation" summary="Review the community and decide whether to join.">
    {!localCode ? <ClosedInvitation reason="invalid" />
      : account.status === 'signed-in' && account.user
        ? <LocalInvite key={JSON.stringify([account.user.id, code])} code={code} />
        : <Card title="Sign in to continue">
          <p className="tp-description">Community details are only available once you sign in on this Trycord instance.</p>
          <div className="tp-actions"><PageLink to={inviteSignIn(code)}>Sign in to view invitation</PageLink></div>
        </Card>}
  </Page>;
}

function LocalInvite({ code }: { code: string }) {
  const result = useRead(async (signal): Promise<{ preview?: InvitePreview; issue?: InviteIssue }> => {
    try {
      return { preview: await PagesApi.invitePreview(code, signal) };
    } catch (error) {
      const issue = invitationIssue(error);
      if (issue) return { issue };
      throw error;
    }
  }, [code]);
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [joinIssue, setJoinIssue] = useState<InviteIssue>();
  const [problem, setProblem] = useState<string>();
  const preview = result.data?.preview;
  const state = preview?.invite?.state;

  async function join() {
    if (active.current || state !== 'valid') return;
    active.current = true;
    setBusy(true);
    setProblem(undefined);
    setJoinIssue(undefined);
    try {
      const joined = await PagesApi.acceptInvite(code);
      const serverId = joined.serverId || joined.server?.id || joined.id;
      if (!serverId) throw new Error('Trycord did not return a community address. Check the invitation and try again.');
      void loadPlaces(true);
      navigate(communityRoute(serverId));
    } catch (error) {
      const issue = invitationIssue(error);
      if (issue) setJoinIssue(issue);
      else setProblem(readable(error));
    } finally { active.current = false; setBusy(false); }
  }

  const issue = joinIssue || result.data?.issue || (preview && state !== 'valid'
    ? state === 'revoked' || state === 'expired' || state === 'exhausted' ? state : 'invalid'
    : undefined);
  if (issue === 'invalid' || issue === 'revoked' || issue === 'expired' || issue === 'exhausted') {
    return <ClosedInvitation reason={issue} />;
  }
  if (issue === 'signed_out') return <Card title="Sign in again">
    <p className="tp-description">Your session has ended. Sign in again to continue with this invitation.</p>
    <div className="tp-actions"><PageLink to={inviteSignIn(code)}>Sign in to view invitation</PageLink></div>
  </Card>;

  return <>
    <LoadState waiting={result.waiting && 'Checking the invitation…'} error={result.error} retry={result.retry} />
    {preview?.server && state === 'valid' ? <Card title={preview.server.name}>
      {preview.server.description ? <p className="tp-description">{preview.server.description}</p> : null}
      <p className="tp-meta">Invitation to a community on this Trycord instance.</p>
      {issue === 'verification_required' ? <Notice tone="bad">
        Verify your email before joining. In Settings → Security, request a verification link under Recovery email. Open the link, then return to this invitation.
      </Notice> : null}
      {problem ? <Notice tone="bad">{problem}</Notice> : null}
      <div className="tp-actions">
        {issue === 'verification_required' ? <PageLink to="/settings/security#recovery-email">Open email verification settings</PageLink> : null}
        <Button type="button" disabled={busy} onClick={() => void join()}>
          {busy ? 'Joining…' : issue === 'verification_required' ? 'Try joining again' : 'Join community'}
        </Button>
      </div>
    </Card> : issue === 'verification_required' ? <Card title="Verify your email">
      <p className="tp-description">Verify your email under Recovery email in Settings → Security, then return to this invitation.</p>
      <PageLink to="/settings/security#recovery-email">Open email verification settings</PageLink>
    </Card> : null}
  </>;
}
