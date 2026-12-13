import { useEffect, useState, type FormEvent } from 'react';
import { Api, type DmInvitation, type FriendPerson, type PersonSummary } from '../../platform/api';
import { dmEvents, realtime } from '../../platform/legacy';
import { Button, ContextAction, Notice } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';

const personName = (person: PersonSummary) => person.displayName || person.username || 'Someone';
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';
type FriendList = { people: FriendPerson[] | null; error: string };

function useFriends(active: boolean): FriendList {
  const [list, setList] = useState<FriendList>({ people: null, error: '' });
  useEffect(() => {
    if (!active) return;
    let live = true;
    setList({ people: null, error: '' });
    Api.friends().then((people) => {
      if (live) setList({ people, error: '' });
    }).catch((failure: unknown) => {
      if (live) setList({ people: [], error: errorText(failure) });
    });
    return () => { live = false; };
  }, [active]);
  return list;
}

export function NewGroupDialog({ onCreated, onClose }: {
  onCreated: (id: string) => void; onClose: () => void;
}) {
  const { people, error: fetchError } = useFriends(true);
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy || !name.trim() || !chosen.length) return;
    setBusy(true);
    setError('');
    try {
      const row = await Api.createDmGroup(name.trim(), chosen);
      onCreated(row.id);
    } catch (failure) {
      setError(errorText(failure));
    } finally { setBusy(false); }
  }

  return <Dialog open title="New group" onClose={onClose}>
    <form className="tb-stack" onSubmit={(event) => void create(event)}>
      <label className="tb-inline-field">Group name
        <input className="ui-input" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      {error || fetchError ? <Notice tone="bad">{error || fetchError}</Notice> : null}
      {people === null ? <p role="status">Reading your friends…</p>
        : people.length === 0 ? <p className="tb-muted">Add a friend before starting a group.</p>
        : <fieldset className="tb-stack"><legend>Choose friends to add</legend>
          {people.map((friend) => <label key={friend.id}>
            <input type="checkbox" checked={chosen.includes(friend.id)}
              disabled={busy || (chosen.length >= 11 && !chosen.includes(friend.id))}
              onChange={(event) => setChosen((previous) => event.target.checked
                ? [...previous, friend.id] : previous.filter((id) => id !== friend.id))} />
            {' '}{personName(friend)}
          </label>)}
        </fieldset>}
      <Button type="submit" disabled={busy || !name.trim() || !chosen.length}>
        {busy ? 'Creating…' : 'Create group'}
      </Button>
    </form>
  </Dialog>;
}

export function GroupInvitations({ conversationId, members, onMembersChanged }: {
  conversationId: string; members: PersonSummary[]; onMembersChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { people, error: fetchError } = useFriends(open);
  const [pending, setPending] = useState<DmInvitation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const taken = new Set(members.map((person) => person.id));
  const candidates = people?.filter((person) => !taken.has(person.id));

  useEffect(() => realtime.on(dmEvents.invite, (event) => {
    const { invite } = event as { invite?: DmInvitation };
    if (invite?.conversationId !== conversationId || invite.status === 'pending') return;
    setPending((rows) => rows.filter((entry) => entry.id !== invite.id));
  }), [conversationId]);

  async function write(person: FriendPerson, existing?: DmInvitation) {
    if (busy) return;
    setBusy(true);
    setError('');
    setAnnouncement('');
    try {
      if (existing) {
        await Api.cancelDmGroupInvite(conversationId, existing.id);
        setPending((rows) => rows.filter((entry) => entry.id !== existing.id));
        setAnnouncement('Invitation cancelled.');
      } else {
        const sent = await Api.inviteDmGroup(conversationId, person.id);
        setPending((rows) => [...rows, sent]);
        setAnnouncement('Invitation sent to ' + personName(person) + '.');
      }
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  async function addDirectly(person: FriendPerson) {
    if (busy) return;
    setBusy(true);
    setError('');
    setAnnouncement('');
    try {
      await Api.addDmGroupMember(conversationId, person.id);
      onMembersChanged();
      setAnnouncement(personName(person) + ' joined the group.');
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  return <>
    <ContextAction icon="user-plus" label="Invite" onClick={() => setOpen(true)} />
    {open ? <Dialog open title="Invite to group" onClose={() => setOpen(false)}>
      {error || fetchError ? <Notice tone="bad">{error || fetchError}</Notice> : null}
      {announcement ? <p role="status">{announcement}</p> : null}
      {candidates === undefined ? <p role="status">Reading your friends…</p>
        : candidates.length === 0 ? <p className="tb-muted">There are no friends outside this group to invite.</p>
        : <ul className="tb-list">
          {candidates.map((person) => {
            const outgoing = pending.find((invite) => invite.inviteeId === person.id);
            return <li className="tb-list-row" key={person.id}>
              <span className="tb-list-main">{personName(person)}</span>
              <Button tone="quiet" disabled={busy} onClick={() => void write(person, outgoing)}>
                {outgoing ? 'Cancel invitation' : 'Send invitation'}
              </Button>
              {!outgoing ? <Button tone="quiet" disabled={busy} onClick={() => void addDirectly(person)}>Add directly</Button> : null}
            </li>;
          })}
        </ul>}
    </Dialog> : null}
  </>;
}
