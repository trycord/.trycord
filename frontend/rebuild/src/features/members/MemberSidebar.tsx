// The inspector beside a channel: who is here, and what this place is.
//
// The members read is the server's own page ({ items, total, hasMore }) and
// its own search (?q=), so a large community narrows on the server rather than
// in the browser. Presence is written as a dot AND a word in the title: a
// colour is not a sentence for a reader who cannot see it.

import { useEffect, useState } from 'react';

import { Api, type ChannelRow, type ServerMember, type ServerMemberPage } from '../../platform/api';
import { channelById, loadChannels } from '../../platform/channels';
import { navigate } from '../../platform/router';
import { Menu } from '../../ui/overlays';
import { Notice } from '../../ui/primitives';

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

function MemberRow({ member }: { member: ServerMember }) {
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
      {menuAt ? (
        <Menu
          x={menuAt.x}
          y={menuAt.y}
          onClose={() => setMenuAt(null)}
          label={memberName(member)}
          items={[
            {
              label: 'Message',
              onSelect: () => {
                Api.createDm(member.id)
                  .then((dm) => navigate('/dms/' + dm.id))
                  .catch(() => { /* the conversation screen reports its own failure */ });
              },
            },
            {
              label: 'Copy username',
              onSelect: () => { void navigator.clipboard?.writeText(member.username || ''); },
            },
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

export function MemberSidebar({ serverId, channelId }: {
  serverId: string;
  channelId: string;
}) {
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
  }, [serverId, query]);

  return (
    <div className="tb-side">
      <div className="tb-side-tabs" role="tablist" aria-label="Channel details">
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
                      <MemberRow key={member.id} member={member} />
                    ))}</ul>}
                  {page.hasMore
                    ? <p className="tb-side-note">More members are not shown. Narrow the search.</p>
                    : null}
                </>
              )}
        </>
      )}
    </div>
  );
}
