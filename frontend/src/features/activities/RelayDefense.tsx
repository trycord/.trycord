import { relayLookDelta, relayWorldMovement } from './relayLook';
import ActivityDisplayFrame from './ActivityDisplayFrame';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, request } from '../../platform/api';
import { Button, Notice } from '../../ui/primitives';
import { RELAY_DEFENSE as rules, type RelayDefenseSnapshot } from '../../../../backend/src/services/activities/relay/defense.mjs';
import { arenaScale, arenaScene, render as drawArena, type Arena, type State } from './relayEngine';
import type { Face } from './relayModels';
import { disposeRelayWorld } from './relayWebGL';
import RelayLoading from './RelayLoading';
import RelayTouch, { neutralTouch, relayMoveAxes, useRelayTouch, useTouchLook } from './RelayTouch';
import './relay-defense.css';

type Member = { id: string; name: string };
type Session = { id: string; phase: 'lobby' | 'active' | 'finished'; hostId: string; players: Member[]; match: RelayDefenseSnapshot | null };
type Response = { viewerId: string; session: Session | null };
type Action = 'create' | 'join' | 'start' | 'leave';
type Packet = { action: Action | 'input'; lobbyId?: string; input?: { seq: number; x: number; y: number; aim: number; pulse: boolean; repair: boolean } };
const arena: Arena = { id: 'ember-yard', width: rules.width, height: rules.height, walls: [] };
const at = (x: number, y: number, z: number) => ({x,y,z});
const beacon=rules.beacon;
const repairRadius=rules.chargeRadius;
const centerX=beacon.x*arenaScale, centerZ=beacon.y*arenaScale;
const column: Face[] = Array.from({length:6},(_,i) => {
  const corner=(index:number,y:number,r:number)=>at(centerX+Math.cos(index*Math.PI/3)*r,y,centerZ+Math.sin(index*Math.PI/3)*r);
  const r=repairRadius*arenaScale;
  return [
    {points:[corner(i,0,.35),corner(i+1,0,.35),corner(i+1,1.3,.35),corner(i,1.3,.35)],color:'#637a7a'},
    {points:[corner(i,1.3,.35),corner(i+1,1.3,.35),at(centerX,2.1,centerZ)],color:'#70f3cd',emissive:true},
    {points:[corner(i,.015,r),corner(i+1,.015,r),corner(i+1,.015,r-.035),corner(i,.015,r-.035)],color:'#5bd6aa',emissive:true},
  ];
}).flat();
const scene = [...arenaScene(arena), ...column];
const turn = (angle:number) => Math.atan2(Math.sin(angle),Math.cos(angle));

