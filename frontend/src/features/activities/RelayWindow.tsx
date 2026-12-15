import { lazy, Suspense, useEffect, useState } from 'react';
import { backendUrl } from '../../platform/config';
import { bootSession } from '../../platform/session';
import { tokenKey } from '../../platform/token';
import { request } from '../../platform/api';
import { navigate, routeHref } from '../../platform/router';
import { Button, Notice } from '../../ui/primitives';
import RelayLoading from './RelayLoading';
import RelaySurface from './RelaySurface';
import type { RelayRoomPage, RelayRoomScreens, RelaySeat } from './relayMenuTypes';

const Stage=lazy(()=>import('./RelayPractice'));
const Versus=lazy(()=>import('./RelayVersusLobby'));
const Quick=lazy(()=>import('./RelayQuickPlay'));
const Defense=lazy(()=>import('./RelayDefense'));
const Match=lazy(()=>import('./RelayMatchView'));
type Flags={relayDefense?:boolean;relayMissions?:boolean;relayPractice?:boolean;relayVersus?:boolean;relayQuickPlay?:boolean};
type OpenMatch=RelaySeat & { mode:RelayRoomPage };
function RelayActivity({flags,channel,mode,onClose}:{flags:Flags;channel?:string;mode?:string;onClose:()=>void}){
  const [match,setMatch]=useState<OpenMatch|null>(null);
  const [backPage,setBackPage]=useState<RelayRoomPage|'main'>(()=>mode==='versus'?'versus':mode==='quick'?'quick':'main');
  const rooms:RelayRoomScreens={};
  if(channel&&flags.relayVersus)rooms.versus={label:'Private Lobbies',title:'Private Lobbies',render:back=><Suspense fallback={<RelayLoading stage="lobbies" />}>
    <Versus channelId={channel} onClose={back} onEnter={seat=>setMatch({...seat,mode:'versus'})}/>
  </Suspense>};
  if(flags.relayQuickPlay)rooms.quick={label:'Quick Play',title:'Quick Play',render:back=><Suspense fallback={<RelayLoading stage="quick" />}>
    <Quick onClose={back} onEnter={seat=>setMatch({...seat,mode:'quick'})}/>
  </Suspense>};
  if(channel&&mode==='defense'&&flags.relayDefense)return <Defense channelId={channel} onClose={onClose}/>;
  if(match)return <Match channelId={match.channelId} matchId={match.matchId} viewerId={match.viewerId} exitLabel={match.mode==='quick'?'Back to Quick Play':undefined} onClose={()=>{
    if(match.mode==='quick')void request('POST','/api/voice/relay/quick-play',{body:{action:'leave'},timeoutMs:5000,cache:'no-store'}).catch(()=>{});
    setBackPage(match.mode);setMatch(null);
  }}/>;
  return <Stage mode={mode==='signal-recovery'?'signal-recovery':'practice'} onClose={onClose} rooms={rooms}
    initialPage={backPage!=='main'&&!rooms[backPage]?'main':backPage} practiceEnabled={flags.relayPractice===true||flags.relayMissions===true}/>;
}

export default function RelayWindow({mode,server,channel,onClose,popout=false}:{mode?:string;server?:string;channel?:string;onClose?:()=>void;popout?:boolean}){
  const [flags,setFlags]=useState<Flags|null>(null);
  const [issue,setIssue]=useState('');
  const [checkingAccess,setCheckingAccess]=useState(false);
  const [retry,setRetry]=useState(0);
  const channelRoute=server&&channel?'/server/'+encodeURIComponent(server)+'/channel/'+encodeURIComponent(channel):'/home/activities';
  const close=()=>{
    if(onClose){onClose();return;}
    if(!popout){navigate(channelRoute);return;}
    window.close();
    setTimeout(()=>{if(!window.closed)location.replace(routeHref(channelRoute));},100);
  };
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{if(event.key===null||event.key===tokenKey(backendUrl()))void bootSession();};
    addEventListener('storage',sync);return ()=>removeEventListener('storage',sync);
  },[]);
  useEffect(()=>{
    if(!popout)return;
    document.title='Relay | Trycord';
    return ()=>{document.title='Trycord';};
  },[popout]);
  useEffect(()=>{
    const controller=new AbortController();
    const options={signal:controller.signal,cache:'no-store' as const};
    const get=async()=>{
      try{
        if(mode==='signal-recovery'&&!server&&!channel){
          const entry=await request<{activity:string;mode:string}>('GET','/api/voice/activities/relay/signal-recovery/entry',options);
          if(entry.activity!=='relay'||entry.mode!=='signal-recovery')throw new Error('This Relay mission is unavailable.');
          if(!controller.signal.aborted)setFlags({relayMissions:true});
          return;
        }
        if(mode==='defense'&&server&&channel){
          const entry=await request<{serverId:string}>('GET','/api/voice/channels/'+encodeURIComponent(channel)+'/relay-defense',options);
          if(entry.serverId!==server)throw new Error('That Relay activity belongs to another channel.');
          if(!controller.signal.aborted)setFlags({relayDefense:true});
          return;
        }
        const available=await request<Flags>('GET','/api/voice/activities',options);
        if(mode==='quick'&&!server&&!channel){
          if(!available.relayQuickPlay)throw new Error('Quick Play is off on this instance.');
          if(!controller.signal.aborted)setFlags({relayQuickPlay:true});
          return;
        }
        if(!server||!channel||(mode!=='versus'&&mode!=='practice'&&mode!=='main'))throw new Error('This Relay link is not valid.');
        const entry=mode==='main'?(available.relayPractice?'practice':available.relayVersus?'versus':null):mode;
        if(entry){
          if(controller.signal.aborted)return;
          setCheckingAccess(true);
          const answer=await request<{serverId:string}>('GET','/api/voice/channels/'+encodeURIComponent(channel)+'/relay/entry?mode='+entry,options);
          if(answer.serverId!==server)throw new Error('That Relay activity belongs to another channel.');
        }else if(!available.relayQuickPlay)throw new Error('Relay is off on this instance.');
        if(!controller.signal.aborted)setFlags(available);
      }catch(error){if(!controller.signal.aborted)setIssue(error instanceof Error?error.message:'Could not open Relay.');}
    };
    void get(); return ()=>controller.abort();
  },[mode,server,channel,retry]);
  const loading=<RelaySurface standalone title="Relay" onClose={close}>
    {issue?<><Notice tone="bad">{issue}</Notice><Button tone="quiet" onClick={()=>{setIssue('');setCheckingAccess(false);setRetry(x=>x+1);}}>Retry</Button></>:<RelayLoading stage={flags ? "arena" : checkingAccess ? "access" : "availability"} />}
  </RelaySurface>;
  return <div className="tc-relay-page" data-popout={popout?"yes":"no"}>
    {!flags?loading:<Suspense fallback={loading}><RelayActivity flags={flags} channel={channel} mode={mode} onClose={close}/></Suspense>}
  </div>;
}
