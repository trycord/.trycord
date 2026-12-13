import { useCallback, useState, type FormEvent } from 'react';
import { CommunityAdminApi } from '../../platform/communityAdminApi';
import type { ServerMember } from '../../platform/api';
import type { CommunityDetails, RoleRow } from '../../platform/pagesApi';
import { Button, Notice } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';
import { DateLabel, LoadState, readable, useRead } from '../../screens/PageDirectory';
import { CaseQueue } from './CaseQueue';
import { MemberNoteEditor } from './MemberNoteEditor';
import { hasGrant, permissionName } from './RoleEditor';

const modGrants = ['MANAGE_REPORTS', 'KICK_MEMBERS', 'BAN_MEMBERS', 'MANAGE_MESSAGES', 'MANAGE_SERVER'];
export const canModerate = (info: CommunityDetails | null) => modGrants.some(grant => hasGrant(info, grant));
const noteGrants = ['KICK_MEMBERS', 'BAN_MEMBERS', 'MANAGE_SERVER'];
export function canManageMemberNote(info: CommunityDetails | null, memberId: string, viewerId: string | undefined) {
  return !!viewerId && viewerId !== memberId && noteGrants.some(grant => hasGrant(info, grant));
}

type Action = 'warn' | 'kick' | 'ban' | 'timeout' | 'clear-timeout';
const actions: Record<Action, string> = {
  warn: 'Warn member', kick: 'Remove member', ban: 'Ban member', timeout: 'Set timeout', 'clear-timeout': 'Clear timeout',
};

export function memberLabel(member: ServerMember) {
  return (member.nickname !== member.username ? member.nickname : null) || member.displayName || member.display_name || member.username || 'Member';
}
function topPosition(roles: Array<{ position?: number }>) {
  return Math.max(-1, ...roles.map(role => role.position ?? -1));
}
function rankOf(member: ServerMember, roles: RoleRow[]) {
  return topPosition((member.roles || []).map(role => ({ position: role.position ?? roles.find(item => item.id === role.id)?.position })));
}
function actorRank(roles: RoleRow[]) {
  return topPosition(roles.filter(role => role.heldByCaller));
}
export function memberControls(info: CommunityDetails | null, roles: RoleRow[] | null, member: ServerMember, myId: string | undefined) {
  const self = member.id === myId;
  const outranks = !!roles && actorRank(roles) > rankOf(member, roles);
  const targetIsOwner = member.isOwner || member.is_owner;
  const manageable = !!myId && !self && !targetIsOwner && (!!info?.is_owner || outranks);
  return {
    nickname: self || (manageable && hasGrant(info, 'KICK_MEMBERS')),
    roles: !targetIsOwner && !!roles && (self || manageable) && hasGrant(info, 'MANAGE_ROLES'),
    warning: manageable && canModerate(info), kick: manageable && hasGrant(info, 'KICK_MEMBERS'),
    ban: manageable && hasGrant(info, 'BAN_MEMBERS'),
    note: canManageMemberNote(info, member.id, myId),
  };
}

