import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../../platform/api';
import { Button, Notice } from '../../ui/primitives';
import RelaySurface from './RelaySurface';
import { LandscapePrompt, useRelayTouch } from './RelayTouch';

const Match=lazy(()=>import('./RelayMatchView'));
type Seat={
  viewerId:string;queued:boolean;room:string|null;matchId:string|null;
  botFallback?:boolean;opponentKind?:'human'|'bot';
};
export default function RelayQuickPlay({onClose}:{onClose:()=>void}){
  const ui=useRelayTouch();
  const [seat,setSeat]=useState<Seat|null>(null);
  const [entered,setEntered]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const pending=useRef<AbortController|null>(null);
  const send=useCallback(async(action:'join'|'status'|'leave')=>{
    if(pending.current)return false;
    const controller=new AbortController();pending.current=controller;setBusy(true);
    try{
      const answer=await request<Seat>('POST','/api/voice/relay/quick-play',{
        body:{action},signal:controller.signal,timeoutMs:5000,cache:'no-store',
      });
      if(controller.signal.aborted)return false;
      setSeat(answer);setError('');return true;
    } catch (e) {
      if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Could not update Quick Play.');
      return false;
    } finally { if(pending.current===controller){pending.current=null;setBusy(false);} }
  },[]);
  useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
  useEffect(()=>{
    if((!seat?.queued&&!seat?.matchId)||entered)return;
    const timer=setInterval(()=>{if(document.visibilityState==='visible')void send('status');},3000);
    return ()=>clearInterval(timer);
  },[seat?.queued,seat?.matchId,entered,send]);
  const close=()=>{
    if(seat?.queued||seat?.matchId){void send('leave').then(ok=>{if(ok)onClose();});}
    else onClose();
  };
  if(entered&&seat?.room&&seat.matchId)return <Suspense fallback={<RelaySurface standalone title="Relay Quick Play" onClose={()=>setEntered(false)}>
    <p role="status">Loading the arena…</p>
  </RelaySurface>}>
    <Match channelId={seat.room} matchId={seat.matchId} viewerId={seat.viewerId} onClose={()=>{
      setEntered(false);void send('leave');
    }}/>
  </Suspense>;
  const pairedWithBot = !!seat?.matchId && seat.opponentKind === 'bot';
  return <RelaySurface standalone title="Relay Quick Play" onClose={close}
    description="Anonymous 1v1 Team Tag on this instance. Quick Play looks for a human opponent first and never joins voice or opens a chat.">
    <div className="tb-stack">
      {ui.locked?<LandscapePrompt/>:null}
      {error?<Notice tone="bad">{error}</Notice>:null}
      <p role="status">{pairedWithBot ? <><strong>Training bot</strong> matched. This opponent is not a person.</>
        : seat?.matchId ? 'Opponent found. Enter the arena now.'
        : seat?.queued ? 'Looking for a human opponent…' : 'Join the queue when you’re ready.'}</p>
      {!seat?.matchId && seat?.botFallback === true
        ? <p className="tb-muted">A training bot may be offered if no human opponent is available.</p> : null}
      <div className="tc-relay-lobby-actions">
        {seat?.matchId?<Button disabled={busy||ui.locked} onClick={()=>setEntered(true)}>{pairedWithBot ? 'Enter training match' : 'Enter match'}</Button>:null}
        {seat?.queued||seat?.matchId?<Button tone="quiet" disabled={busy} onClick={()=>void send('leave')}>{seat.matchId?'Decline match':'Leave queue'}</Button>:
          <Button disabled={busy||ui.locked} onClick={()=>void send('join')}>Find opponent</Button>}
      </div>
    </div>
  </RelaySurface>;
}
