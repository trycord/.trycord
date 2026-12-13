// Friends, rebuilt from zero on the real contracts.
//
// The list and the requests are two reads; every action is the route that
// changes them and then a fresh read. Starting a conversation is the real
// DM route, and the conversation screen is ported, so the row leads somewhere
// that works.

import { useEffect, useState, type FormEvent } from 'react';

import {
  Api, type FriendPerson, type FriendRequests,
} from '../platform/api';
import { StageToolbar } from '../app/StageToolbar';
import { mediaUrl, realtime } from '../platform/legacy';
import { navigate } from '../platform/router';
import { Icon } from '../ui/Icon';
import { Dialog, Menu } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function personName(person?: FriendPerson | null): string {
  return (person && (person.displayName || person.username)) || 'Someone';
}

const PRESENCE: Record<string, string> = { online: 'Online', idle: 'Idle', dnd: 'Do not disturb', offline: 'Offline' };

function isActiveNow(person: FriendPerson): boolean {
  return person.presence === 'online' || person.presence === 'idle' || person.presence === 'dnd';
}

function FriendFace({ person }: { person: FriendPerson }) {
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setImage(null);
    if (person.avatarUrl) void mediaUrl(person.avatarUrl).then(url => {
      if (live) setImage(url);
    }).catch(() => {});
    return () => { live = false; };
  }, [person.avatarUrl]);
  return <span className="tb-friend-face">
    {image ? <img src={image} alt="" width={36} height={36} onError={() => setImage(null)} />
      : <span aria-hidden="true">{Array.from(personName(person))[0]?.toUpperCase() || '?'}</span>}
    <span className={'tb-friend-presence tb-presence--' + (person.presence || 'offline')}
      aria-label={PRESENCE[person.presence || 'offline'] || 'Offline'} role="img" />
  </span>;
}