export function MemberManagement({ server, member, info, roles, myId, done, close, rolesOnly = false, onRoleChange }: {
  rolesOnly?: boolean;
  onRoleChange?: (role: RoleRow, enabled: boolean) => void;
  server: string; member: ServerMember; info: CommunityDetails; roles: RoleRow[] | null; myId?: string;
  done: () => void; close: () => void;
}) {
  const controls = memberControls(info, roles, member, myId);
  const savedNickname = member.nickname !== member.username ? member.nickname || '' : '';
  const [nickname, setNickname] = useState(savedNickname);
  const [roleId, setRoleId] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [duration, setDuration] = useState('60');
  const [busy, setBusy] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteBusy, setNoteBusy] = useState(false);
  const closeDialog = useCallback(() => { if (!busy && !noteBusy) close(); }, [busy, noteBusy, close]);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const assigned = new Set((member.roles || []).map(role => role.id));
  const assignable = roles?.filter(role => !role.is_default && (info.is_owner || (role.position ?? Infinity) < actorRank(roles))) || [];
  const clearable = !!member.timeout_expires_at && Date.parse(member.timeout_expires_at) > Date.now();
  function pick(value: Action) {
    setFeedback(null); setAction(value); setReason(''); setDuration(value === 'ban' ? '0' : '60');
  }
  async function run(work: () => Promise<unknown>, message: string, exit = false) {
    if (busy) return;
    setBusy(true); setFeedback(null);
    try {
      await work();
      setFeedback({ ok: true, message }); setAction(null); setRoleId('');
      done();
      if (exit) close();
    } catch (error) { setFeedback({ ok: false, message: readable(error) }); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!action || (!reason.trim() && action !== 'clear-timeout')) return;
    const mapped = action === 'clear-timeout' ? 'timeout' : action;
    const minutes = action === 'clear-timeout' ? 0
      : action === 'timeout' || action === 'ban' ? Number(duration) : undefined;
    void run(() => CommunityAdminApi.action(server, mapped, {
      userId: member.id, reason: reason.trim(), ...(minutes !== undefined ? { minutes } : {}),
    }), 'Moderation action saved.', action === 'ban' || action === 'kick');
  }
  if (rolesOnly) return <Dialog open title={'Roles for ' + memberLabel(member)} onClose={closeDialog}>
    <div className="tp-stack">
      <fieldset disabled={busy} className="tp-fieldset">
        <legend>Community roles</legend>
        {assignable.length ? assignable.map(role => {
          const checked = assigned.has(role.id);
          return <label key={role.id} className="tb-inline-field">
            <input type="checkbox" checked={checked} onChange={(event) => {
              const enabled = event.currentTarget.checked;
              void run(async () => {
                await CommunityAdminApi.assignRole(server, role.id, member.id, enabled);
                onRoleChange?.(role, enabled);
              }, enabled ? 'Role assigned.' : 'Role removed.');
            }} /> {role.name}
          </label>;
        }) : <p>No roles below yours can be managed.</p>}
      </fieldset>
      {feedback ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.message}</Notice> : null}
    </div>
  </Dialog>;
  return <Dialog open wide title={'Manage ' + memberLabel(member)} onClose={closeDialog}>
    <div className="tp-stack">
      {member.timeout_expires_at && clearable ? <Notice>Timed out until <DateLabel value={member.timeout_expires_at} />.</Notice> : null}
      {controls.nickname ? <form className="tp-form-row" onSubmit={(event) => {
        event.preventDefault();
        void run(() => CommunityAdminApi.nickname(server, member.id, nickname.trim() || null), 'Nickname saved.');
      }}>
        <label className="tp-field">Community nickname<input className="ui-input" value={nickname}
          onChange={event => setNickname(event.currentTarget.value)} maxLength={32} disabled={busy} /></label>
        <Button type="submit" disabled={busy || nickname.trim() === savedNickname}>Save nickname</Button>
      </form> : null}
      {controls.roles && assignable.length ? <form className="tp-form-row" onSubmit={(event) => {
        event.preventDefault();
        if (roleId) void run(() => CommunityAdminApi.assignRole(server, roleId, member.id, !assigned.has(roleId)), 'Membership role saved.');
      }}>
        <label className="tp-field">Member role<select className="ui-input" value={roleId} onChange={(event) => setRoleId(event.currentTarget.value)} disabled={busy}>
          <option value="">Select a role</option>
          {assignable.map(role => <option key={role.id} value={role.id}>{role.name}{assigned.has(role.id) ? ' (assigned)' : ''}</option>)}
        </select></label>
        <Button type="submit" disabled={!roleId || busy}>{assigned.has(roleId) ? 'Remove role' : 'Assign role'}</Button>
      </form> : null}
      {action ? <form className="tp-stack" onSubmit={submit}>
        <strong>{actions[action]}</strong>
        {action === 'ban' || action === 'kick' ? <Notice>{action === 'ban'
          ? 'The member will be removed immediately and cannot rejoin while banned.'
          : 'The member will be removed, but can rejoin with a valid invitation.'}</Notice> : null}
        {action === 'timeout' || action === 'ban' ? <label className="tp-field">Duration in minutes{action === 'ban' ? ' (0 for permanent)' : ''}
          <input className="ui-input" type="number" step={1} min={action === 'ban' ? 0 : 1} max={40320} value={duration}
            required disabled={busy} onChange={event => setDuration(event.currentTarget.value)} />
        </label> : null}
        <label className="tp-field">Reason<textarea className="ui-input" value={reason} onChange={event => setReason(event.currentTarget.value)}
          maxLength={500} required={action !== 'clear-timeout'} disabled={busy} /></label>
        <div className="tp-actions"><Button tone="quiet" disabled={busy} onClick={() => setAction(null)}>Cancel action</Button>
          <Button tone="danger" type="submit" disabled={busy || (!reason.trim() && action !== 'clear-timeout')}>Confirm {actions[action].toLowerCase()}</Button></div>
      </form> : <div className="tp-actions">
        {controls.warning ? <Button tone="quiet" disabled={busy} onClick={() => pick('warn')}>{actions.warn}</Button> : null}
        {controls.ban ? <><Button tone="quiet" disabled={busy} onClick={() => pick('timeout')}>{actions.timeout}</Button>
          {clearable ? <Button tone="quiet" disabled={busy} onClick={() => pick('clear-timeout')}>{actions['clear-timeout']}</Button> : null}
          <Button tone="quiet" disabled={busy} onClick={() => pick('ban')}>{actions.ban}</Button></> : null}
        {controls.kick ? <Button tone="quiet" disabled={busy} onClick={() => pick('kick')}>{actions.kick}</Button> : null}
      </div>}
      {controls.note ? <div className="tp-stack">
        <div><Button tone="quiet" disabled={noteBusy} aria-expanded={noteOpen} onClick={() => setNoteOpen(open => !open)}>
          {noteOpen ? 'Hide moderator note' : 'Open moderator note'}
        </Button></div>
        {noteOpen ? <MemberNoteEditor server={server} member={member.id} onBusyChange={setNoteBusy} /> : null}
      </div> : null}
      {feedback ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.message}</Notice> : null}
    </div>
  </Dialog>;
}

