import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../../platform/api';
import { Button, Notice } from '../../ui/primitives';
import type { RelaySeat } from './relayMenuTypes';
import RelayLoading from './RelayLoading';
import { LandscapePrompt, useRelayTouch } from './RelayTouch';

type Seat={
  viewerId:string;queued:boolean;room:string|null;matchId:string|null;
  botFallback?:boolean;opponentKind?:'human'|'bot';
};
export default function RelayQuickPlay({onClose,onEnter}:{onClose:()=>void;onEnter:(seat:RelaySeat)=>void}){
  const ui=useRelayTouch();
  const [seat,setSeat]=useState<Seat|null>(null);
  const [error,setError]=useState('');
  const [pendingAction,setPendingAction]=useState<'join'|'status'|'leave'|null>(null);
  const busy=pendingAction!==null;
  const pending=useRef<AbortController|null>(null);
  const send=useCallback(async(action:'join'|'status'|'leave')=>{
    if(pending.current)return false;
    const controller=new AbortController();pending.current=controller;setPendingAction(action);
    try{
      const answer=await request<Seat>('POST','/api/voice/relay/quick-play',{
        body:{action},signal:controller.signal,timeoutMs:5000,cache:'no-store',
      });
      if(controller.signal.aborted)return false;
      setSeat(answer);setError('');return true;
    } catch (e) {
      if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Could not update Quick Play.');
      return false;
    } finally { if(pending.current===controller){pending.current=null;setPendingAction(null);} }
  },[]);
  useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
  useEffect(()=>{
    if(!seat?.queued&&!seat?.matchId)return;
    const timer=setInterval(()=>{if(document.visibilityState==='visible')void send('status');},3000);
    return ()=>clearInterval(timer);
  },[seat?.queued,seat?.matchId,send]);
  const close=()=>{
    if(seat?.queued||seat?.matchId){void send('leave').then(ok=>{if(ok)onClose();});}
    else onClose();
  };
  const pairedWithBot = !!seat?.matchId && seat.opponentKind === 'bot';
  return <section data-relay-input className="tb-stack" aria-label="Relay Quick Play">
      <button type="button" data-relay-menu-back className="tc-game-menu-action" disabled={busy} onClick={close}>Back to Relay menu</button>
      <p className="tb-muted">Anonymous 1v1 on this instance. Quick Play never joins voice or opens a chat.</p>
      {ui.locked?<LandscapePrompt/>:null}
      {error?<Notice tone="bad">{error}</Notice>:null}
      <>{pendingAction==='join' || pendingAction==='leave' ? <RelayLoading stage={pendingAction==='join'?'joining':'leaving'} />
        : seat?.queued && !seat.matchId ? <RelayLoading stage="queued" /> : <p role="status">{pairedWithBot ? <><strong>Training bot</strong> matched. This opponent is not a person.</>
        : seat?.matchId ? 'Opponent found. Enter the arena now.'
        : 'Join the queue when you’re ready.'}</p>}</>
      {!seat?.matchId && seat?.botFallback === true
        ? <p className="tb-muted">A training bot may be offered if no human opponent is available.</p> : null}
      <div className="tc-relay-lobby-actions">
        {seat?.matchId?<Button disabled={busy||ui.locked} onClick={()=>{if(seat.room&&seat.matchId)onEnter({channelId:seat.room,matchId:seat.matchId,viewerId:seat.viewerId});}}>{pairedWithBot ? 'Enter training match' : 'Enter match'}</Button>:null}
        {seat?.queued||seat?.matchId?<Button tone="quiet" disabled={busy} onClick={()=>void send('leave')}>{seat.matchId?'Decline match':'Leave queue'}</Button>:
          <Button disabled={busy||ui.locked} onClick={()=>void send('join')}>Find opponent</Button>}
      </div>
  </section>;
}
