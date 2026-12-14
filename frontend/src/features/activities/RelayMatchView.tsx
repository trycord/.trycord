import { useEffect, useRef, useState } from 'react';
import { realtime } from '../../platform/legacy';
import { Button, Notice } from '../../ui/primitives';
import RelaySurface from './RelaySurface';
import RelayGraphics, { renderSize, useRelayGraphics } from './RelayGraphics';
import { VersusHud, type MatchHud } from './RelayHud';
import RelayTouch, { LandscapePrompt, useRelayTouch, useTouchLook } from './RelayTouch';
import { arenaScale, arenaScene, eyeHeight, pitchLimit, render, type Arena } from './relayEngine';
import RelayTaggerPicker from './RelayTaggerPicker';
import type { Tagger } from './relayModels';
import './relay-practice.css';

type Player = { id:string; team:number; x:number; y:number; yaw:number; lift?:number; respawnAt:number|null };
type Snapshot = { phase:'staging'|'playing'|'finished'; endsAt:number; winner:number|null; scores:number[]; players:Player[]; arena:Arena; physics?:'enhanced'|'lightweight' };
type Frame = {channelId:string; matchId:string; snapshot:Snapshot; reason?:string};
const recapture=()=>Date.now()*32;
const wrapAngle=(value:number)=>Math.atan2(Math.sin(value),Math.cos(value));
const team=(n:number)=>n===0?'Ember':'Frost';

