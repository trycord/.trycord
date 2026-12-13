// Direct messages, rebuilt from zero on the real contracts.
//
// GET /api/dms is the conversation list and GET /api/dms/invites the group
// invitations waiting for this account; accepting or declining answers the
// invitation the server sent. A conversation row opens its address - the
// conversation itself is the next screen to port, and until it is, the
// address says so honestly.

import { useEffect, useRef, useState } from 'react';

import { onInboxChanged } from '../features/dms/changeSignal';
import { NewGroupDialog } from '../features/dms/GroupDialogs';
import { dmEvents, realtime } from '../platform/legacy';
import { Api, type DmInvitation, type DmSummary } from '../platform/api';
import { session } from '../platform/session';
import { navigate, routeHref } from '../platform/router';
import { Link } from '../ui/Link';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/overlays';
import { Button, Card } from '../ui/primitives';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function personName(person?: { displayName?: string; username?: string } | null): string {
  return (person && (person.displayName || person.username)) || 'Someone';
}

function conversationName(dm: DmSummary): string {
  if (dm.isGroup) return dm.name || 'A group';
  return dm.peer ? personName(dm.peer) : 'Direct message';
}

function lastLine(dm: DmSummary): string {
  const last = dm.lastMessage;
  if (!last) return 'No messages here yet';
  const who = last.authorName ? last.authorName.split(' ')[0] + ': ' : '';
  return who + (last.content || 'an attachment');
}

export function DirectMessages() {
  const [newGroup, setNewGroup] = useState(false);
  const [dms, setDms] = useState<DmSummary[] | null>(null);
  const [invites, setInvites] = useState<DmInvitation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; dm: DmSummary } | null>(null);

  const sequence = useRef(0);
  async function load(): Promise<void> {
    const version = ++sequence.current;
    setError(null);
    try {
      const [conversations, invitations] = await Promise.all([Api.dms(), Api.dmInvites()]);
      if (version !== sequence.current) return;
      setDms(Array.isArray(conversations) ? conversations : []);
      setInvites(Array.isArray(invitations) ? invitations : []);
    } catch (e) {
      if (version === sequence.current) setError(message(e));
    }
  }

  useEffect(() => {
    void load();
    const offInvite = realtime.on(dmEvents.invite, () => { void load(); });
    const offConversation = realtime.on(dmEvents.conversation, () => { void load(); });
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refresh() { clearTimeout(timer); timer = setTimeout(() => void load(), 450); }
    const offMessage = realtime.on(dmEvents.message, refresh);
    const offRead = realtime.on(dmEvents.read, (event) => {
      if ((event as { userId?: string }).userId === session.get().user?.id) refresh();
    });
    const offReconnect = realtime.on('open', refresh);
    const offLocal = onInboxChanged(refresh);
    function refreshVisible() { if (document.visibilityState === 'visible') refresh(); }
    const interval = setInterval(refreshVisible, 20_000);
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      ++sequence.current; clearTimeout(timer); clearInterval(interval);
      offInvite(); offConversation(); offMessage(); offRead(); offReconnect(); offLocal();
      window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, []);

  async function answer(invite: DmInvitation, accept: boolean): Promise<void> {
    try {
      if (accept) {
        const out = await Api.acceptDmInvite(invite.id);
        await load();
        const id = out?.conversation?.id || invite.conversationId;
        if (id) navigate('/dms/' + id);
      } else {
        await Api.declineDmInvite(invite.id);
        await load();
      }
    } catch (e) {
      setError(message(e));
    }
  }

  const ordered = (dms || []).slice()
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Direct</p>
          <h1 className="tb-title">Direct messages</h1>
          <p className="tb-lede">One-to-one and group conversations, newest first.</p>
        </div>
        <Button onClick={() => setNewGroup(true)}>New group</Button>
      </header>
      {newGroup ? <NewGroupDialog onClose={() => setNewGroup(false)}
        onCreated={(id) => navigate('/dms/' + encodeURIComponent(id))} /> : null}

      {error ? <p className="ui-notice ui-notice--bad" role="alert">{error}</p> : null}

      {invites.length ? (
        <Card title="Group invitations">
          <ul className="tb-list">
            {invites.map((invite) => (
              <li key={invite.id} className="tb-list-row">
                <span className="tb-list-main">
                  <span className="tb-list-title">{invite.displayName || invite.name || 'Group conversation'}</span>
                  <span className="tb-list-sub">
                    {personName(invite.inviter)} invited you
                    {invite.memberCount ? ' · ' + invite.memberCount + ' people' : ''}
                  </span>
                </span>
                <span className="tb-inline">
                  <Button onClick={() => void answer(invite, true)}>Accept</Button>
                  <Button tone="quiet" onClick={() => void answer(invite, false)}>Decline</Button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card title="Conversations">
        {dms === null ? (
          <p className="tb-muted" role="status">Reading the direct messages…</p>
        ) : ordered.length === 0 ? (
          <p className="tb-muted">No conversations yet. Open a friend to start one.</p>
        ) : (
          <ul className="tb-list">
            {ordered.map((dm) => (
              <li
                key={dm.id}
                className="tb-list-row"
                onContextMenu={(event) => {
                  event.preventDefault();
                  setMenu({ x: event.clientX, y: event.clientY, dm });
                }}
              >
                <span className="tb-list-main">
                  <Link className="tb-list-title tb-list-link" to={'/dms/' + dm.id}>
                    {conversationName(dm)}
                  </Link>
                  <span className="tb-list-sub">{lastLine(dm)}</span>
                </span>
                {dm.unreadCount ? (
                  <span className="tb-list-sub" aria-label={dm.unreadCount + ' unread'}>
                    {dm.unreadCount} unread
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {menu ? (
        <Menu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          label={conversationName(menu.dm)}
          items={[
            { label: 'Open conversation', icon: <Icon name="message" />, onSelect: () => navigate('/dms/' + menu.dm.id) },
            {
              label: 'Copy link', icon: <Icon name="link" />,
              onSelect: () => { void navigator.clipboard?.writeText(new URL(routeHref('/dms/' + menu.dm.id), window.location.origin).href)?.catch(() => {}); },
            },
          ]}
        />
      ) : null}
    </main>
  );
}