export function ModerationRecords({ server, onClose, canBan, canQueue }: { server: string; onClose: () => void; canBan: boolean; canQueue: boolean }) {
  const [section, setSection] = useState<'audit' | 'warnings' | 'bans' | 'cases' | 'reports' | 'appeals'>('audit');
  const [pending, setPending] = useState<{ id: string; name: string; section: 'bans' | 'warnings' } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const closeRecords = useCallback(() => { if (!busy) onClose(); }, [busy, onClose]);
  const [notice, setNotice] = useState<{ ok: boolean; label: string } | null>(null);
  const result = useRead(async (signal): Promise<Array<{ id: string; label: string; note?: string; date?: string }>> => {
    if (section === 'reports' || section === 'cases' || section === 'appeals') return [];
    if (section === 'bans') return (await CommunityAdminApi.bans(server, signal)).map(row => ({
      id: row.userId, label: row.displayName || row.username || 'Member', note: row.reason, date: row.createdAt,
    }));
    if (section === 'warnings') return (await CommunityAdminApi.warnings(server, signal)).map(row => ({
      id: row.id, label: row.target_display || row.target_name || 'Member', note: row.reason, date: row.created_at,
    }));
    return (await CommunityAdminApi.audit(server, signal)).map(row => ({
      id: row.id, label: permissionName(row.action), note: [row.actor_name ? 'By @' + row.actor_name : '', row.target_name ? 'For @' + row.target_name : '', row.reason].filter(Boolean).join(' · '),
      date: row.created_at,
    }));
  }, [server, section]);
  async function lift(event: FormEvent) {
    event.preventDefault();
    if (!pending || !reason.trim() || busy) return;
    setBusy(true); setNotice(null);
    try {
      if (pending.section === 'bans') await CommunityAdminApi.action(server, 'unban', { userId: pending.id, reason: reason.trim() });
      else await CommunityAdminApi.liftWarning(server, pending.id, reason.trim());
      setPending(null); setReason(''); setNotice({ ok: true, label: 'Action lifted.' }); result.retry();
    } catch (error) { setNotice({ ok: false, label: readable(error) }); }
    finally { setBusy(false); }
  }
  const viewDescription = {
    audit: 'Review recorded moderation actions and who took them.',
    warnings: 'Review active warnings and lift them when appropriate.',
    bans: 'Review who cannot rejoin and lift bans when appropriate.',
    reports: 'Review member-submitted reports.',
    cases: 'Review investigations and their current status.',
    appeals: 'Review requests to reconsider moderation decisions.',
  }[section];
  return <Dialog open wide title="Moderation records" onClose={closeRecords}>
    <div className="tp-stack">
      <label className="tp-field">Record type<select className="ui-input" value={section} disabled={busy} onChange={event => {
        setSection(event.currentTarget.value as typeof section); setPending(null); setNotice(null);
      }}>
        <option value="audit">Audit log</option><option value="warnings">Active warnings</option>
        {canBan ? <option value="bans">Active bans</option> : null}
        {canQueue ? <><option value="reports">Reports</option><option value="cases">Cases</option></> : null}
        <option value="appeals">Appeals</option>
      </select></label>
      <p className="tp-meta">{viewDescription}</p>
      {pending ? <form className="tp-stack" onSubmit={(event) => void lift(event)}>
        <strong>Lift {pending.section === 'bans' ? 'ban' : 'warning'} for {pending.name}</strong>
        <label className="tp-field">Reason<textarea className="ui-input" required maxLength={500}
          value={reason} onChange={event => setReason(event.currentTarget.value)} /></label>
        <div className="tp-actions"><Button tone="quiet" disabled={busy} onClick={() => { setPending(null); setReason(''); }}>Cancel</Button>
          <Button type="submit" disabled={busy || !reason.trim()}>Confirm lift</Button></div>
      </form> : null}
      {notice ? <Notice tone={notice.ok ? 'good' : 'bad'}>{notice.label}</Notice> : null}
      {section === 'reports' || section === 'cases' || section === 'appeals' ? <CaseQueue key={section} server={server} queue={section} /> : <>
      <LoadState waiting={result.waiting} error={result.error} retry={result.retry}
        empty={result.data?.length === 0 ? 'No records in this view.' : undefined} />
      {result.data?.length ? <ul className="tp-result-list">
        {result.data.map(row => <li className="tp-result" key={row.id}><div className="tp-result-body">
          <strong>{row.label}</strong><p className="tp-meta">{row.note || ''} {row.date ? <DateLabel value={row.date} /> : null}</p>
        </div>{section !== 'audit' ? <Button tone="quiet" disabled={busy} onClick={() => {
          setPending({ id: row.id, name: row.label, section }); setReason(''); setNotice(null);
        }}>Lift</Button> : null}</li>)}
      </ul> : null}</>}
    </div>
  </Dialog>;
}
