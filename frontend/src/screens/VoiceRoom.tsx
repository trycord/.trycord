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
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { VoiceDevices, VoiceScreens } from './VoiceMedia';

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

export function VoiceRoom({ serverId, channelId, channelName, meId, canDisconnect = false }: {
  serverId: string;
  channelId: string;
  channelName: string;
  meId?: string;
  canDisconnect?: boolean;
}) {
  const seat = useSeat();
  const [people, setPeople] = useState<VoiceParticipant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mediaPending, setMediaPending] = useState(false);
  const [target, setTarget] = useState<VoiceParticipant | null>(null);
  const [moderating, setModerating] = useState(false);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  const inRoom = seat.joined && String(seat.channel?.id || '') === String(channelId);
  const inAnotherRoom = seat.joined && !inRoom;

  useEffect(() => {
    let live = true;
    const load = () => {
      Api.voiceParticipants(channelId)
        .then((rows) => { if (live) { setPeople(Array.isArray(rows) ? rows : []); setRoomError(null); } })
        .catch((e: unknown) => { if (live) setRoomError(message(e)); });
    };
    load();
    const timer = setInterval(load, 5000);
    return () => { live = false; clearInterval(timer); };
  }, [channelId, inRoom]);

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
    setError(null);
    try { await voiceSession.leave(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }

  async function runMedia(work: () => Promise<unknown>) {
    if (busy || mediaPending) return;
    setMediaPending(true);
    setError(null);
    try { await work(); } catch (e) { setError(message(e)); } finally { setMediaPending(false); }
  }

  async function disconnectTarget() {
    const id = target?.userId;
    if (!canDisconnect || !meId || !id || id === meId || moderating) return;
    setModerating(true);
    setModerationError(null);
    try {
      const result = await Api.disconnectVoiceParticipant(channelId, id);
      if (!result.disconnected) throw new Error('The server did not disconnect this participant.');
      setPeople(list => list?.filter(person => person.userId !== id) ?? null);
      setTarget(null);
    } catch (e) {
      setModerationError(message(e));
    } finally {
      setModerating(false);
    }
  }

  const connectionWord = voiceStates[seat.connection] || seat.connection;

  return (
    <div className="tb-stack">
      <Card title="In this room">
        {roomError ? <Notice tone="bad">{roomError}</Notice> : null}
        {people === null && roomError ? null : people === null ? (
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
                    {(inRoom && seat.participants.find(peer => String(peer.userId) === String(person.userId || person.id))?.speaking)
                      ? 'Speaking' : person.muted ? 'Muted' : 'In room'}{person.deafened ? ' · not hearing' : ''}
                  </span>
                </span>
                {canDisconnect && meId && person.userId && person.userId !== meId
                  ? <Button tone="quiet" className="tb-voice-disconnect" aria-label={'Disconnect ' + personName(person)}
                    onClick={() => { setModerationError(null); setTarget(person); }}>Disconnect</Button> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Your seat">
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <p className="tb-muted" role="status">
          {inRoom ? connectionWord : inAnotherRoom ? 'Connected to ' + (seat.channel?.name || 'another room') : 'Not in the room'}
          {inRoom && seat.listenOnly ? ' · listening only' : ''}
        </p>
        {seat.note ? <Notice tone="info">{seat.note}</Notice> : null}
        <div className="tb-inline">
          {inRoom ? (
            <>
              <Button tone="quiet" disabled={busy || seat.listenOnly} aria-pressed={seat.muted} onClick={() => voiceSession.setMuted(!seat.muted)}>
                {seat.muted ? 'Unmute' : 'Mute'}
              </Button>
              <Button tone="quiet" disabled={busy} aria-pressed={seat.deafened} onClick={() => voiceSession.setDeafened(!seat.deafened)}>
                {seat.deafened ? 'Hear again' : 'Deafen'}
              </Button>
              {seat.sharing ? <Button tone="quiet" disabled={mediaPending} onClick={() => void runMedia(() => voiceSession.stopScreenShare())}>Stop sharing</Button> : null}
              <Button tone="danger" disabled={busy} onClick={() => void leave()}>
                {busy ? 'Leaving…' : 'Leave'}
              </Button>
            </>
          ) : inAnotherRoom ? (
            <Button tone="quiet" disabled={busy} onClick={() => void leave()}>Disconnect from other room</Button>
          ) : (
            <Button disabled={busy} onClick={() => void join()}>
              {busy ? 'Joining…' : 'Join the room'}
            </Button>
          )}
        </div>
      </Card>
      {target ? <Dialog open title={'Disconnect ' + personName(target) + '?'}
        description="This ends the participant’s current voice session. It does not ban them from returning."
        onClose={() => { if (!moderating) setTarget(null); }}>
        {moderationError ? <Notice tone="bad">{moderationError}</Notice> : null}
        <div className="tb-inline">
          <Button tone="quiet" disabled={moderating} onClick={() => setTarget(null)}>Cancel</Button>
          <Button tone="danger" disabled={moderating || !canDisconnect}
            onClick={() => void disconnectTarget()}>{moderating ? 'Disconnecting…' : 'Disconnect participant'}</Button>
        </div>
      </Dialog> : null}
      {inRoom ? <>
        <VoiceDevices seat={seat} run={work => void runMedia(work)} pending={busy || mediaPending} />
        <VoiceScreens seat={seat} />
      </> : null}
    </div>
  );
}
