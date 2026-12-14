import { lazy, Suspense, useEffect, useState } from 'react';
import { backendUrl } from '../../platform/config';
import { bootSession } from '../../platform/session';
import { tokenKey } from '../../platform/token';
import { request } from '../../platform/api';
import { navigate, routeHref } from '../../platform/router';
import { Button, Notice } from '../../ui/primitives';
import RelaySurface from './RelaySurface';

const Practice=lazy(()=>import('./RelayPractice'));
const Versus=lazy(()=>import('./RelayVersusLobby'));
const Quick=lazy(()=>import('./RelayQuickPlay'));

export default function RelayWindow({mode,server,channel,onClose,popout=false}:{mode?:string;server?:string;channel?:string;onClose?:()=>void;popout?:boolean}){
  const [ready,setReady]=useState(false);
  const [issue,setIssue]=useState('');
  const [retry,setRetry]=useState(0);
  const title=mode==='quick'?'Relay Quick Play':mode==='versus'?'Relay Versus':'Relay Practice';
  const channelRoute=server&&channel?'/server/'+encodeURIComponent(server)+'/channel/'+encodeURIComponent(channel):'/home';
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
    document.title=title+' | Trycord';
    return ()=>{document.title='Trycord';};
  },[title,popout]);
  useEffect(()=>{
    const controller=new AbortController();
    const get=async()=>{
      try{
        if(mode==='quick'){
          const flags=await request<{relayQuickPlay?:boolean}>('GET','/api/voice/activities',{signal:controller.signal,cache:'no-store'});
          if(!flags.relayQuickPlay)throw new Error('Quick Play is off on this instance.');
        }else{
          if(!server||!channel||(mode!=='versus'&&mode!=='practice'))throw new Error('This Relay link is not valid.');
          const answer=await request<{serverId:string}>('GET','/api/voice/channels/'+encodeURIComponent(channel)+'/relay/entry?mode='+mode,
            {signal:controller.signal,cache:'no-store'});
          if(answer.serverId!==server)throw new Error('That Relay activity belongs to another channel.');
        }
        if(!controller.signal.aborted)setReady(true);
      }catch(error){if(!controller.signal.aborted)setIssue(error instanceof Error?error.message:'Could not open Relay.');}
    };
    void get(); return ()=>controller.abort();
  },[mode,server,channel,retry]);
  const loading=<RelaySurface standalone title={title} onClose={close}>
    {issue?<><Notice tone="bad">{issue}</Notice><Button tone="quiet" onClick={()=>{setIssue('');setRetry(x=>x+1);}}>Retry</Button></>:<p role="status">Opening Relay…</p>}
  </RelaySurface>;
  return <div className="tc-relay-page" data-popout={popout?"yes":"no"}>
    {!ready?loading:<Suspense fallback={loading}>
      {mode==='quick'?<Quick onClose={close}/>:mode==='versus'&&channel?<Versus channelId={channel} onClose={close} standalone/>:<Practice onClose={close}/>}
    </Suspense>}
  </div>;
}
