// The shared voice session reports the actual relay and call state.

import { useEffect, useReducer, useRef, useState } from 'react';

import { Api, type VoiceParticipant } from '../platform/api';
import { mediaUrl, voiceSession, voiceStates, type VoiceSeat } from '../platform/legacy';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { VoiceDevices, SharedScreen } from './VoiceMedia';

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

function participantStatus(person: VoiceParticipant, seat: VoiceSeat | null, meId?: string): string {
  const id = String(person.userId || person.id || '');
  const ownSeat = seat && id && id === String(meId || '') ? seat : null;
  const peer = id ? seat?.participants.find(row => String(row.userId) === id) : undefined;
  const mic = ownSeat?.listenOnly ? 'Listening only'
    : (ownSeat ? ownSeat.muted : person.muted || peer?.muted) ? 'Muted'
    : peer?.speaking ? 'Speaking' : 'In room';
  return mic + ((ownSeat ? ownSeat.deafened : person.deafened) ? ' · Audio off' : '');
}

function VoiceAvatar({ person }: { person: VoiceParticipant }) {
  const path = person.avatarUrl;
  const [avatar, setAvatar] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    if (!path) return;
    let active = true;
    void mediaUrl(path).then(url => {
      if (active && url) setAvatar({ path, url });
    }).catch(() => {});
    return () => { active = false; };
  }, [path]);
  return <span className="tb-call-person-avatar" aria-hidden="true">
    {avatar && path === avatar.path
      ? <img src={avatar.url} alt="" width="58" height="58" loading="lazy" onError={() => setAvatar(null)} />
      : Array.from(personName(person))[0]?.toUpperCase()}
  </span>;
}

export function VoiceRoom({ serverId, channelId, channelName, meId, canDisconnect = false, canStream = false }: {
  serverId: string;
  channelId: string;
  channelName: string;
  meId?: string;
  canDisconnect?: boolean;
  canStream?: boolean;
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
  const [rosterRevision, refreshRoster] = useReducer((current: number) => current + 1, 0);
  const rosterEpoch = useRef(0);

  const inRoom = seat.joined && String(seat.channel?.id || '') === String(channelId);
  const inAnotherRoom = seat.joined && !inRoom;
  const [shareEnabled, setShareEnabled] = useState(false);
  useEffect(() => {
    if (!inRoom || !canStream || seat.provider !== 'mesh') {
      setShareEnabled(false);
      return;
    }
    let current = true;
    void voiceSession.capabilities().then(flags => {
      if (current) setShareEnabled(flags?.screenSharing === true && voiceSession.canShareScreen());
    }).catch(() => { if (current) setShareEnabled(false); });
    return () => { current = false; };
  }, [inRoom, canStream, seat.provider, channelId]);

  const screens = inRoom ? Object.entries(seat.sharedScreens).flatMap(([ownerId, stream]) => {
    const owner = people?.find(person => String(person.userId) === ownerId);
    const peer = seat.participants.find(person => String(person.userId) === ownerId);
    const name = (owner ? personName(owner) : (peer?.displayName || peer?.username)) || '';
    return [{ id: 'peer:' + ownerId, stream, label: name ? 'Screen shared by ' + name : 'Shared screen' }];
  }) : [];
  if (inRoom && seat.sharing && seat.shareStream) screens.unshift({ id: 'local', stream: seat.shareStream, label: 'Your screen' });
  const [focusedScreen, setFocusedScreen] = useState<string | null>(null);
  const expanded = screens.find(screen => screen.id === focusedScreen);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const epoch = ++rosterEpoch.current;
    const current = () => live && epoch === rosterEpoch.current;
    const load = async () => {
      try {
        const rows = await Api.voiceParticipants(channelId);
        if (!Array.isArray(rows)) throw new Error('The server did not return a participant list.');
        if (current()) { setPeople(rows); setRoomError(null); }
      } catch (e) {
        if (current()) setRoomError(message(e));
      } finally {
        if (current()) timer = setTimeout(() => void load(), 5000);
      }
    };
    void load();
    return () => { live = false; clearTimeout(timer); };
  }, [channelId, inRoom, rosterRevision]);

  function retryRoster() {
    rosterEpoch.current++;
    refreshRoster();
  }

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
      retryRoster();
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
    <div className="tb-stack tb-voice-room">
      <Card title="Your voice session">
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <p className="tb-muted" role="status">
          {inRoom ? connectionWord : inAnotherRoom ? 'Connected to ' + (seat.channel?.name || 'another room') : 'Not in the room'}
          {inRoom && seat.listenOnly ? ' · listening only' : ''}
        </p>
        {seat.note ? <Notice tone="info">{seat.note}</Notice> : null}
        <div className="tb-voice-actions">
          {inRoom ? (
            <>
              <Button tone="quiet" disabled={busy || seat.listenOnly} aria-pressed={seat.muted} onClick={() => voiceSession.setMuted(!seat.muted)}>
                Mute microphone
              </Button>
              <Button tone="quiet" disabled={busy} aria-pressed={seat.deafened} onClick={() => voiceSession.setDeafened(!seat.deafened)}>
                Turn off room audio
              </Button>
              {seat.sharing ? <Button tone="quiet" disabled={mediaPending} onClick={() => void runMedia(() => voiceSession.stopScreenShare())}>Stop sharing</Button>
                : shareEnabled ? <Button tone="quiet" disabled={mediaPending} onClick={() => void runMedia(() => voiceSession.startScreenShare())}>Share screen</Button> : null}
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
      <Card title="Call stage">
        {screens.length ? <ul role="list" aria-label="Shared screens" className={'tb-call-screen-grid' + (expanded ? ' has-focus' : '')}>
          {(expanded ? [expanded] : screens).map(screen => <li key={screen.id} className="tb-call-screen-tile">
            <SharedScreen stream={screen.stream} label={screen.label} badge />
            <Button tone="quiet" className="tb-call-focus" aria-pressed={expanded?.id === screen.id}
              onClick={() => setFocusedScreen(expanded ? null : screen.id)}>
              {expanded ? 'Back to gallery' : 'Focus screen'}
            </Button>
          </li>)}
        </ul> : null}
        {roomError ? <div className="tb-stack">
          <Notice tone="bad">{people !== null ? 'Showing the last available roster. ' : ''}{roomError}</Notice>
          <div><Button tone="quiet" onClick={retryRoster}>Retry room roster</Button></div>
        </div> : null}
        {people === null && roomError ? null : people === null ? (
          <p className="tb-muted" role="status">Reading the room…</p>
        ) : people.length === 0 && !roomError ? (
          <p className="tb-muted">Nobody is in here right now. Join and they will see you.</p>
        ) : (
          <ul role="list" className={'tb-call-people-grid' + (screens.length ? ' beside-shares' : '')} aria-label="Voice participants">
            {people.map((person) => {
              const status = participantStatus(person, inRoom ? seat : null, meId);
              return <li key={person.id || person.userId} className="tb-call-person-tile"
                data-speaking={status === 'Speaking'}>
                <VoiceAvatar person={person} />
                <div className="tb-call-person-meta">
                  <strong title={personName(person)}>{personName(person)}</strong>
                  <span>{status}</span>
                </div>
                {canDisconnect && meId && person.userId && person.userId !== meId
                  ? <Button tone="quiet" className="tb-voice-disconnect" aria-label={'Disconnect ' + personName(person)}
                    onClick={() => { setModerationError(null); setTarget(person); }}>Disconnect</Button> : null}
              </li>;
            })}
          </ul>
        )}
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
      </> : null}
    </div>
  );
}
