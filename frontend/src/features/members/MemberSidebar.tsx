// The inspector beside a channel: who is here, and what this place is.
//
// The members read is the server's own page ({ items, total, hasMore }) and
// its own search (?q=), so a large community narrows on the server rather than
// in the browser. Presence is written as a dot AND a word in the title: a
// colour is not a sentence for a reader who cannot see it.

import { useEffect, useRef, useState, type FormEvent } from 'react';

import { Api, type ChannelRow, type ServerMember, type ServerMemberPage } from '../../platform/api';
import { mediaUrl, presenceEvent, realtime } from '../../platform/legacy';
import { CommunityMemberProfile } from './CommunityMemberProfile';
import { ReportDialog } from '../reports/ReportDialog';
import { channelById, loadChannels } from '../../platform/channels';
import { navigate } from '../../platform/router';
import { places } from '../../platform/places';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { Icon } from '../../ui/Icon';
import { keyboardContext, useContextHold } from '../../ui/contextTrigger';
import { Dialog, Menu, type MenuItem } from '../../ui/overlays';
import { Button, Notice } from '../../ui/primitives';
import './member-roster.css';

const PRESENCE_WORD: Record<string, string> = {
  online: 'Online',
  idle: 'Idle',
  dnd: 'Do not disturb',
  invisible: 'Invisible',
  offline: 'Offline',
};

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function memberName(member: ServerMember): string {
  const nickname = member.nickname === member.username ? null : member.nickname;
  return nickname || member.display_name || member.displayName || member.username || 'Someone';
}

function memberFace(member: ServerMember): string | null {
  return member.avatar_url || member.avatarUrl || null;
}

function roleColor(member: ServerMember): string | undefined {
  // The members API returns highest-ranked roles first.
  return member.roles?.find((role) => /^#[0-9a-f]{6}$/i.test(role.color || ''))?.color || undefined;
}

function present(value?: string | null) {
  return value === 'online' || value === 'idle' || value === 'dnd';
}

function useMemberMedia(path?: string | null) {
  const [media, setMedia] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let active = true;
    void mediaUrl(path).then((url) => { if (active) setMedia({ path, url }); }).catch(() => {});
    return () => { active = false; };
  }, [path]);
  return media?.path === path ? media?.url : null;
}

function MemberFace({ member, presence, source }: { member: ServerMember; presence?: string | null; source?: string | null }) {
  const face = useMemberMedia(source ?? memberFace(member));
  return <span className="tb-roster-avatar">
    {face
      ? <img className="tb-member-face" src={face} alt="" width="32" height="32" loading="lazy" />
      : <span className="tb-member-face tb-member-face--fallback" aria-hidden="true">{Array.from(memberName(member))[0]?.toUpperCase()}</span>}
    {presence && PRESENCE_WORD[presence] && presence !== 'invisible'
      ? <span className={'tb-presence tb-presence--' + presence} role="img"
        aria-label={PRESENCE_WORD[presence]} title={PRESENCE_WORD[presence]} /> : null}
  </span>;
}

type ModerationAction = 'kick' | 'ban' | 'timeout';
const ACTION_WORD: Record<ModerationAction, string> = { kick: 'Remove', ban: 'Ban', timeout: 'Time out' };

function MemberRow({ member, presence, actions, openProfile }: {
  member: ServerMember; presence?: string | null; actions: MenuItem[]; openProfile: () => void;
}) {
  const name = memberName(member);
  const ownButton = useRef<HTMLButtonElement>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number; trigger?: HTMLElement } | null>(null);
  const hold = useContextHold(({ origin, x, y }) => setMenuAt({ x, y, trigger: origin }));
  function openAt(trigger: HTMLElement, x?: number, y?: number) {
    const box = trigger.getBoundingClientRect();
    setMenuAt({ x: x ?? box.left, y: y ?? box.bottom, trigger });
  }
  return <li className="tb-member" onContextMenu={(event) => {
    event.preventDefault();
    if (hold.triggered()) return;
    if (ownButton.current) openAt(ownButton.current, event.clientX, event.clientY);
  }} onKeyDown={(event) => keyboardContext(event, ({ origin, x, y }) => setMenuAt({ x, y, trigger: origin }))}>
    <button ref={ownButton} type="button" className="tb-roster-person" aria-label={'View member ' + name}
      aria-haspopup="dialog" {...hold.handlers}
      onClick={(event) => {
        if (hold.triggered() && event.detail !== 0) { hold.reset(); return; }
        openProfile();
      }}>
      <MemberFace member={member} presence={presence} />
      <span className="tb-member-name" title={name} style={{ color: roleColor(member) }}>{name}</span>
      {member.isOwner || member.is_owner ? <span className="tb-roster-badge" title="Community owner"><Icon name="crown" size={14} /></span> : null}
      {member.is_bot ? <span className="tb-roster-badge tb-roster-bot">App</span> : null}
    </button>
    <button type="button" className="tb-tool tb-roster-more" aria-haspopup="menu" aria-label={'Actions for ' + name}
      onClick={(event) => openAt(event.currentTarget)}><Icon name="more" size={16} /></button>
    {menuAt ? <Menu x={menuAt.x} y={menuAt.y} returnFocus={menuAt.trigger} onClose={() => {
      hold.reset();
      setMenuAt(null);
    }} label={name} items={actions} /> : null}
  </li>;
}

