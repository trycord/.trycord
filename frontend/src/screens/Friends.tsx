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
import { navigate } from '../platform/router';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function personName(person?: FriendPerson | null): string {
  return (person && (person.displayName || person.username)) || 'Someone';
}

export function Friends() {
  const [friends, setFriends] = useState<FriendPerson[] | null>(null);
  const [requests, setRequests] = useState<FriendRequests>({});
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [tab, setTab] = useState<'all' | 'pending'>('all');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FriendPerson[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; person: FriendPerson } | null>(null);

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

  useEffect(() => { void load(); }, []);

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

  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">People</p>
          <h1 className="tb-title">Friends</h1>
          <p className="tb-lede">The people you talk to, and the ones asking to.</p>
        </div>
      </header>

      {error ? <Notice tone="bad">{error}</Notice> : null}
      {note ? <Notice tone="good">{note}</Notice> : null}

      <form className="tb-form" onSubmit={(event) => void search(event)}>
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
      </form>

      {results ? (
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

      <div className="tb-tabs" role="tablist" aria-label="Friends views">
        <button
          type="button" role="tab" aria-selected={tab === 'all'}
          className={'tb-tab' + (tab === 'all' ? ' is-current' : '')}
          onClick={() => setTab('all')}
        >
          All friends{friends ? ' · ' + friends.length : ''}
        </button>
        <button
          type="button" role="tab" aria-selected={tab === 'pending'}
          className={'tb-tab' + (tab === 'pending' ? ' is-current' : '')}
          onClick={() => setTab('pending')}
        >
          Pending{pendingCount ? ' · ' + pendingCount : ''}
        </button>
      </div>

      {tab === 'all' ? (
        <section className="ui-card">
          <h2 className="ui-card-title">Your friends</h2>
          <div className="ui-card-body">
            {friends === null ? <p className="tb-muted" role="status">Reading your friends…</p>
              : friends.length === 0 ? <p className="tb-muted">No friends yet. Search for somebody above.</p>
                : (
                  <ul className="tb-list">
                    {friends.map((person) => (
                      <li
                        key={person.id}
                        className="tb-list-row"
                        onContextMenu={(event) => {
                          event.preventDefault();
                          setMenu({ x: event.clientX, y: event.clientY, person });
                        }}
                      >
                        <span className="tb-list-main">
                          <span className="tb-list-title">{personName(person)}</span>
                          <span className="tb-list-sub">
                            @{person.username || ''}{person.presence ? ' · ' + person.presence : ''}
                          </span>
                        </span>
                        <span className="tb-inline">
                          <Button
                            tone="quiet"
                            disabled={busy === 'dm-' + person.id}
                            onClick={() => void openConversation(person)}
                          >
                            Message
                          </Button>
                          <Button
                            tone="danger"
                            disabled={busy === 'remove-' + person.id}
                            onClick={() => void act('remove-' + person.id,
                              () => Api.removeFriend(person.id),
                              personName(person) + ' is no longer a friend.')}
                          >
                            Remove
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
          </div>
        </section>
      ) : (
        <section className="ui-card">
          <h2 className="ui-card-title">Waiting</h2>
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
      )}

      {menu ? (
        <Menu
          x={menu.x}
          y={menu.y}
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
              onSelect: () => void act('remove-' + menu.person.id,
                () => Api.removeFriend(menu.person.id),
                personName(menu.person) + ' is no longer a friend.'),
            },
          ]}
        />
      ) : null}
    </main>
  );
}
