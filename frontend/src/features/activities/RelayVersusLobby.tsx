import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../../platform/api';
import type { RelaySeat } from './relayMenuTypes';
import { LandscapePrompt, useRelayTouch } from './RelayTouch';
import { Button, Notice } from '../../ui/primitives';
import RelayMapPicker from './RelayMapPicker';
import { defaultRelayMap, legacyRelayMapIds } from './relayMaps';
import './relay-versus.css';
import './relay-practice.css';

type Team = 'ember' | 'frost';
const difficulties = {
  recruit: 'Recruit', regular: 'Regular', veteran: 'Veteran',
  elite: 'Elite', master: 'Master', adaptive: 'Adaptive',
} as const;
type BotDifficulty = keyof typeof difficulties;
type TeamTagRules = {durationSeconds:number;scoreLimit:number};
type Lobby = {
  id: string; hostId: string; teamSize: number; mapId?: string; locked: boolean; elevated?: boolean; withBots?:boolean; botDifficulty?:BotDifficulty; teamTagRules?:TeamTagRules;
  players: Array<{ id: string; name: string; team: Team }>;
};
type State = { allowRounds?:boolean; allowBots?:boolean; botDifficulties?:string[]; mapIds?: string[]; teamTagRuleOptions?:{durationSeconds:number[];scoreLimit:number[]}; maxTeamSize: number; lobby: Lobby | null; viewerId: string; matchId?: string | null; physics?: 'lightweight' | 'enhanced' };
type Action = 'create' | 'join' | 'leave' | 'format' | 'map' | 'rules' | 'lock' | 'unlock' | 'start';
const teams: Team[] = ['ember', 'frost'];