function About({ serverId, channelId }: { serverId: string; channelId: string }) {
  const [channel, setChannel] = useState<ChannelRow | null>(() => channelById(serverId, channelId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    loadChannels(serverId)
      .then((tree) => {
        if (!live) return;
        setChannel((tree.channels || []).find((entry) => String(entry.id) === String(channelId)) || null);
      })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, [serverId, channelId]);

  if (error) return <Notice tone="bad">{error}</Notice>;
  return (
    <div className="tb-side">
      <p className="tb-side-note">Channel</p>
      <p className="tb-member-name"># {channel?.name || 'channel'}</p>
      <p className="tb-side-note">{channel?.type || 'text'} channel</p>
      {channel?.topic ? <p className="tb-muted">{channel.topic}</p> : null}
    </div>
  );
}

function ModerationDialog({ action, member, serverId, onSaved, onClose }: {
  action: ModerationAction; member: ServerMember; serverId: string;
  onSaved: () => void; onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState('10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const verb = ACTION_WORD[action];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await Api.moderateMember(serverId, action, {
        userId: member.id,
        reason: reason.trim() || undefined,
        ...(action === 'timeout' ? { minutes: Number(minutes) } : {}),
      });
      onSaved();
    } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }

  return <Dialog open title={verb + ' ' + memberName(member)} onClose={onClose}>
    <form className="tb-stack" onSubmit={(event) => void submit(event)}>
      <p className="tb-muted">{action === 'ban' ? 'They will be removed and cannot rejoin until the ban is lifted.'
        : action === 'kick' ? 'They will be removed but can join again if invited.'
          : 'They will stay in the community but cannot post while timed out.'}</p>
      {action === 'timeout' ? <label className="tb-inline-field">Duration in minutes
        <input className="ui-input" type="number" min="1" max="40320" required
          value={minutes} onChange={(event) => setMinutes(event.target.value)} />
      </label> : null}
      <label className="tb-inline-field">Reason (optional)
        <textarea className="ui-input" value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <Button type="submit" disabled={busy}>{busy ? 'Saving…' : verb}</Button>
    </form>
  </Dialog>;
}