export default function RelayMatchView({channelId, matchId, viewerId, onClose, standalone=false}:{
  channelId:string; matchId:string; viewerId:string; onClose:()=>void; standalone?:boolean;
}) {
  const node=useRef<HTMLCanvasElement>(null);
  const recent=useRef<Snapshot|null>(null);
  const angle=useRef<number|null>(null);
  const selectedTagger=useRef<Tagger>('carbine');
  const [tagger,setTagger]=useState<Tagger>('carbine');
  const pitch=useRef(0);
  const jump=useRef(false);
  const input=useRef(new Set<string>());
  const queued=useRef(false);
  const pulse=useRef(0);
  const sequence=useRef(recapture());
  const [mapName,setMapName]=useState('');
  const [enhanced,setEnhanced]=useState(false);
  const [scores,setScores]=useState<MatchHud|null>(null);
  const [result,setResult]=useState('');
  const [respawning,setRespawning]=useState(false);
  const [disconnected,setDisconnected]=useState('');
  const [retro,setRetro]=useState(true);
  const [locked,setLocked]=useState(false);
  const [mouseError,setMouseError]=useState(false);
  const ui=useRelayTouch();
  const [quality,setQuality]=useRelayGraphics();
  const currentQuality=useRef(quality);currentQuality.current=quality;
  const {width,height}=renderSize(quality);
  const touchLook=useTouchLook((dx,dy)=>{
    if(angle.current===null)return;
    angle.current=wrapAngle(angle.current+dx*.009);
    if(enhanced)pitch.current=Math.max(-pitchLimit,Math.min(pitchLimit,pitch.current-dy*.009));
  });
  const portrait=useRef(false);portrait.current=ui.locked;
  useEffect(()=>{if(ui.locked){input.current.clear();jump.current=false;queued.current=false;}},[ui.locked]);
  function touchMove(key:string,down:boolean){
    if(down){node.current?.focus({preventScroll:true});input.current.add(key);}
    else input.current.delete(key);
  }
  useEffect(()=>{
    const canvas=node.current, ctx=canvas?.getContext('2d',{alpha:false});
    if(!canvas||!ctx){setDisconnected('This device could not open the game canvas.');return;}
    let raf=0,last=0;
    let scene:ReturnType<typeof arenaScene>|undefined;
    const shown=new Map<string,{x:number;y:number;lift:number;stride:number}>();
    let closed=false;
    const watch=()=>{if(!closed)realtime.relayFrame('relay:watch',{channelId,matchId});};
    const stopFrame=realtime.on('relay:closed',message=>{
      const frame=message as Frame;
      if(frame.channelId!==channelId||frame.matchId!==matchId)return;
      closed=true;queued.current=false;jump.current=false;input.current.clear();setDisconnected(frame.reason || 'The match has closed.');
      if(document.pointerLockElement===canvas)document.exitPointerLock();
    });
    const dataFrame=realtime.on('relay:state',message=>{
      const frame=message as Frame;
      if(frame.channelId!==channelId||frame.matchId!==matchId||!frame.snapshot)return;
      const state=frame.snapshot;
      recent.current=state;scene??=arenaScene(state.arena);
      setMapName(state.arena.name??'');
      setEnhanced(state.physics==='enhanced');
      const mine=state.players.find(p=>p.id===viewerId);
      if (mine && angle.current===null) angle.current=mine.yaw;
      setRespawning(!!mine&&mine.respawnAt!==null);
      const nextScore={ember:state.scores[0]??0,frost:state.scores[1]??0,
        seconds:Math.max(0,Math.ceil((state.endsAt-Date.now())/1000)),waiting:state.phase==='staging'};
      setScores(prev=>prev&&prev.ember===nextScore.ember&&prev.frost===nextScore.frost&&
        prev.seconds===nextScore.seconds&&prev.waiting===nextScore.waiting?prev:nextScore);
      if(state.phase==='finished'){
        setResult(state.winner===null?'Draw.':team(state.winner)+' wins.');
        if(document.pointerLockElement===canvas)document.exitPointerLock();
      }
    });
    const status=realtime.on('status',value=>{
      if(closed)return;
      if(value==='online'){sequence.current=recapture();watch();setDisconnected('');}
      if(value==='offline'){input.current.clear();queued.current=false;jump.current=false;setDisconnected('Connection interrupted. Waiting to reconnect…');}
    });
    const pointerChange=()=>setLocked(document.pointerLockElement===canvas);
    document.addEventListener('pointerlockchange',pointerChange);
    if(realtime.isOpen())watch();
    const watchRetry=window.setTimeout(()=>{if(!recent.current&&!closed)watch();},800);
    let lastInput=0;
    const interval=window.setInterval(()=>{
      const keys=input.current,m=recent.current;
      if(closed||!m||m.phase!=='playing'||angle.current===null||!realtime.isOpen())return;
      const at=performance.now();
      if(m.physics!=='enhanced' && at-lastInput<160)return;
      lastInput=at;
      const active=document.activeElement===canvas && document.visibilityState==='visible' && !portrait.current;
      const axis=(a:string,b:string)=>active ? Number(keys.has(a))-Number(keys.has(b)):0;
      const yaw=angle.current,f=axis('w','s'),s=axis('d','a');
      const x=Math.cos(yaw)*f-Math.sin(yaw)*s, y=Math.sin(yaw)*f+Math.cos(yaw)*s;
      const norm=Math.max(1,Math.hypot(x,y));
      realtime.relayFrame('relay:input',{channelId,matchId,seq:++sequence.current,x:x/norm,y:y/norm,yaw,tag:active&&queued.current,
        ...(m.physics==='enhanced'?{pitch:pitch.current,jump:active&&jump.current}:{})});
      jump.current=false;
      queued.current=false;
    },85);
    const paint=(at:number)=>{
      const m=recent.current,mine=m?.players.find(p=>p.id===viewerId),dt=last?Math.min(.04,(at-last)/1000):0;
      last=at;
      if(!closed&&mine&&m&&scene&&angle.current!==null){
        const k=input.current;
        angle.current=wrapAngle(angle.current+(Number(k.has('arrowright'))-Number(k.has('arrowleft')))*dt*1.65);
        if(m.physics==='enhanced') pitch.current=Math.max(-pitchLimit,Math.min(pitchLimit,
          pitch.current+(Number(k.has('arrowup'))-Number(k.has('arrowdown')))*dt*1.65));
        const visual=m.players.map(p=>{
          const old=shown.get(p.id);
          // Smooth the received positions visually. The server still owns all
          // movement and tags. A large correction (respawn) snaps immediately.
          const k=1-Math.exp(-dt*20);
          const next=old&&Math.hypot(p.x-old.x,p.y-old.y)<88
            ? {x:old.x+(p.x-old.x)*k,y:old.y+(p.y-old.y)*k,lift:old.lift+((p.lift??0)-old.lift)*k}:{x:p.x,y:p.y,lift:p.lift??0};
          const moved=old ? Math.hypot(next.x-old.x,next.y-old.y) : 0;
          const stride=((old?.stride??0)+Math.min(4,moved)*.15)%(Math.PI*2);
          const gait=Math.sin(stride)*Math.min(1,moved/(Math.max(.001,dt)*45));
          shown.set(p.id,{...next,stride});
          return {...p,...next,gait};

        });
        const camera=visual.find(p=>p.id===viewerId)??mine;
        render(ctx,{arena:m.arena,player:{x:camera.x*arenaScale,y:(eyeHeight+(camera.lift??0))*arenaScale,z:camera.y*arenaScale},yaw:Math.PI/2-angle.current,
          pitch:m.physics==='enhanced'?pitch.current:0,
          tagger:selectedTagger.current,quality:currentQuality.current,frost:mine.team===1,hideTagger:mine.respawnAt!==null,
          targets:visual.filter(p=>p.id!==viewerId).map(p=>({x:p.x*arenaScale,y:(eyeHeight+(p.lift??0))*arenaScale,z:p.y*arenaScale,hit:p.respawnAt!==null,frost:p.team===1,modelYaw:Math.PI/2-p.yaw,gait:p.gait})),
          state:m.phase==='playing'?'playing':'ended',remaining:0,pulse:Math.max(0,(pulse.current-at)/1000)},canvas.width,canvas.height,scene);
      }
      raf=requestAnimationFrame(paint);
    };
    raf=requestAnimationFrame(paint);canvas.focus();
    return ()=>{
      closed=true;clearTimeout(watchRetry);clearInterval(interval);cancelAnimationFrame(raf);
      stopFrame();dataFrame();status();document.removeEventListener('pointerlockchange',pointerChange);
      realtime.relayFrame('relay:leave',{channelId,matchId});
      if(document.pointerLockElement===canvas)document.exitPointerLock();
    };
  },[channelId,matchId,viewerId]);
  function tag() {
    const m=recent.current;
    if(m?.phase==='playing' && m.players.find(p=>p.id===viewerId)?.respawnAt===null) {
      queued.current=true;pulse.current=performance.now()+190;
    }
  }
  async function mouse() {
    const canvas=node.current;
    if (!canvas) return;
    if(document.pointerLockElement===canvas){document.exitPointerLock();return;}
    canvas.focus();
    try { await canvas.requestPointerLock();setMouseError(false); } catch {setMouseError(true);}
  }
  return <RelaySurface standalone={standalone} closeLabel="Back to lobby" title={mapName ? `Relay · ${mapName}` : "Relay · Team Tag"} description="Local graphics, server-owned positions and score." onClose={onClose}>
    <div className="tc-relay">
      <div className="tc-relay-toolbar">
        <RelayTaggerPicker value={tagger} onChange={value=>{selectedTagger.current=value;setTagger(value);}}/>
        <RelayGraphics value={quality} onChange={setQuality}/>
        <Button type="button" tone="quiet" aria-pressed={retro} onClick={()=>{setRetro(v=>!v);node.current?.focus();}}>Retro filter</Button>
        {!ui.touch && typeof document.exitPointerLock==='function' && !result ? <Button type="button" tone="quiet" aria-pressed={locked} onClick={()=>void mouse()}>Mouse aim</Button>:null}
      </div>
      <VersusHud score={scores}/>
      {disconnected?<Notice tone="info">{disconnected}</Notice>:null}
      {mouseError?<Notice tone="info">Mouse capture is unavailable. Use the arrow keys to aim.</Notice>:null}
      {ui.locked?<LandscapePrompt/>:null}
      <div hidden={ui.locked} className="tc-relay-stage" data-retro={retro?'on':'off'}>
        <canvas aria-label="Versus field" aria-describedby="tc-relay-match-controls" width={width} height={height} ref={node} tabIndex={0}
          onBlur={()=>{input.current.clear();queued.current=false;jump.current=false;}}
          onPointerMove={touchLook.onPointerMove} onLostPointerCapture={touchLook.onLostPointerCapture}
          onPointerDown={event=>{if(!touchLook.onPointerDown(event)&&event.pointerType==='mouse'&&event.button===0){node.current?.focus();tag();}}}
          onMouseMove={event=>{
            if(document.pointerLockElement!==node.current||angle.current===null)return;
            angle.current=wrapAngle(angle.current+event.movementX*.006);
            if(enhanced)pitch.current=Math.max(-pitchLimit,Math.min(pitchLimit,pitch.current-event.movementY*.006));
          }}
          onKeyDown={event=>{
            if(event.altKey||event.metaKey||event.ctrlKey)return;
            const key=event.key.toLowerCase();
            if(!['w','a','s','d','arrowleft','arrowright',' '].includes(key) &&
              !(enhanced&&['j','arrowup','arrowdown'].includes(key)))return;
            if(key==='j'&&!event.repeat)jump.current=true;
            event.preventDefault();input.current.add(key);
            if(key===' '&&!event.repeat)tag();
          }}
          onKeyUp={event=>input.current.delete(event.key.toLowerCase())}/>
        {ui.touch&&!ui.locked&&!result?<RelayTouch change={touchMove} tag={()=>{node.current?.focus({preventScroll:true});tag();}}
          jump={enhanced?()=>{node.current?.focus({preventScroll:true});jump.current=true;}:undefined}/>:null}
      </div>
      <p className="tb-muted" id="tc-relay-match-controls" hidden={ui.touch}>WASD moves. Aim with arrows or Mouse aim; Space or click tags. {enhanced?'J jumps. Up and Down look vertically.':''}</p>
      {ui.touch&&!ui.locked?<p className="tb-muted">Drag the arena to aim. Use the arrows to move and Tag to fire.</p>:null}
      {result?<p role="status">{result}</p>:respawning?<p role="status">Respawning…</p>:null}
    </div>
  </RelaySurface>;
}