export default function RelayVersusLobby({ channelId, onClose, onEnter }: { channelId: string; onClose: () => void; onEnter?:(seat:RelaySeat)=>void }) {
  const endpoint = '/api/voice/channels/' + encodeURIComponent(channelId) + '/relay';
  const [state, setState] = useState<State | null>(null);
  const [size, setSize] = useState(1);
  const [mapId,setMapId] = useState(defaultRelayMap.id);
  const [botDifficulty,setBotDifficulty]=useState<BotDifficulty>('regular');
  const [ruleDraft,setRuleDraft]=useState<TeamTagRules>({durationSeconds:90,scoreLimit:12});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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
      if(result.lobby?.teamTagRules)setRuleDraft(result.lobby.teamTagRules);
      if(result.lobby?.botDifficulty) setBotDifficulty(result.lobby.botDifficulty);
      if(result.lobby?.mapId) setMapId(result.lobby.mapId);
      else {
        const allowedMaps:readonly string[]=result.mapIds??legacyRelayMapIds;
        setMapId(selected=>allowedMaps.includes(selected) ? selected : defaultRelayMap.id);
      }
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
  const visibleDifficulties=Object.entries(difficulties).filter(([id])=>state?.botDifficulties?.includes(id));
  const selectedBotDifficulty=visibleDifficulties.some(([id])=>id===botDifficulty)?botDifficulty:visibleDifficulties[0]?.[0];
  const hasRuleEdits=!!lobby?.teamTagRules&&(lobby.teamTagRules.durationSeconds!==ruleDraft.durationSeconds||lobby.teamTagRules.scoreLimit!==ruleDraft.scoreLimit);
  const reservedBots=lobby?.withBots?lobby.teamSize*2-lobby.players.length:0;
  const max = Math.min(5, Math.max(1, Math.floor(state?.maxTeamSize || 1)));
  function move(action: Action, selectedMap = mapId, withBots=false, mode?:'rounds') {
    if (action !== 'create' && !lobby) return;
    void exchange({
      action, mode,
      ...(['create','join','start'].includes(action) ? { terrainVersion: 1 } : {}),
      ...(action === 'lock' && withBots ? { withBots:true, ...(selectedBotDifficulty ? {botDifficulty:selectedBotDifficulty} : {}) } : {}),
      ...(action === 'map' || action === 'create' ? { mapId:selectedMap } : {}),
      ...(action === 'rules' ? {teamTagRules:ruleDraft} : {}),
      ...(action !== 'create' && lobby ? { lobbyId: lobby.id } : {}),
      ...(action === 'create' || action === 'format' ? { teamSize: size } : {}),
    });
  }
  return <section data-relay-input className="tc-relay-lobby" aria-label="Relay Versus">
      <button type="button" className="tc-game-menu-action" data-relay-menu-back onClick={onClose}>Back to Relay menu</button>
      <p className="tb-muted">Team Tag is the first mode. Relay Capture and more modes are coming soon.</p>
      {state?.allowRounds?<p className="tb-muted">Round Tag: buy gear before each round and stay out until the next round when eliminated.</p>:null}
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {!state && busy ? <p role="status">Reading the lobby…</p> : null}
      {lobby ? <>
        <header className="tc-relay-lobby-brief">
          <div><h3>Team Tag</h3><p>{lobby.teamSize} vs {lobby.teamSize} · {reservedBots?
            `${lobby.players.length} ${lobby.players.length===1?'player':'players'} + ${reservedBots} ${reservedBots===1?'bot':'bots'}`:
            `${lobby.players.length}/${lobby.teamSize*2} seats filled`}</p></div>
          <p role="status" className="tc-relay-lobby-state" data-locked={lobby.locked}>
            {state?.matchId ? 'Match in progress' : lobby.locked ? lobby.withBots?'Teams locked with bots':'Teams locked' : full ? 'Ready to lock' : 'Waiting for players'}
          </p>
        </header>
        {lobby.teamTagRules && <p className="tb-muted">Team Tag: first to {lobby.teamTagRules.scoreLimit} · {lobby.teamTagRules.durationSeconds}s limit</p>}
        {lobby.withBots && lobby.botDifficulty && <p className="tb-muted">Bot difficulty: {difficulties[lobby.botDifficulty]}</p>}
        <div className="tc-relay-teams">{teams.map(team => {
          const players = lobby.players.filter(player => player.team === team);
          return <section key={team} data-team={team}>
            <h3>{team === 'ember' ? 'Ember' : 'Frost'} <span>{lobby.withBots?lobby.teamSize:players.length}/{lobby.teamSize}</span></h3>
            <ul aria-label={(team === 'ember' ? 'Ember' : 'Frost') + ' roster'}>
              {players.map(player => <li key={player.id}>
                <strong>{player.name}</strong>
                <span className="tc-relay-seat-label">
                  {player.id === lobby.hostId ? <span>Host</span> : null}
                  {player.id === state?.viewerId ? <span>You</span> : null}
                </span>
              </li>)}
              {Array.from({ length: Math.max(0, lobby.teamSize - players.length) }, (_, index) =>
                <li key={'empty-' + index} className="tc-relay-seat-empty"><span>{lobby.withBots?'Training bot':'Open seat'}</span></li>)}
            </ul>
          </section>;
        })}</div>
        {!host && !state?.matchId ? <p className="tb-muted">{lobby.locked
          ? 'The host can start the match now.' : full ? 'The host can lock both teams now.' : 'The host chooses when to lock the teams.'}</p> : null}
      </> : state ? <p>No lobby in this channel yet.</p> : null}
      {state?.physics && !state.matchId ? <p className="tb-muted">Movement: {state.physics === 'enhanced' ? 'Enhanced physics' : 'Lightweight'}</p> : null}
      {state ? <section className="tc-relay-lobby-arena" aria-label="Arena preparation">
        <h3>Arena</h3>
        {lobby?.mapId === 'signal-ring' && lobby.elevated === true ? <p className="tb-muted">Elevated terrain enabled</p> : null}
        <RelayMapPicker value={lobby?.mapId??mapId} disabled={busy} mapIds={state.mapIds??legacyRelayMapIds}
          onChange={!lobby ? setMapId : host && !lobby.locked ? id=>move('map',id) : undefined}/>
      </section> : null}
      {state && (!lobby || host && !lobby.locked) ? <label className="tp-field">Players per team
        <select className="ui-input" value={size} disabled={busy} onChange={event => setSize(Number(event.currentTarget.value))}>
          {Array.from({ length: max }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1} vs {i + 1}</option>)}
        </select>
      </label> : null}
      {host && lobby && !lobby.locked && state?.teamTagRuleOptions ? <fieldset className="tc-relay-lobby-rules">
        <legend>Team Tag rules</legend>
        <label className="tp-field">Time limit
          <select className="ui-input" value={ruleDraft.durationSeconds} disabled={busy}
            onChange={event=>{const durationSeconds=Number(event.currentTarget.value);setRuleDraft(previous=>({...previous,durationSeconds}));}}>
            {state.teamTagRuleOptions.durationSeconds.map(seconds=><option key={seconds} value={seconds}>{seconds} seconds</option>)}
          </select>
        </label>
        <label className="tp-field">Score limit
          <select className="ui-input" value={ruleDraft.scoreLimit} disabled={busy}
            onChange={event=>{const scoreLimit=Number(event.currentTarget.value);setRuleDraft(previous=>({...previous,scoreLimit}));}}>
            {state.teamTagRuleOptions.scoreLimit.map(score=><option key={score} value={score}>{score} tags</option>)}
          </select>
        </label>
        <Button tone="quiet" disabled={busy||!hasRuleEdits}
          onClick={()=>move('rules')}>Save Team Tag rules</Button>
      </fieldset>:null}
      {host && lobby && !lobby.locked && !full && state?.allowBots && selectedBotDifficulty ? <label className="tp-field">Bot difficulty
        <select className="ui-input" value={selectedBotDifficulty} disabled={busy}
          onChange={event => setBotDifficulty(event.currentTarget.value as BotDifficulty)}
          aria-describedby="tc-relay-bot-difficulty-note">
          {visibleDifficulties.map(([id,label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <span className="tb-muted" id="tc-relay-bot-difficulty-note">{selectedBotDifficulty === 'adaptive'
          ? 'Starts at Regular and adjusts gradually to the opposing human players.'
          : 'Changes reaction and awareness, not damage or integrity.'}</span>
      </label> : null}
      <div className="tc-relay-lobby-actions">
        {state && !lobby ? <Button disabled={busy} onClick={() => move('create')}>Create lobby</Button> : null}
        {lobby && !mine ? <Button disabled={busy || lobby.locked || full} onClick={() => move('join')}>Join lobby</Button> : null}
        {host && lobby && !lobby.locked ? <>
          <Button tone="quiet" disabled={busy || size === lobby.teamSize} onClick={() => move('format')}>Save team size</Button>
          {state?.allowBots&&!full?<Button disabled={busy || hasRuleEdits} onClick={()=>move('lock',mapId,true)}>Fill with bots and lock</Button>:<Button disabled={busy || !full} onClick={() => move('lock')}>Lock teams</Button>}
        </> : null}
        {host && lobby?.locked && !state?.matchId ? <>
          <Button tone="quiet" disabled={busy} onClick={() => move('unlock')}>Unlock teams</Button>
          {!ui.locked?<Button disabled={busy || (lobby.withBots===true && state?.allowBots!==true)} onClick={()=>move('start')}>Start match</Button>:null}
          {!ui.locked&&state?.allowRounds&&full&&!lobby.withBots?<Button disabled={busy} onClick={()=>move('start',mapId,false,'rounds')}>Start Round Tag</Button>:null}
        </> : null}
        {mine && state?.matchId && !ui.locked && onEnter ? <Button onClick={()=>onEnter({channelId,matchId:state.matchId!,viewerId:state.viewerId})}>Enter match</Button>:null}
        {mine ? <Button tone="quiet" disabled={busy} onClick={() => move('leave')}>Leave lobby</Button> : null}
        <Button tone="quiet" disabled={busy} onClick={() => void exchange()}>Refresh lobby</Button>
      </div>
      {host && lobby && !lobby.locked && !full && !state?.allowBots ? <p className="tb-muted">Fill both teams before locking them.</p> : null}
      {host && lobby?.withBots && !state?.allowBots && !state?.matchId ? <p className="tb-muted">Training bots were disabled. Unlock teams to change the roster.</p> : null}
      {ui.locked?<LandscapePrompt/>:null}
      {mine ? <p className="tb-muted">Closing this window keeps your seat. Use Leave lobby to give it up.</p> : null}
  </section>;
}
