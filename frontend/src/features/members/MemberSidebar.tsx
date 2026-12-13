// The inspector beside a channel: who is here, and what this place is.
//
// The members read is the server's own page ({ items, total, hasMore }) and
// its own search (?q=), so a large community narrows on the server rather than
// in the browser. Presence is written as a dot AND a word in the title: a
// colour is not a sentence for a reader who cannot see it.

import { useEffect, useState, type FormEvent } from 'react';

import { Api, type ChannelRow, type ServerMember, type ServerMemberPage } from '../../platform/api';
import { channelById, loadChannels } from '../../platform/channels';
import { navigate } from '../../platform/router';
import { places } from '../../platform/places';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { Icon } from '../../ui/Icon';
import { Dialog, Menu, type MenuItem } from '../../ui/overlays';
import { Button, Notice } from '../../ui/primitives';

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
  return member.nickname || member.display_name || member.displayName || member.username || 'Someone';
}

function memberFace(member: ServerMember): string | null {
  return member.avatar_url || member.avatarUrl || null;
}

function presenceOf(member: ServerMember): string {
  return String(member.presence || 'offline');
}

type ModerationAction = 'kick' | 'ban' | 'timeout';
const ACTION_WORD: Record<ModerationAction, string> = { kick: 'Remove', ban: 'Ban', timeout: 'Time out' };

function MemberRow({ member, actions, onError }: {
  member: ServerMember; actions: MenuItem[]; onError: (reason: string) => void;
}) {
  const presence = presenceOf(member);
  const face = memberFace(member);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <li
      className="tb-member"
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuAt({ x: event.clientX, y: event.clientY });
      }}
    >
      <span
        className={'tb-presence tb-presence--' + presence}
        role="img"
        aria-label={PRESENCE_WORD[presence] || presence}
        title={PRESENCE_WORD[presence] || presence}
      />
      {face
        ? <img className="tb-member-face" src={face} alt="" width="26" height="26" loading="lazy" />
        : <span className="tb-member-face tb-member-face--fallback" aria-hidden="true">{memberName(member).slice(0, 1).toUpperCase()}</span>}
      <span className="tb-member-main">
        <span className="tb-member-name">{memberName(member)}</span>
        {member.nickname && member.username
          ? <span className="tb-member-sub">@{member.username}</span>
          : null}
      </span>
      {member.isOwner || member.is_owner
        ? <span className="tb-member-flag" title="Owner of this community">owner</span>
        : null}
      <button type="button" className="tb-tool" aria-haspopup="menu" aria-label={'Actions for ' + memberName(member)}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setMenuAt({ x: box.left, y: box.bottom });
        }}><Icon name="more" size={16} /></button>
      {menuAt ? (
        <Menu
          x={menuAt.x}
          y={menuAt.y}
          onClose={() => setMenuAt(null)}
          label={memberName(member)}
          items={[
            {
              label: 'Message', icon: <Icon name="message" />,
              onSelect: () => {
                Api.createDm(member.id)
                  .then((dm) => navigate('/dms/' + dm.id))
                  .catch((failure: unknown) => onError(message(failure)));
              },
            },
            {
              label: 'Copy username', icon: <Icon name="copy" />,
              onSelect: () => { void navigator.clipboard?.writeText(member.username || ''); },
            },
            ...actions,
          ]}
        />
      ) : null}
    </li>
  );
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

  function controls(member: ServerMember): MenuItem[] {
    if (!viewer || viewer.id === member.id || member.isOwner || member.is_owner) return [];
    const granted = server?.permissions || [];
    const can = (permission: string) => server?.is_owner || granted.includes('*') || granted.includes(permission);
    const actions: ModerationAction[] = [];
    if (can('KICK_MEMBERS')) actions.push('kick');
    if (can('BAN_MEMBERS')) actions.push('timeout', 'ban');
    return actions.map((action) => ({
      label: ACTION_WORD[action], icon: <Icon name={action === 'ban' ? 'ban' : action === 'timeout' ? 'clock' : 'user-minus'} />, danger: true, onSelect: () => setModeration({ member, action }),
    }));
  }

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
                  <p className="tb-side-note">
                    {(page.total ?? page.items.length)} {(page.total ?? page.items.length) === 1 ? 'member' : 'members'}
                  </p>
                  {page.items.length === 0
                    ? <p className="tb-muted">Nobody matched.</p>
                    : <ul className="tb-list">{page.items.map((member) => (
                      <MemberRow key={member.id} member={member} actions={controls(member)} onError={setActionError} />
                    ))}</ul>}
                  {page.hasMore
                    ? <p className="tb-side-note">More members are not shown. Narrow the search.</p>
                    : null}
                </>
              )}
        </>
      )}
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
