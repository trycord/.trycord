// A voice channel, rebuilt from zero on the established voice session.
//
// The roster is the server's (GET /api/voice/channels/:id/participants); the
// seat is the product's own mesh session, bridged unchanged. Join, mute,
// deafen and leave are the real calls - if the instance cannot reach its
// relay, the session's own note says so rather than this screen pretending a
// call is live.

import { useEffect, useReducer, useState } from 'react';

import { Api, type VoiceParticipant } from '../platform/api';
import { voiceSession, voiceStates, type VoiceSeat } from '../platform/legacy';
import { Button, Card, Notice } from '../ui/primitives';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

// The session's state object is mutated in place and announced through its
// subscribers; a version counter turns those announcements into renders.
function useSeat(): VoiceSeat {
  const [, bump] = useReducer((version: number) => version + 1, 0);
  useEffect(() => voiceSession.subscribe(bump), []);
  return voiceSession.current();
}

function personName(person: VoiceParticipant): string {
  return person.displayName || person.username || 'A member';
}

export function VoiceRoom({ serverId, channelId, channelName, meId }: {
  serverId: string;
  channelId: string;
  channelName: string;
  meId?: string;
}) {
  const seat = useSeat();
  const [people, setPeople] = useState<VoiceParticipant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const inRoom = seat.joined && String(seat.channel?.id || '') === String(channelId);

  useEffect(() => {
    let live = true;
    const load = () => {
      Api.voiceParticipants(channelId)
        .then((rows) => { if (live) setPeople(Array.isArray(rows) ? rows : []); })
        .catch((e: unknown) => { if (live) setError(message(e)); });
    };
    load();
    const timer = setInterval(load, 5000);
    return () => { live = false; clearInterval(timer); };
  }, [channelId]);

  async function join(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      if (meId) voiceSession.setLocalUserId(meId);
      await voiceSession.join({ id: channelId, name: channelName, serverId, type: 'voice' });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function leave(): Promise<void> {
    setBusy(true);
    try { await voiceSession.leave(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }

  const connectionWord = voiceStates[seat.connection] || seat.connection;

  return (
    <div className="tb-stack">
      <Card title="In this room">
        {error ? <Notice tone="bad">{error}</Notice> : null}
        {people === null ? (
          <p className="tb-muted" role="status">Reading the room…</p>
        ) : people.length === 0 ? (
          <p className="tb-muted">Nobody is in here right now. Join and they will see you.</p>
        ) : (
          <ul className="tb-list">
            {people.map((person) => (
              <li key={person.id || person.userId} className="tb-member">
                {person.avatarUrl
                  ? <img className="tb-member-face" src={person.avatarUrl} alt="" width="26" height="26" loading="lazy" />
                  : <span className="tb-member-face tb-member-face--fallback" aria-hidden="true">{personName(person).slice(0, 1).toUpperCase()}</span>}
                <span className="tb-member-main">
                  <span className="tb-member-name">{personName(person)}</span>
                  <span className="tb-member-sub">
                    {person.muted ? 'Muted' : 'Can speak'}{person.deafened ? ' · not hearing' : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Your seat">
        <p className="tb-muted" role="status">
          {inRoom ? connectionWord : 'Not in the room'}
          {seat.listenOnly ? ' · listening only' : ''}
        </p>
        {seat.note ? <Notice tone="info">{seat.note}</Notice> : null}
        <div className="tb-inline">
          {inRoom ? (
            <>
              <Button tone="quiet" onClick={() => voiceSession.setMuted(!seat.muted)}>
                {seat.muted ? 'Unmute' : 'Mute'}
              </Button>
              <Button tone="quiet" onClick={() => voiceSession.setDeafened(!seat.deafened)}>
                {seat.deafened ? 'Hear again' : 'Deafen'}
              </Button>
              <Button tone="danger" disabled={busy} onClick={() => void leave()}>
                {busy ? 'Leaving…' : 'Leave'}
              </Button>
            </>
          ) : (
            <Button disabled={busy} onClick={() => void join()}>
              {busy ? 'Joining…' : 'Join the room'}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
