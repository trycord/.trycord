import { AetherGameStage } from './AetherGameStage';
import { ActivityNativeDisplayButton } from './ActivityViewport';
import { useEffect, useRef, useState } from 'react';
import { ApiError, request } from '../../platform/api';
import { routeHref } from '../../platform/router';
import type { BridgeSession } from '../../../../backend/src/services/activities/bridge/sessions.mjs';
import { bridgeMission, stations, type Action, type Assignment, type Station } from '../../../../backend/src/services/activities/bridge/simulation.mjs';
import { RoleConsole } from './BridgeActivity';
import BridgeViewport from './BridgeViewport';
import { BridgeGraphicsSelect, useBridgeGraphics } from './BridgeGraphics';
import './bridge-activity.css';

const sessionRoute=(id:string)=>'/api/voice/bridge/sessions/'+encodeURIComponent(id);
const channelRoute=(id:string)=>'/api/voice/channels/'+encodeURIComponent(id)+'/bridge';
type Discover={ok:true;session:Pick<BridgeSession,'id'|'status'>|null};
type Response={ok:true;session:BridgeSession};
type Props={channelId?:string;sessionId?:string;onClose:()=>void};
const errorText=(error:unknown)=>error instanceof Error?error.message:'Bridge could not reach the server.';

export function bridgeCrewUrl(sessionId:string) {
  return '/home/bridge/crew/'+encodeURIComponent(sessionId);
}
export function bridgeChannelCrewUrl(server:string,channel:string) {
  return '/server/'+encodeURIComponent(server)+'/channel/'+encodeURIComponent(channel)+'/bridge';
}
export default function BridgeCrew({channelId,sessionId,onClose}:Props) {
  const [discovery,setDiscovery]=useState<Discover|null>(null);
  const [crew,setCrew]=useState<BridgeSession|null>(null);
  const [notice,setNotice]=useState('');
  const [loading,setLoading]=useState(false);
  const [showConsole,setShowConsole]=useState(()=>typeof window.matchMedia!=='function'||window.matchMedia('(min-width: 1000px)').matches);
  const [leavePrompt,setLeavePrompt]=useState(false);
  const cancelLeave=useRef<HTMLButtonElement>(null);
  const leaveButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(leavePrompt)cancelLeave.current?.focus({preventScroll:true});},[leavePrompt]);
  const [station,setStation]=useState<Station>('captain');
  const [focus,setFocus]=useState<{station:Station;revision:number}|null>(null);
  const graphics=useBridgeGraphics();
  const [copy,setCopy]=useState(false);
  const current=useRef<BridgeSession|null>(null);
  const mounted=useRef(true);
  const busy=useRef(false);
  const clock=useRef({started:0,next:0});
  const load=()=>void discover();
  function receive(next:BridgeSession){
    if(!mounted.current)return;
    const previous=current.current;
    if(previous?.id===next.id&&next.version<previous.version)return;
    if(previous?.id!==next.id){
      clock.current.next=next.nextSequence;
      const owned=stations.find(s=>next.seats[s]===next.viewerId);
      if(owned)setStation(owned);
    }else clock.current.next=Math.max(clock.current.next,next.nextSequence);
    current.current=next;setCrew(next);
  }
  async function discover(signal?:AbortSignal) {
    if(channelId){
      try{setDiscovery(await request<Discover>('GET',channelRoute(channelId),{signal,cache:'no-store'}));}
      catch(e){if(!signal?.aborted&&mounted.current)setNotice(errorText(e));}
    }
  }
  async function resume(signal?:AbortSignal){
    if(!sessionId)return;
    try{receive((await request<Response>('GET',sessionRoute(sessionId),{signal,cache:'no-store'})).session);}
    catch(e){if(!signal?.aborted&&mounted.current&&!(e instanceof ApiError&&e.status===404))setNotice(errorText(e));}
  }
  useEffect(()=>{
    mounted.current=true;
    const controller=new AbortController();
    if(sessionId)void resume(controller.signal);else void discover(controller.signal);
    return ()=>{mounted.current=false;controller.abort();};
  },[channelId,sessionId]);
  const id=crew?.id,status=crew?.status;
  useEffect(()=>{
    if(!id||status==='finished')return;
    const abort=new AbortController();
    let timer:number|undefined;
    async function read(){
      if(document.visibilityState!=='hidden'&&id){
        try {
          receive((await request<Response>('GET',sessionRoute(id),{signal:abort.signal,cache:'no-store',timeoutMs:5000})).session);
        } catch(e) {
          if(!abort.signal.aborted&&mounted.current){
            setNotice(errorText(e));
            if(e instanceof ApiError&&[401,403,404].includes(e.status)){
              current.current=null;setCrew(null);setDiscovery(null);return;
            }
          }
        }
      }
      if(!abort.signal.aborted)timer=window.setTimeout(()=>void read(),1000);
    }
    timer=window.setTimeout(()=>void read(),850);
    return ()=>{abort.abort();window.clearTimeout(timer);};
  },[id,status]);
  async function send(path:string,body:Record<string,unknown>,leave=false) {
    if(busy.current)return;
    busy.current=true;setLoading(true);setNotice('');
    try {
      const result=await request<Response|{ok:true}>('POST',path,{body,timeoutMs:5500});
      if(!mounted.current)return;
      if(leave){current.current=null;onClose();return;}
      if('session' in result)receive(result.session);
    }catch(e){if(mounted.current)setNotice(errorText(e));}
    finally{busy.current=false;if(mounted.current)setLoading(false);}
  }
  function command(input:Action){
    if(!id||busy.current)return;
    if(Date.now()-clock.current.started<90){setNotice('Wait a moment before issuing another command.');return;}
    clock.current.started=Date.now();
    const sequence=clock.current.next++;
    void send(sessionRoute(id),{action:'act',input,sequence});
  }
  const assign=(seat:Station,userId:string|null)=>{if(id)void send(sessionRoute(id),{action:'assign',station:seat,userId});};
  function focusSeat(seat:Station){
    setStation(seat);
    setFocus(prev=>({station:seat,revision:(prev?.revision??0)+1}));
  }
  function leave(){
    if(id)void send(sessionRoute(id),{action:'leave'},true);else onClose();
  }
  async function copyInvite(){
    if(!id)return;
    try{await navigator.clipboard.writeText(new URL(routeHref(bridgeCrewUrl(id)),window.location.origin).href);setCopy(true);}
    catch{setNotice('Clipboard is unavailable. Use the crew link below.');}
  }
  const seats=Object.fromEntries(stations.map(s=>[s,crew?.seats[s]?'player':'crew'])) as Assignment;
  const host=crew?.hostId===crew?.viewerId;
  const candidate=sessionId??discovery?.session?.id;
  function memberName(userId:string) {
    if(userId===crew?.viewerId)return 'You';
    return 'Crew member '+String((crew?.memberIds.indexOf(userId)??0)+1);
  }
  const flying=crew?.status==='playing';
  const scene=<BridgeViewport ship={crew?.ship??bridgeMission()} assignments={seats} active={flying&&!leavePrompt} focus={focus} select={value=>{
    setStation(value);setShowConsole(true);
  }} quality={graphics.quality} showNearby={!showConsole}/>;
  const heading=crew?.status==='finished'?(crew.ship.phase==='won'?'Survivors delivered':'Mission failed'):flying?'Rescue in progress':'Bridge crew lobby';
  const controls=<>
      {notice?<p role="status">{notice}</p>:null}
      {!crew?<div className="tc-bridge-command">
        {candidate?<button type="button" disabled={loading} onClick={()=>void send(sessionRoute(candidate),{action:'join'})}>Join crew</button>:null}
        {!candidate&&channelId&&discovery?<button type="button" disabled={loading} onClick={()=>void send(channelRoute(channelId),{action:'create'})}>Create crew</button>:null}
        {channelId?<button type="button" disabled={loading} onClick={load}>Refresh lobby</button>:null}
        <ActivityNativeDisplayButton />
        <p>Unassigned stations are operated by crew. Opening Bridge does not join or leave a voice call.</p>
      </div>:<>
        <div className="tc-bridge-stations" aria-label="Crew stations">
          {stations.map(name=><button type="button" key={name} onClick={()=>focusSeat(name)} aria-pressed={station===name}>
            {name}<small>{crew.seats[name]?memberName(crew.seats[name]!):'AI crew'}</small>
          </button>)}
        </div>
        {crew.status==='playing'?<>
          <dl className="tc-bridge-gauges">
            <div><dt>Hull</dt><dd>{Math.ceil(crew.ship.hull)}%</dd></div>
            <div><dt>Speed</dt><dd>{Math.round(crew.ship.velocity*100)}%</dd></div>
            <div><dt>Heat</dt><dd>{Math.ceil(crew.ship.heat)}%</dd></div>
          </dl>
          <section className="tc-bridge-role" aria-label={station+' station'}>
            <h3>{station}</h3>
            <RoleConsole commitThrottle ship={crew.ship} station={station} apply={command} editable={crew.seats[station]===crew.viewerId&&!loading}/>
            <p>{crew.ship.log[0]}</p>
          </section>
        </>:null}
        {crew.status!=='finished'&&host?<div className="tc-bridge-command">
          <label>Assign {station}
            <select value={crew.seats[station]??''} disabled={loading} onChange={event=>assign(station,event.currentTarget.value||null)}>
              <option value="">AI crew</option>{crew.memberIds.map(userId=><option key={userId} value={userId}>{memberName(userId)}</option>)}
            </select>
          </label>
        </div>:null}
        {crew.status==='lobby'?<div className="tc-bridge-command">
          {host?<button type="button" disabled={loading} onClick={()=>void send(sessionRoute(crew.id),{action:'start'})}>Start rescue</button>:<p>Waiting for the captain to start.</p>}
          <button type="button" onClick={()=>void copyInvite()}>{copy?'Copied':'Copy crew link'}</button>
          <a href={routeHref(bridgeCrewUrl(crew.id))}>Crew link</a>
        </div>:null}
        <ActivityNativeDisplayButton />
        <BridgeGraphicsSelect {...graphics}/>
      </>}
  </>;
  const askLeave=()=>crew?.status==='playing'?setLeavePrompt(true):leave();
  const dismissLeave=()=>{setLeavePrompt(false);requestAnimationFrame(()=>leaveButton.current?.focus({preventScroll:true}));};
  const leaveControl=<button ref={leaveButton} type="button" disabled={loading} onClick={askLeave}>Leave crew</button>;
  const hud=flying?<div className="tc-bridge-instruments">
    <header className="tc-bridge-flight-bar"><div><span className="tc-bridge-eyebrow">TSV Wayfarer · Shared crew</span><strong>{heading}</strong></div>
      <div className="tc-bridge-flight-actions">
        <button type="button" aria-expanded={showConsole} aria-controls="bridge-crew-drawer" onClick={()=>setShowConsole(value=>!value)}>Stations</button>
        {leaveControl}
      </div>
    </header>
    <aside className="tc-bridge-console tc-bridge-drawer" id="bridge-crew-drawer" aria-label="Crew station controls" hidden={!showConsole}>
      <button className="tc-bridge-drawer-close" type="button" onClick={()=>setShowConsole(false)}>Close stations</button>
      {controls}
    </aside>
  </div>:null;
  const screen=leavePrompt?<div className="tc-bridge-menu">
    <section className="tc-bridge-brief" role="dialog" aria-modal="true" aria-labelledby="bridge-crew-exit-title">
      <p className="tc-bridge-eyebrow">TSV Wayfarer · Shared crew</p>
      <h2 id="bridge-crew-exit-title">Leave the crew?</h2>
      <p>The shared mission keeps running while you decide.</p>
      {notice?<p role="status">{notice}</p>:null}
      <div className="tc-bridge-menu-actions">
        <button ref={cancelLeave} type="button" disabled={loading} onClick={dismissLeave}>Stay aboard</button>
        <button type="button" disabled={loading} onClick={leave}>Confirm leave</button>
      </div>
    </section>
  </div>:!flying?<div className="tc-bridge-menu"><section className="tc-bridge-brief tc-bridge-crew-menu">
    <p className="tc-bridge-eyebrow">TSV Wayfarer · Shared crew</p><h2>{heading}</h2>
    {controls}
    <div className="tc-bridge-menu-actions">{leaveControl}</div>
  </section></div>:null;
  return <AetherGameStage title="Bridge multiplayer crew" className="tc-bridge tc-bridge-stage" scene={scene} hud={hud} screen={screen}
    onEscape={()=>{if(leavePrompt&&!loading)dismissLeave();else if(flying&&!leavePrompt)setShowConsole(value=>!value);}} />;
}
