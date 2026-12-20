import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

import { dmPreviewTime, matchesInboxConversation, mobileDmInboxPosition, mobileDmInboxQuery, openMobileDm, saveDmPreferences, supportsDmPreferences, takeMobileDmReturnTarget, watchMobileDmWidth, type DmPreferences, type MobileDmSummary } from '../features/dms/mobileInbox';
import '../features/dms/mobile-inbox.css';
import '../features/dms/iphone-installed-messages.css';
import { conversationName } from '../features/dms/preview';
import { onInboxChanged } from '../features/dms/changeSignal';
import { NewGroupDialog } from '../features/dms/GroupDialogs';
import { dmEvents, mediaUrl, realtime } from '../platform/legacy';
import { useIPhoneWebApp } from '../platform/iphoneWebApp';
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

function lastLine(dm: DmSummary): string {
  const last = dm.lastMessage;
  if (!last) return 'No messages here yet';
  const who = last.authorName ? last.authorName.split(' ')[0] + ': ' : '';
  return who + (last.content || 'an attachment');
}

export function DirectMessages() {
  const [mobile, setMobile] = useState(() => globalThis.matchMedia?.('(max-width: 900px)')?.matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 900px)');
    if (!media) return;
    setMobile(media.matches);
    return watchMobileDmWidth(media, setMobile);
  }, []);
  const installed = useIPhoneWebApp();
  const [query, setQuery] = useState(mobileDmInboxQuery);
  const [newGroup, setNewGroup] = useState(false);
  const [dms, setDms] = useState<MobileDmSummary[] | null>(null);
  const [invites, setInvites] = useState<DmInvitation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; dm: MobileDmSummary; mobile?: boolean } | null>(null);

  const sequence = useRef(0);
  const mobileList = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const restored = useRef(false);
  const hold = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const openedMenu = useRef(false);
  function cancelHold() { if (hold.current) { clearTimeout(hold.current.timer); hold.current = null; } }
  function startHold(event: PointerEvent<HTMLElement>, dm: MobileDmSummary) {
    if (!event.isPrimary || event.pointerType !== 'touch') return;
    cancelHold();
    openedMenu.current = false;
    const { clientX: x, clientY: y } = event;
    hold.current = { x, y, timer: setTimeout(() => {
      hold.current = null;
      openedMenu.current = true;
      setMenu({ x, y, dm, mobile: true });
    }, 470) };
  }
  function openFromInbox(id: string) {
    if (mobile) openMobileDm(id, mobileList.current?.scrollTop || 0, query);
    else navigate('/dms/' + encodeURIComponent(id));
  }
  function openMobile(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (openedMenu.current) { event.preventDefault(); openedMenu.current = false; return; }
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    openFromInbox(id);
  }
  useLayoutEffect(() => {
    if (!dms || !mobileList.current?.clientHeight || restored.current) return;
    restored.current = true;
    const node = mobileList.current;
    const target = takeMobileDmReturnTarget();
    node.scrollTop = mobileDmInboxPosition();
    if (target) Array.from(node.querySelectorAll<HTMLAnchorElement>('[data-dm-peer]'))
      .find(link => link.dataset.dmPeer === target)?.focus({ preventScroll: true });
  }, [dms, mobile]);
  useEffect(() => cancelHold, []);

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
        if (id) openFromInbox(id);
      } else {
        await Api.declineDmInvite(invite.id);
        await load();
      }
    } catch (e) {
      setError(message(e));
    }
  }

  async function preference(dm: MobileDmSummary, change: Partial<DmPreferences>) {
    setError(null);
    try {
      const confirmed = await saveDmPreferences(dm.id, change);
      setDms(rows => rows?.map(row => row.id === dm.id ? { ...row, ...confirmed } : row) || null);
    } catch (failure) { setError(message(failure)); }
  }
  const ordered = (dms || []).slice()
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const mobileOrdered = ordered.slice().sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true));

  const visibleMobile = mobileOrdered.filter(dm => matchesInboxConversation(dm, query));
  const visibleWide = installed && query ? ordered.filter(dm => matchesInboxConversation(dm, query)) : ordered;
  function updateQuery(value: string) {
    setQuery(value);
    if (mobileList.current) mobileList.current.scrollTop = 0;
  }

  const search = (mobile || installed) && (dms?.length || query) ? <form
    className={installed ? 'tb-dm-inbox-filter tb-dm-installed-search' : 'tb-dm-inbox-filter'}
    role="search" aria-label="Conversations" onSubmit={(event) => {
      event.preventDefault();
      if (installed) searchInput.current?.blur();
    }}>
    <Icon name="search" size={17} />
    <input ref={searchInput} type="search" aria-label="Search conversations" placeholder="Search conversations"
      value={query} onChange={(event) => updateQuery(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (installed && event.key === 'Escape' && query) {
          event.stopPropagation();
          updateQuery('');
        }
      }} />
    {installed && query ? <button type="button" className="tb-dm-mobile-tool"
      aria-label="Clear conversation search" onClick={() => {
        updateQuery('');
        searchInput.current?.focus({ preventScroll: true });
      }}><Icon name="x" size={17} /></button> : null}
  </form> : null;

  return (
    <main className="tb-page tb-dm-inbox">
      {!mobile ? <header className="tb-page-head tb-dm-desktop-only">
        <div>
          <p className="tb-kicker">Direct</p>
          <h1 className="tb-title">Direct messages</h1>
          <p className="tb-lede">One-to-one and group conversations, newest first.</p>
        </div>
        <Button onClick={() => setNewGroup(true)}>New group</Button>
      </header> : null}
      {newGroup ? <NewGroupDialog onClose={() => setNewGroup(false)}
        onCreated={openFromInbox} /> : null}

      {mobile ? <header className="tb-dm-mobile-bar">
        <h1><span className="tb-iphone-messages-eyebrow" aria-hidden="true">DIRECT INBOX</span>Messages</h1>
        <Link className="tb-dm-mobile-tool" to="/friends" aria-label="Friends"><Icon name="users" size={20} /></Link>
        <button type="button" className="tb-dm-mobile-tool" onClick={() => setNewGroup(true)} aria-label="New group">
          <Icon name="plus" size={21} />
        </button>
      </header> : null}
      <div className="tb-dm-inbox-scroll" ref={mobileList}>
      {!installed ? search : null}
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

      {!mobile ? <div className="tb-dm-desktop-only"><Card title="Conversations">
        {dms === null ? (
          <p className="tb-muted" role="status">Reading the direct messages…</p>
        ) : ordered.length === 0 ? (
          <p className="tb-muted">No conversations yet. Open a friend to start one.</p>
        ) : visibleWide.length === 0 ? (
          <p className="tb-muted" role="status">No conversations match your search.</p>
        ) : (
          <ul className="tb-list">
            {visibleWide.map((dm) => (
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
      </Card></div> : null}
      {mobile ? <section className="tb-dm-mobile-inbox" aria-label="Conversations">
        {error && !dms ? <Button tone="quiet" onClick={() => void load()}>Try again</Button> : dms === null
          ? <p className="tb-dm-mobile-state" role="status">Reading direct messages…</p>
          : ordered.length === 0 ? <p className="tb-dm-mobile-state">No conversations yet. Open a friend to start one.</p>
                    : visibleMobile.length === 0 ? <p className="tb-dm-mobile-state" role="status">No conversations match your search.</p>
          : <ul>{visibleMobile.map(dm => {
            const name = conversationName(dm);
            const peer = dm.peer as (typeof dm.peer & { avatarUrl?: string | null; avatar_url?: string | null });
            const image = dm.isGroup ? dm.avatarUrl : peer?.avatarUrl || peer?.avatar_url;
            const last = dm.lastMessage as (typeof dm.lastMessage & { createdAt?: string });
            const time = last && dmPreviewTime(last.createdAt || dm.updatedAt);
            const unread = Number(dm.unreadCount) > 0;
            return <li key={dm.id} className={unread ? 'is-unread' : undefined}>
              <Link to={'/dms/' + encodeURIComponent(dm.id)} data-dm-peer={dm.id} onClick={(event) => openMobile(event, dm.id)}
                onPointerDown={(event) => startHold(event, dm)}
                onPointerMove={(event) => { if (hold.current &&
                  (Math.abs(event.clientX - hold.current.x) > 10 || Math.abs(event.clientY - hold.current.y) > 10)) cancelHold(); }}
                onPointerUp={cancelHold} onPointerCancel={cancelHold} onContextMenu={(event) => {
                  event.preventDefault(); cancelHold(); setMenu({ x: event.clientX, y: event.clientY, dm, mobile: true });
                }}>
                <MobileDmFace name={name} image={image} group={dm.isGroup} />
                <span className="tb-dm-mobile-copy">
                  <strong>{name}{dm.pinned ? <span className="tb-dm-inbox-flag" role="img" aria-label="Pinned"><Icon name="pin" size={12}/></span> : null}
                    {dm.muted ? <span className="tb-dm-inbox-flag" role="img" aria-label="Muted"><Icon name="bell-off" size={12}/></span> : null}</strong>
                  <span>{lastLine(dm)}</span>
                </span>
                <span className="tb-dm-mobile-meta">
                  {time ? <time title={time.full} dateTime={time.dateTime}>{time.label}</time> : null}
                  {unread ? <span className="tb-dm-mobile-dot" role="img" aria-label={dm.unreadCount + ' unread'} /> : null}
                </span>
              </Link>
              <button type="button" className="tb-dm-mobile-tool" aria-haspopup="menu" aria-label={'Actions for ' + name}
                onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); setMenu({ x: rect.left, y: rect.bottom, dm, mobile: true }); }}>
                <Icon name="more" size={17} />
              </button>
            </li>;
          })}</ul>}
      </section> : null}
      </div>

      {installed ? search : null}

      {menu ? (
        <Menu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          label={conversationName(menu.dm)}
          items={[
            ...(menu.mobile && supportsDmPreferences(menu.dm) ? [
              { label: menu.dm.pinned ? 'Unpin conversation' : 'Pin conversation', icon: <Icon name="pin" />,
                onSelect: () => void preference(menu.dm, { pinned: !menu.dm.pinned }) },
              { label: menu.dm.muted ? 'Unmute conversation' : 'Mute conversation', icon: <Icon name="bell-off" />,
                onSelect: () => void preference(menu.dm, { muted: !menu.dm.muted }) },
            ] : []),
            { label: 'Open conversation', icon: <Icon name="message" />, onSelect: () => openFromInbox(menu.dm.id) },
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

function MobileDmFace({ name, image, group }: { name: string; image?: string | null; group?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    setUrl(null);
    if (!image || !mark.current) return;
    let live = true;
    const fetch = () => { void mediaUrl(image).then(output => { if (live) setUrl(output); }).catch(() => {}); };
    if (typeof IntersectionObserver !== 'function') {
      if (window.matchMedia('(max-width: 900px)').matches) fetch();
      return () => { live = false; };
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) { observer.disconnect(); fetch(); }
    });
    observer.observe(mark.current);
    return () => { live = false; observer.disconnect(); };
  }, [image]);
  return <span className="tb-dm-mobile-face" ref={mark} aria-hidden="true">
    {url ? <img alt="" src={url} width="46" height="46" loading="lazy"
      onError={event => { event.currentTarget.hidden = true; }} /> : null}
    {group ? <Icon name="users" size={21} /> : name.slice(0, 1).toUpperCase()}
  </span>;
}