export default function RelayDefense({channelId,onClose}: {channelId:string; onClose:()=>void}) {
  const endpoint='/api/voice/channels/'+encodeURIComponent(channelId)+'/relay-defense';
  const [data,setData]=useState<Response|null>(null);
  const [problem,setProblem]=useState('');
  const [actionProblem,setActionProblem]=useState('');
  const [exitAvailable,setExitAvailable]=useState(false);
  const [action,setAction]=useState<Action|null>(null);
  const latest=useRef<Response|null>(null);
  const controller=useRef<AbortController|null>(null);
  const moving=useRef(new Set<string>());
  const stick=useRef(neutralTouch);
  const queued=useRef({pulse:false,repair:false});
  const aim=useRef(-Math.PI/2);
  const canvas=useRef<HTMLCanvasElement>(null);
  const [renderIssue,setRenderIssue]=useState(false);
  const touch=useRelayTouch().touch;
  const session=data?.session, match=session?.match, me=data?.viewerId;
  const seated=!!session?.players.some(player=>player.id===me);
  const active=session?.phase==='active'&&seated;
  const playable=active&&!!match;
  const released=useRef(false), alive=useRef(false), seq=useRef(0);

  const reset=useCallback(()=>{
    moving.current.clear();stick.current=neutralTouch;queued.current={pulse:false,repair:false};released.current=true;
  },[]);
  const call=useCallback(async(body?:Packet, interrupt=false)=>{
    if(!alive.current||controller.current&&!interrupt)return false;
    controller.current?.abort();
    const next=new AbortController();
    controller.current=next;
    try {
      const response=await request<Response>(body?'POST':'GET',endpoint,{signal:next.signal,body,cache:'no-store',timeoutMs:4000});
      if(next.signal.aborted)return false;
      latest.current=response;setData(response);setProblem('');return true;
    } catch (error) {
      if(!next.signal.aborted){
        const detail=error instanceof Error?error.message:'Beacon Hold could not reach the server.';
        if(error instanceof ApiError&&(error.status===401||error.status===403)){
          latest.current=null;setData(null);setProblem(detail);reset();released.current=false;
          if(document.pointerLockElement===canvas.current)document.exitPointerLock?.();
        }else if(body&&body.action!=='input')setActionProblem(detail);
        else setProblem(detail);
      }
      return false;
    } finally { if(controller.current===next)controller.current=null; }
  },[endpoint,reset]);
  useEffect(()=>{
    alive.current=true;latest.current=null;setData(null);setProblem('');setActionProblem('');setExitAvailable(false);seq.current=0;
    void call();
    let lastIdle=0;
    const timer=setInterval(()=>{
      if(controller.current||document.hidden||!latest.current)return;
      const room=latest.current.session, snapshot=room?.match, k=moving.current;
      const {forward,right}=relayMoveAxes(k,stick.current);
      if(room?.phase==='active'&&snapshot&&snapshot.self.id===latest.current.viewerId&&snapshot.players.some(p=>p.id===snapshot.self.id&&p.hp>0)&&(k.size||forward||right||queued.current.pulse||queued.current.repair||released.current)){
        const angle=aim.current;
        const {x,y}=relayWorldMovement(angle,forward,right);
        seq.current=Math.max(seq.current+1,snapshot.self.nextInputSequence);
        void call({action:'input',lobbyId:room.id,input:{seq:seq.current,x,y,aim:turn(angle),...queued.current}});
        queued.current={pulse:false,repair:false};released.current=false;lastIdle=performance.now();
      }else if(performance.now()-lastIdle>=(room?.phase==='active'?195:1200)){
        lastIdle=performance.now();void call();
      }
    },110);
    const visibility=()=>{if(document.hidden)reset();};
    window.addEventListener('blur',reset);document.addEventListener('visibilitychange',visibility);
    return ()=>{
      alive.current=false;controller.current?.abort();controller.current=null;clearInterval(timer);reset();
      window.removeEventListener('blur',reset);document.removeEventListener('visibilitychange',visibility);
    };
  },[call,reset]);

  async function act(next:Action,close=false){
    setAction(next);setActionProblem('');reset();
    const id=latest.current?.session?.id;
    const ok=await call({action:next,...(next!=='create'&&id?{lobbyId:id}:{})},true);
    if(alive.current)setAction(null);
    if(close){if(ok)onClose();else if(alive.current)setExitAvailable(true);}
  }
  useEffect(()=>{
    if(!playable)return;
    const node=canvas.current,ctx=node?.getContext('2d',{alpha:false});
    if(!node||!ctx){setRenderIssue(true);return;}
    setRenderIssue(false);
    let frame=0,last=0;
    const paint=(now:number)=>{
      if(document.hidden){last=0;return;}
      const current=latest.current?.session?.match;
      const self=current?.players.find(player=>player.id===me);
      const delta=Math.min(.06,last?(now-last)/1000:0);last=now;
      const k=moving.current;
      aim.current=turn(aim.current+(Number(k.has('arrowleft'))-Number(k.has('arrowright')))*delta*1.85);
      if(current&&self){
        const targets:State['targets']=[
          ...current.drones.map(d=>({...at(d.x*arenaScale,1.5,d.y*arenaScale),hit:false,frost:d.kind==='static'})),
          ...current.players.filter(p=>p.id!==me&&p.connected&&p.hp>0).map(p=>({...at(p.x*arenaScale,1.55,p.y*arenaScale),hit:false,frost:true,modelYaw:0})),
        ];
        drawArena(ctx,{player:at(self.x*arenaScale,1.55,self.y*arenaScale),yaw:Math.PI/2-aim.current,
          bolts:current.bolts,anchoredLens:true,targets,remaining:Math.max(0,(rules.limitMs-current.elapsedMs)/1000),
          state:'playing',pulse:0,arena,hideMinimap:true},node.width,node.height,scene);
      }
      frame=requestAnimationFrame(paint);
    };
    const syncVisibility=()=>{cancelAnimationFrame(frame);last=0;if(!document.hidden)frame=requestAnimationFrame(paint);};
    document.addEventListener('visibilitychange',syncVisibility);syncVisibility();
    return ()=>{
      document.removeEventListener('visibilitychange',syncVisibility);cancelAnimationFrame(frame);
      if(document.pointerLockElement===node)document.exitPointerLock?.();
      disposeRelayWorld(node);
    };
  },[playable,me]);

  const tweakLook=(dx:number)=>{aim.current=turn(aim.current+relayLookDelta(dx,0,.008,'server').yaw);};
  const drag=useTouchLook(tweakLook,()=>{queued.current.pulse=true;});
  const focusControls=()=>{
    const node=canvas.current;
    node?.focus({preventScroll:true});
    if(!node||touch||document.pointerLockElement===node)return;
    try{void node.requestPointerLock?.()?.catch(()=>{/* Keyboard aim stays available. */});}
    catch{/* Keyboard aim stays available. */}
  };
  const keyAction=(key:string,pressed:boolean)=>{
    if(pressed)moving.current.add(key);
    else if(moving.current.delete(key))released.current=true;
  };
  const finished=session?.phase==='finished'&&!!match;
  const self=match?.players.find(player=>player.id===me);
  const objective='Keep drones away from the beacon. Step inside the ring to repair it.';
  return <ActivityDisplayFrame title="Relay Co-op"><section data-relay-input={touch?"touch":"mouse"} className="tc-relay-defense" aria-label="Beacon Hold">
    <header className="tc-relay-defense-head">
      <div><p className="tb-kicker">Relay · Co-op</p><h2>Beacon Hold</h2></div>
      <Button tone="quiet" disabled={!!action} onClick={()=>seated?void act('leave',true):onClose()}>{seated?'Leave mission':'Back to Relay'}</Button>
    </header>
    {!data&&!problem?<RelayLoading stage="access"/>:null}
    {actionProblem?<Notice tone="bad">{actionProblem}{exitAvailable?<Button tone="quiet" onClick={onClose}>Close activity</Button>:null}</Notice>:null}
    {problem?<><Notice tone="bad">{problem}</Notice><Button tone="quiet" onClick={()=>void call(undefined,true)}>Retry connection</Button></>:null}
    {data&&!session?<><p>Hold the beacon through {rules.waves} waves with up to four people from this voice channel.</p><Button disabled={!!action} onClick={()=>void act('create')}>Create lobby</Button></>:null}
    {session&&!active&&!finished?<div className="tc-relay-defense-lobby">
      <p>{session.phase==='lobby'?'Ready the crew before starting.': 'The crew has already started this mission.'}</p>
      <ul aria-label="Crew">{session.players.map(player=><li key={player.id}>{player.name||'Crew member'}{player.id===session.hostId?' · Host':''}{player.id===me?' · You':''}</li>)}</ul>
      {session.phase==='lobby'&&!seated?<Button disabled={!!action} onClick={()=>void act('join')}>Join crew</Button>:null}
      {session.phase==='lobby'&&me===session.hostId?<Button disabled={!!action} onClick={()=>void act('start')}>Start mission</Button>:null}
    </div>:null}
    {active&&!match?<RelayLoading stage="sync"/>:null}
    {active&&match?<div className="tc-relay-defense-play">
      <div className="tc-relay-defense-hud" aria-label="Mission readings">
        <span>Wave <b>{match.wave}/{match.waves}</b></span><span>Beacon <b>{match.beacon.hp}/{match.beacon.maxHp}</b></span>
        {self?<span>Integrity <b>{self.hp}/{self.maxHp}</b></span>:null}
      </div>
      <div className="tc-relay-defense-stage">
        <canvas width={800} height={450} ref={canvas} tabIndex={0} aria-label="First-person arena"
          aria-describedby="relay-defense-controls" onBlur={reset}
          onPointerDown={event=>{
            if(drag.onPointerDown(event))return;
            if(document.pointerLockElement===event.currentTarget||!event.currentTarget.requestPointerLock)queued.current.pulse=true;
            else focusControls();
          }}
          onPointerMove={event=>{if(document.pointerLockElement===event.currentTarget)tweakLook(event.movementX);else drag.onPointerMove(event);}}
          onPointerUp={drag.onPointerUp} onPointerCancel={drag.onPointerCancel} onPointerLeave={drag.onPointerLeave}
          onLostPointerCapture={drag.onLostPointerCapture}
          onKeyDown={event=>{
            const key=event.key.toLowerCase();
            if(key==='escape'){reset();if(document.pointerLockElement===event.currentTarget)document.exitPointerLock?.();return;}
            if(['w','a','s','d','arrowright','arrowleft',' ','r'].includes(key)){
              event.preventDefault();
              if(key===' '){if(!event.repeat)queued.current.pulse=true;}
              else if(key==='r'){if(!event.repeat)queued.current.repair=true;}
              else keyAction(key,true);
            }
          }}
          onKeyUp={event=>keyAction(event.key.toLowerCase(),false)}/>
        {renderIssue?<p className="tc-relay-defense-stage-notice" role="alert">This device could not open the arena canvas.</p>:null}
        {self&&self.hp===0?<p className="tc-relay-defense-stage-notice" role="status">Operative down. The rest of the crew can still defend the beacon.</p>:null}
        <i className="tc-relay-defense-sight" aria-hidden="true"/>
        <svg aria-hidden="true" className="tc-relay-defense-map" viewBox={`0 0 ${rules.width} ${rules.height}`}>
          <circle cx={beacon.x} cy={beacon.y} r={repairRadius} fill="none" stroke="#70f3cd" strokeWidth="5"/>
          {match.drones.map(drone=><circle key={drone.id} cx={drone.x} cy={drone.y} r="12" fill="#ffb890"/>)}
          {match.players.filter(player=>player.connected&&player.hp>0).map(player=><circle key={player.id} cx={player.x} cy={player.y} r="12" fill={player.id===me?'#ffffff':'#8ad9ff'}/>)}
        </svg>
        {touch&&self&&self.hp>0?<RelayTouch move={next=>{stick.current=next;released.current=true;}} tag={()=>{queued.current.pulse=true;}}/>:null}
      </div>
      <p>{objective}</p>
      {!touch&&self&&self.hp>0?<Button tone="quiet" onClick={focusControls}>Capture mouse</Button>:null}
      <p id="relay-defense-controls" className="tb-muted">{touch?'Drag the thumbstick to move. Drag the arena to aim. Tap the arena or Fire to pulse.':'Focus the arena. WASD to move, mouse or ←/→ to turn, Space to pulse, R to repair.'}</p>
      <Button tone="quiet" disabled={!self||self.hp<=0} onClick={()=>{queued.current.repair=true;}}>Repair the beacon</Button>
    </div>:null}
    {finished&&match?<section className="tc-relay-defense-lobby" aria-label="Mission results">
      <h3>{match.outcome==='held'?'Beacon held':'Mission lost'}</h3>
      <p>Wave {match.wave}/{match.waves} · Beacon {match.beacon.hp}/{match.beacon.maxHp}</p>
      <ul>{session.players.map(player=><li key={player.id}>{player.name||'Crew member'} · {match.players.find(row=>row.id===player.id)?.hp ? 'Operational' : 'Down'}</li>)}</ul>
      <Button disabled={!!action} onClick={()=>seated?void act('leave',true):onClose()}>Return to Relay</Button>
    </section>:null}
  </section></ActivityDisplayFrame>;
}