export function MemberSidebar({ serverId, channelId }: {
  serverId: string;
  channelId: string;
}) {
  const viewer = useStore(session).user;
  const server = useStore(places).servers.find((entry) => entry.id === serverId);
  const [moderation, setModeration] = useState<{ member: ServerMember; action: ModerationAction } | null>(null);
  const [person, setPerson] = useState<{ member: ServerMember; edit?: boolean } | null>(null);
  const [report, setReport] = useState<ServerMember | null>(null);
  const [presence, setPresence] = useState<Record<string, string | null>>({});
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [tab, setTab] = useState<'members' | 'about'>('members');
  const [page, setPage] = useState<ServerMemberPage | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setPage(null);
    setError(null);
    // The search waits for a pause in typing; the server does the narrowing.
    const timer = setTimeout(() => {
      Api.serverMembers(serverId, { limit: 100, q: query.trim() || undefined })
        .then((value) => { if (live) setPage(value); })
        .catch((e: unknown) => { if (live) setError(message(e)); });
    }, query ? 200 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [serverId, query, refresh]);

  useEffect(() => {
    const ids = page?.items.map(member => member.id) || [];
    if (!ids.length) return;
    let active = true;
    let pending = false;
    let again = false;
    const relevant = new Set(ids);
    async function readPresence() {
      if (pending) { again = true; return; }
      pending = true;
      do {
        again = false;
        try {
          const values = await Api.memberPresence(ids);
          if (active) setPresence(values);
        } catch { /* Missing presence is not evidence that a member is offline. */ }
      } while (active && again);
      pending = false;
    }
    void readPresence();
    const off = realtime.on(presenceEvent, (event) => {
      const row = event as { userId?: string };
      // Refetch through the privacy-aware API; the event is an invalidation, not a source of visible presence.
      if (row.userId && relevant.has(row.userId)) void readPresence();
    });
    const onFocus = () => { if (document.visibilityState === 'visible') void readPresence(); };
    document.addEventListener('visibilitychange', onFocus);
    return () => { active = false; off(); document.removeEventListener('visibilitychange', onFocus); };
  }, [page]);

  async function dm(member: ServerMember) {
    const conversation = await Api.createDm(member.id);
    navigate('/dms/' + encodeURIComponent(conversation.id));
  }
  function controls(member: ServerMember): MenuItem[] {
    const other = viewer && viewer.id !== member.id;
    const common: MenuItem[] = [
      { label: 'View profile', icon: <Icon name="user" />, onSelect: () => setPerson({ member }) },
      ...(viewer?.id === member.id ? [{ label: 'Edit community profile', icon: <Icon name="edit" />, onSelect: () => setPerson({ member, edit: true }) }] : []),
      ...(other ? [{ label: 'Message', icon: <Icon name="message" />, onSelect: () => {
        void dm(member).catch((error: unknown) => setActionError(message(error)));
      } }] : []),
      ...(member.username ? [{ label: 'Copy username', icon: <Icon name="copy" />, onSelect: () => {
        if (navigator.clipboard) void navigator.clipboard.writeText(member.username || '').catch((error: unknown) => setActionError(message(error)));
      } }] : []),
      ...(other ? [{ label: 'Report member', icon: <Icon name="flag" />, onSelect: () => setReport(member) }] : []),
    ];
    if (!other || member.isOwner || member.is_owner) return common;
    const granted = server?.permissions || [];
    const can = (permission: string) => server?.is_owner || granted.includes('*') || granted.includes(permission);
    const actions: ModerationAction[] = [];
    if (can('KICK_MEMBERS')) actions.push('kick');
    if (can('BAN_MEMBERS')) actions.push('timeout', 'ban');
    return common.concat(actions.map((action) => ({
      label: ACTION_WORD[action], icon: <Icon name={action === 'ban' ? 'ban' : action === 'timeout' ? 'clock' : 'user-minus'} />, danger: true, onSelect: () => setModeration({ member, action }),
    })));
  }

  const known = page?.items.filter(member => present(presence[member.id])) || [];
  const other = page?.items.filter(member => !present(presence[member.id])) || [];
  const groups = [
    { title: 'Online', rows: known },
    { title: 'Offline', rows: other.filter(member => presence[member.id] === 'offline') },
    { title: 'Other members', rows: other.filter(member => presence[member.id] !== 'offline') },
  ];

  return (
    <div className="tb-side">
      <div className="tb-side-tabs"  role="tablist" aria-label="Channel details">
        <button
          type="button" role="tab" aria-selected={tab === 'members'}
          className={'tb-side-tab' + (tab === 'members' ? ' is-current' : '')}
          onClick={() => setTab('members')}
        >Members</button>
        <button
          type="button" role="tab" aria-selected={tab === 'about'}
          className={'tb-side-tab' + (tab === 'about' ? ' is-current' : '')}
          onClick={() => setTab('about')}
        >About</button>
      </div>

      {tab === 'about' ? <About serverId={serverId} channelId={channelId} /> : (
        <>
          <input
            className="ui-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a member"
            aria-label="Find a member"
          />
          {notice ? <p role="status">{notice}</p> : null}
          {actionError ? <Notice tone="bad">{actionError}</Notice> : null}
          {error ? <Notice tone="bad">{error}</Notice>
            : page === null ? <p className="tb-muted" role="status">Reading the members…</p>
              : (
                <>
                  <div className="tb-roster-summary">
                    <span><i className="tb-presence tb-presence--online" aria-hidden="true" />{Object.keys(presence).length ? known.length : '–'}<span className="tb-roster-caption"> online{page.hasMore ? ' shown' : ''}</span></span>
                    <span><Icon name="users" size={14} />{page.total ?? page.items.length}<span className="tb-roster-caption"> total</span></span>
                  </div>
                  {page.items.length === 0 ? <p className="tb-muted">Nobody matched.</p> : groups.map(({ title, rows }) =>
                    rows.length ? <section key={title} aria-label={title} className="tb-roster-group">
                      <h3 className="tb-side-note">{title} · {rows.length}</h3>
                      <ul className="tb-list">{rows.map((member) => <MemberRow member={member}
                        presence={presence[member.id]} key={member.id} actions={controls(member)}
                        openProfile={() => setPerson({ member })} />)}</ul>
                    </section> : null)}
                  {page.hasMore
                    ? <p className="tb-side-note">More members are not shown. Narrow the search.</p>
                    : null}
                </>
              )}
        </>
      )}
      {person ? <CommunityMemberProfile key={serverId + ':' + person.member.id} serverId={serverId}
        member={person.member} viewerId={viewer?.id} editingAtStart={person.edit}
        onClose={() => setPerson(null)} onSaved={() => setRefresh(value => value + 1)}
        onMessage={viewer && viewer.id !== person.member.id ? () => dm(person.member) : undefined} /> : null}
      {report ? <ReportDialog target={{ targetType: 'user', targetId: report.id }}
        title={'Report ' + memberName(report)} close={() => setReport(null)} /> : null}
      {moderation ? <ModerationDialog serverId={serverId} member={moderation.member} action={moderation.action}
        onClose={() => setModeration(null)} onSaved={() => {
          setNotice(moderation.action === 'timeout' ? memberName(moderation.member) + ' was timed out.'
            : moderation.action === 'ban' ? memberName(moderation.member) + ' was banned.'
              : memberName(moderation.member) + ' was removed.');
          setModeration(null);
          setRefresh((value) => value + 1);
        }} /> : null}
    </div>
  );
}
