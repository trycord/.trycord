import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../../platform/api';
import RelaySurface from './RelaySurface';
import { LandscapePrompt, useRelayTouch } from './RelayTouch';
import { Button, Notice } from '../../ui/primitives';
import RelayMapPicker from './RelayMapPicker';
import { defaultRelayMap } from './relayMaps';
import './relay-versus.css';
import './relay-practice.css';

type Team = 'ember' | 'frost';
type Lobby = {
  id: string; hostId: string; teamSize: number; mapId?: string; locked: boolean;
  players: Array<{ id: string; name: string; team: Team }>;
};
type State = { maxTeamSize: number; lobby: Lobby | null; viewerId: string; matchId?: string | null; physics?: 'lightweight' | 'enhanced' };
type Action = 'create' | 'join' | 'leave' | 'format' | 'map' | 'lock' | 'unlock' | 'start';
const RelayMatchView = lazy(()=>import('./RelayMatchView'));
const teams: Team[] = ['ember', 'frost'];

export default function RelayVersusLobby({ channelId, onClose, standalone=false }: { channelId: string; onClose: () => void; standalone?:boolean }) {
  const endpoint = '/api/voice/channels/' + encodeURIComponent(channelId) + '/relay';
  const [state, setState] = useState<State | null>(null);
  const [size, setSize] = useState(1);
  const [mapId,setMapId] = useState(defaultRelayMap.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [match, setMatch] = useState<string|null>(null);
  const ui=useRelayTouch();
  const pending = useRef<AbortController | null>(null);
  const exchange = useCallback(async (body?: Record<string, unknown>) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await request<State>(body ? 'POST' : 'GET', endpoint, {
        ...(body ? { body } : {}), signal: controller.signal, cache: 'no-store',
      });
      if (controller.signal.aborted) return;
      setState(result);
      setSize(result.lobby?.teamSize ?? 1);
      if(result.lobby?.mapId) setMapId(result.lobby.mapId);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'The lobby could not be updated.');
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [endpoint]);
  useEffect(() => {
    void exchange();
    return () => { pending.current?.abort(); pending.current = null; };
  }, [exchange]);

  const lobby = state?.lobby;
  const mine = lobby?.players.find(player => player.id === state?.viewerId);
  const host = !!mine && !!lobby && mine.id === lobby.hostId;
  const full = !!lobby && teams.every(team => lobby.players.filter(player => player.team === team).length === lobby.teamSize);
  const max = Math.min(5, Math.max(1, Math.floor(state?.maxTeamSize || 1)));
  function move(action: Action, selectedMap = mapId) {
    if (action !== 'create' && !lobby) return;
    void exchange({
      action,
      ...(action === 'map' || action === 'create' ? { mapId:selectedMap } : {}),
      ...(action !== 'create' && lobby ? { lobbyId: lobby.id } : {}),
      ...(action === 'create' || action === 'format' ? { teamSize: size } : {}),
    });
  }
  if(match && state) return <Suspense fallback={<RelaySurface standalone={standalone} title="Opening the match" onClose={()=>setMatch(null)}><p role="status">Loading the arena…</p></RelaySurface>}>
    <RelayMatchView standalone={standalone} channelId={channelId} matchId={match} viewerId={state.viewerId} onClose={()=>{setMatch(null);void exchange();}}/>
  </Suspense>;
  return <RelaySurface standalone={standalone} title="Relay Versus" onClose={onClose}
    description="Team Tag is the first mode. Relay Capture and more modes are coming soon.">
    <div className="tc-relay-lobby">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {!state && busy ? <p role="status">Reading the lobby…</p> : null}
      {lobby ? <>
        <p role="status">{lobby.teamSize} vs {lobby.teamSize} · {lobby.locked ? 'Locked' : 'Open'}</p>
        <div className="tc-relay-teams">{teams.map(team => {
          const players = lobby.players.filter(player => player.team === team);
          return <section key={team} data-team={team}>
            <h3>{team === 'ember' ? 'Ember' : 'Frost'} <span>{players.length}/{lobby.teamSize}</span></h3>
            {players.length ? <ul>
              {players.map(player => <li key={player.id}>{player.name}
                {player.id === lobby.hostId ? <span>Host</span> : null}
                {player.id === state?.viewerId ? <span>You</span> : null}
              </li>)}
            </ul> : <p>No players yet.</p>}
          </section>;
        })}</div>
      </> : state ? <p>No lobby in this channel yet.</p> : null}
      {state?.physics && !state.matchId ? <p className="tb-muted">Movement: {state.physics === 'enhanced' ? 'Enhanced physics' : 'Lightweight'}</p> : null}
      {state ? <RelayMapPicker value={lobby?.mapId??mapId} disabled={busy}
        onChange={!lobby ? setMapId : host && !lobby.locked ? id=>move('map',id) : undefined}/> : null}
      {state && (!lobby || host && !lobby.locked) ? <label className="tp-field">Players per team
        <select className="ui-input" value={size} disabled={busy} onChange={event => setSize(Number(event.currentTarget.value))}>
          {Array.from({ length: max }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1} vs {i + 1}</option>)}
        </select>
      </label> : null}
      <div className="tc-relay-lobby-actions">
        {state && !lobby ? <Button disabled={busy} onClick={() => move('create')}>Create lobby</Button> : null}
        {lobby && !mine ? <Button disabled={busy || lobby.locked || full} onClick={() => move('join')}>Join lobby</Button> : null}
        {host && lobby && !lobby.locked ? <>
          <Button tone="quiet" disabled={busy || size === lobby.teamSize} onClick={() => move('format')}>Save team size</Button>
          <Button disabled={busy || !full} onClick={() => move('lock')}>Lock teams</Button>
        </> : null}
        {host && lobby?.locked && !state?.matchId ? <>
          <Button tone="quiet" disabled={busy} onClick={() => move('unlock')}>Unlock teams</Button>
          {!ui.locked?<Button disabled={busy} onClick={()=>move('start')}>Start match</Button>:null}
        </> : null}
        {mine && state?.matchId && !ui.locked ? <Button onClick={()=>setMatch(state.matchId!)}>Enter match</Button>:null}
        {mine ? <Button tone="quiet" disabled={busy} onClick={() => move('leave')}>Leave lobby</Button> : null}
        <Button tone="quiet" disabled={busy} onClick={() => void exchange()}>Refresh lobby</Button>
      </div>
      {host && lobby && !lobby.locked && !full ? <p className="tb-muted">Fill both teams before locking them.</p> : null}
      {ui.locked?<LandscapePrompt/>:null}
      {mine ? <p className="tb-muted">Closing this window keeps your seat. Use Leave lobby to give it up.</p> : null}
    </div>
  </RelaySurface>;
}