export function Friends() {
  const [friends, setFriends] = useState<FriendPerson[] | null>(null);
  const [requests, setRequests] = useState<FriendRequests>({});
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [tab, setTab] = useState<'all' | 'online' | 'pending' | 'add'>('all');
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FriendPerson[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; person: FriendPerson; origin?: HTMLElement } | null>(null);
  const [removing, setRemoving] = useState<FriendPerson | null>(null);

  async function load(): Promise<void> {
    setError(null);
    try {
      const [list, waiting] = await Promise.all([Api.friends(), Api.friendRequests()]);
      setFriends(Array.isArray(list) ? list : []);
      setRequests(waiting || {});
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void load();
    return realtime.on('presence', event => {
      const row = event as { userId?: string; presence?: string };
      if (!row.userId || !row.presence) return;
      const presence = row.presence in PRESENCE ? row.presence : 'offline';
      setFriends(previous => previous?.map(person => person.id === row.userId ? { ...person, presence } : person) ?? null);
    });
  }, []);

  async function act(key: string, work: () => Promise<unknown>, done?: string): Promise<void> {
    setBusy(key);
    setError(null);
    setNote(null);
    try {
      await work();
      if (done) setNote(done);
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  async function openConversation(person: FriendPerson): Promise<void> {
    setBusy('dm-' + person.id);
    setError(null);
    try {
      const dm = await Api.createDm(person.id);
      navigate('/dms/' + dm.id);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  async function search(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const wanted = query.trim();
    if (!wanted) return;
    setSearching(true);
    setError(null);
    setNote(null);
    try {
      const found = await Api.searchUsers(wanted);
      setResults(Array.isArray(found) ? found : []);
    } catch (e) {
      setError(message(e));
    } finally {
      setSearching(false);
    }
  }

  const incoming = requests.incoming || [];
  const outgoing = requests.outgoing || [];
  const pendingCount = incoming.length + outgoing.length;

  const active = friends?.filter(isActiveNow) || [];
  const visible = (tab === 'online' ? active : friends || []).filter(person =>
    (personName(person) + ' ' + (person.username || '')).toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  const showing = tab === 'all' || tab === 'online';
  const tabs = [
    { id: 'online', label: 'Online' }, { id: 'all', label: 'All friends' },
    { id: 'pending', label: 'Pending' + (pendingCount ? ' · ' + pendingCount : '') },
    { id: 'add', label: 'Add friend' },
  ] as const;

  return (
    <div className="tb-friends-layout">
      <StageToolbar><header className="tb-convo-head tb-friends-head">
        <h1 className="tb-convo-title"><Icon name="users" size={18} /> Friends</h1>
        <div className="tb-tabs" role="tablist" aria-label="Friends views">
          {tabs.map(view => <button key={view.id} type="button" role="tab" aria-selected={tab === view.id}
            className={'tb-tab' + (tab === view.id ? ' is-current' : '') + (view.id === 'add' ? ' tb-friend-add-tab' : '')}
            onClick={() => setTab(view.id)}>{view.label}</button>)}
        </div>
      </header></StageToolbar>
      <section className="ui-card tb-friends-main" aria-label="Friends list">
        <div className="ui-card-body tb-friends-body">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {note ? <Notice tone="good">{note}</Notice> : null}

      {tab === 'add' ? <form className="tb-friends-search-form" onSubmit={(event) => void search(event)}>
        <label className="ui-field">
          <span className="ui-field-label">Add a friend</span>
          <input
            className="ui-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Their username"
            aria-label="Search people by username"
          />
        </label>
        <div className="tb-form-actions">
          <Button type="submit" disabled={searching || !query.trim()}>
            {searching ? 'Searching…' : 'Search'}
          </Button>
        </div>
      </form> : null}

      {tab === 'add' && results ? (
        <section className="ui-card">
          <h2 className="ui-card-title">Search results</h2>
          <div className="ui-card-body">
            {results.length === 0 ? <p className="tb-muted">Nobody matched.</p> : (
              <ul className="tb-list">
                {results.map((person) => (
                  <li key={person.id} className="tb-list-row">
                    <span className="tb-list-main">
                      <span className="tb-list-title">{personName(person)}</span>
                      <span className="tb-list-sub">@{person.username || ''}</span>
                    </span>
                    <Button
                      tone="quiet"
                      disabled={busy === 'request-' + person.id}
                      onClick={() => void act('request-' + person.id,
                        () => Api.sendFriendRequest(person.id),
                        'Request sent to ' + personName(person) + '.')}
                    >
                      Add friend
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}

      {showing ? (
        <section aria-label={tab === 'online' ? 'Online friends' : 'All friends'}>
          <label className="tb-find-dm tb-find-friend">
            <Icon name="search" size={16} />
            <input type="search" aria-label="Search friends" placeholder="Search friends" value={filter}
              onChange={event => setFilter(event.currentTarget.value)} />
          </label>
          <h2 className="tb-friends-count">{tab === 'online' ? 'Online' : 'All friends'}{friends ? ' · ' + visible.length : ''}</h2>
          <div className="ui-card-body">
            {friends === null ? <p className="tb-muted" role="status">Reading your friends…</p>
              : visible.length === 0 ? <p className="tb-muted">{filter ? 'No friends match.' : tab === 'online' ? 'No friends online right now.' : 'No friends yet. Use Add friend to find somebody.'}</p>
                : (
                  <ul className="tb-list">
                    {visible.map((person) => (
                      <li
                        key={person.id}
                        className="tb-list-row"
                        onContextMenu={(event) => {
                          event.preventDefault();
                          setMenu({ x: event.clientX, y: event.clientY, person, origin: event.currentTarget.querySelector<HTMLButtonElement>('button[aria-haspopup]') || undefined });
                        }}
                      >
                        <FriendFace person={person} />
                        <span className="tb-list-main">
                          <span className="tb-list-title">{personName(person)}</span>
                          <span className="tb-list-sub">{person.statusText || '@' + (person.username || '')}</span>
                        </span>
                        <span className="tb-friend-actions">
                          <button type="button" className="tb-tool" aria-label="Message" title={'Message ' + personName(person)}
                            disabled={busy === 'dm-' + person.id} onClick={() => void openConversation(person)}>
                            <Icon name="message" size={17} />
                          </button>
                          <button type="button" className="tb-tool" aria-label={'Actions for ' + personName(person)}
                            aria-haspopup="menu" onClick={event => {
                              const rect = event.currentTarget.getBoundingClientRect();
                              setMenu({ x: rect.right - 190, y: rect.bottom, person, origin: event.currentTarget });
                            }}><Icon name="more-vertical" size={17} /></button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
          </div>
        </section>
      ) : tab === 'pending' ? (
        <section>
          <h2 className="tb-friends-count">Waiting</h2>
          <div className="ui-card-body">
            {pendingCount === 0 ? <p className="tb-muted">Nothing is waiting.</p> : (
              <ul className="tb-list">
                {incoming.map((request) => (
                  <li key={request.id} className="tb-list-row">
                    <span className="tb-list-main">
                      <span className="tb-list-title">{personName(request.from)}</span>
                      <span className="tb-list-sub">wants to be friends</span>
                    </span>
                    <span className="tb-inline">
                      <Button
                        disabled={busy === 'accept-' + request.id}
                        onClick={() => void act('accept-' + request.id, () => Api.acceptFriendRequest(request.id))}
                      >
                        Accept
                      </Button>
                      <Button
                        tone="quiet"
                        disabled={busy === 'decline-' + request.id}
                        onClick={() => void act('decline-' + request.id, () => Api.declineFriendRequest(request.id))}
                      >
                        Decline
                      </Button>
                    </span>
                  </li>
                ))}
                {outgoing.map((request) => (
                  <li key={request.id} className="tb-list-row">
                    <span className="tb-list-main">
                      <span className="tb-list-title">{personName(request.to)}</span>
                      <span className="tb-list-sub">has not answered yet</span>
                    </span>
                    <Button
                      tone="quiet"
                      disabled={busy === 'cancel-' + request.id}
                      onClick={() => void act('cancel-' + request.id, () => Api.cancelFriendRequest(request.id))}
                    >
                      Cancel
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}
        </div>
      </section>
      <aside className="ui-card tb-friends-active" aria-label="Active now">
        <h2 className="ui-card-title">Active now</h2>
        <div className="ui-card-body">
          {friends === null ? <p className="tb-muted">Reading presence…</p> : active.length ? <ul className="tb-list">
            {active.map(person => <li className="tb-list-row" key={person.id}>
              <FriendFace person={person} />
              <span className="tb-list-main"><span className="tb-list-title">{personName(person)}</span>
                <span className="tb-list-sub">{person.statusText || PRESENCE[person.presence || 'online']}</span></span>
            </li>)}
          </ul> : <p className="tb-muted">No friends are sharing an active status right now.</p>}
        </div>
      </aside>

      {menu ? (
        <Menu
          x={menu.x}
          y={menu.y}
          returnFocus={menu.origin}
          onClose={() => setMenu(null)}
          label={personName(menu.person)}
          items={[
            { label: 'Message', icon: <Icon name="message" />, onSelect: () => void openConversation(menu.person) },
            {
              label: 'Copy username', icon: <Icon name="copy" />,
              onSelect: () => { void navigator.clipboard?.writeText(menu.person.username || ''); },
            },
            { separator: true },
            {
              label: 'Remove friend', icon: <Icon name="user-minus" />,
              danger: true,
              onSelect: () => setRemoving(menu.person),
            },
          ]}
        />
      ) : null}
      {removing ? <Dialog open title={'Remove ' + personName(removing) + '?'}
        description="This removes the friendship, not your message history."
        onClose={() => { if (!busy) setRemoving(null); }} actions={<>
          <Button tone="quiet" disabled={!!busy} onClick={() => setRemoving(null)}>Cancel</Button>
          <Button tone="danger" disabled={!!busy} onClick={async () => {
            const person = removing;
            await act('remove-' + person.id, async () => { await Api.removeFriend(person.id); setRemoving(null); },
              personName(person) + ' is no longer a friend.');
          }}>Remove friend</Button>
        </>}>
        {error ? <Notice tone="bad">{error}</Notice> : null}
      </Dialog> : null}
    </div>
  );
}
