import { useEffect, useRef, useState } from 'react';
import { Button, Notice } from '../../ui/primitives';
import RelaySurface from './RelaySurface';
import RelayGraphics, { renderSize, useRelayGraphics } from './RelayGraphics';
import { PracticeHud } from './RelayHud';
import RelayTouch, { LandscapePrompt, useRelayTouch, useTouchLook } from './RelayTouch';
import RelayMapPicker from './RelayMapPicker';
import RelayTaggerPicker from './RelayTaggerPicker';
import type { Tagger } from './relayModels';
import { defaultRelayMap } from './relayMaps';
import { arenaScene, fire, newRound, render, step } from './relayEngine';
import './relay-practice.css';

export default function RelayPractice({onClose,standalone=false}:{onClose:()=>void;standalone?:boolean}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const model=useRef(newRound(undefined,true));
  const jump=useRef(false);
  const keys=useRef(new Set<string>());
  const [tagger,setTagger]=useState<Tagger>('carbine');
  const [enhanced,setEnhanced]=useState(true);
  const [mapId,setMapId]=useState(defaultRelayMap.id);
  const [retro,setRetro]=useState(true);
  const [running,setRunning]=useState(false);
  const [unsupported,setUnsupported]=useState(false);
  const [mouseLocked,setMouseLocked]=useState(false);
  const [mouseError,setMouseError]=useState(false);
  const lastSummary=useRef({hit:0,total:5,seconds:45,finished:false});
  const [summary,setSummary]=useState(lastSummary.current);
  const ui=useRelayTouch();
  const [quality,setQuality]=useRelayGraphics();
  const {width,height}=renderSize(quality);
  const touchLook=useTouchLook((dx,dy)=>{if(running)step(model.current,0,0,0,dx*.009,-dy*.009);});
  useEffect(()=>{if(ui.locked){keys.current.clear();jump.current=false;}},[ui.locked]);
  function touchTag(){canvas.current?.focus({preventScroll:true});fire(model.current);refresh();}
  function touchMove(key:string,down:boolean){
    if(down){canvas.current?.focus({preventScroll:true});keys.current.add(key);}
    else keys.current.delete(key);
  }
  function refresh() {
    const m=model.current;
    const next={hit:m.targets.filter(t=>t.hit).length,total:m.targets.length,seconds:Math.ceil(m.remaining),finished:m.state==='ended'};
    const last=lastSummary.current;
    if(last.hit!==next.hit||last.seconds!==next.seconds||last.finished!==next.finished){lastSummary.current=next;setSummary(next);}
  }
  function start() {
    model.current=newRound(mapId,enhanced);model.current.tagger=tagger;model.current.quality=quality;model.current.state='playing';
    keys.current.clear();jump.current=false;setRunning(true);refresh();canvas.current?.focus();
  }
  async function toggleMouseAim() {
    const node=canvas.current;
    if (!node || !running) return;
    if (document.pointerLockElement===node) { document.exitPointerLock(); return; }
    setMouseError(false);
    node.focus();
    try { await node.requestPointerLock(); }
    catch { setMouseError(true); }
  }
  useEffect(()=>{
    const node=canvas.current;
    const sync=()=>setMouseLocked(document.pointerLockElement===node);
    const error=()=>setMouseError(true);
    document.addEventListener('pointerlockchange',sync);
    node?.addEventListener('pointerlockerror',error);
    return ()=>{
      document.removeEventListener('pointerlockchange',sync);
      node?.removeEventListener('pointerlockerror',error);
      if(document.pointerLockElement===node) document.exitPointerLock();
    };
  },[]);
  useEffect(()=>{
    const node=canvas.current,ctx=node?.getContext('2d',{alpha:false});
    if(!node||!ctx){setUnsupported(true);return;}
    model.current.tagger=tagger;model.current.quality=quality;
    const scene=arenaScene(model.current.arena??defaultRelayMap);
    render(ctx,model.current,width,height,scene);
    if(!running)return;
    let frame=0,last=0;
    const update=(now:number)=>{
      const dt=last?(now-last)/1000:0;last=now;
      const k=keys.current, active=document.visibilityState==='visible' && document.activeElement===node && !ui.locked;
      const axis=(pos:string,neg:string)=>Number(k.has(pos))-Number(k.has(neg));
      if(active) {
        step(model.current,dt,axis('w','s'),axis('d','a'),axis('arrowright','arrowleft')*Math.min(dt,.08)*1.8,
          axis('arrowup','arrowdown')*Math.min(dt,.08)*1.65,dt>0&&jump.current);
        if(dt>0)jump.current=false;
        refresh();
        render(ctx,model.current,width,height,scene);
      }
      if(model.current.state==='ended'){if(document.pointerLockElement===node)document.exitPointerLock();setRunning(false);return;}
      frame=requestAnimationFrame(update);
    };
    frame=requestAnimationFrame(update);
    return ()=>cancelAnimationFrame(frame);
  },[running,mapId,enhanced,tagger,quality,width,height,ui.locked]);
  return <RelaySurface standalone={standalone} title="Relay Practice" description="Solo target practice. It runs on your device; there is no multiplayer match or leaderboard." onClose={onClose}>
    <div className="tc-relay">
      <RelayMapPicker value={mapId} disabled={running} onChange={id=>{model.current=newRound(id,enhanced);setMapId(id);refresh();}}/>
      <div className="tc-relay-toolbar">
        <RelayTaggerPicker value={tagger} onChange={setTagger}/>
        <RelayGraphics value={quality} onChange={setQuality}/>
        <Button type="button" tone="quiet" disabled={running} aria-pressed={enhanced} onClick={()=>{
          model.current=newRound(mapId,!enhanced);setEnhanced(v=>!v);refresh();
        }}>Enhanced physics</Button>
        <Button type="button" onClick={start} disabled={unsupported||ui.locked}>{running?'Restart':summary.finished?'Play again':'Start practice'}</Button>
        <Button type="button" tone="quiet" aria-pressed={retro} onClick={()=>{setRetro(v=>!v);if(running)canvas.current?.focus();}}>Retro filter</Button>
        {running && !ui.touch && typeof document.exitPointerLock==='function' ? <Button type="button" tone="quiet"
          aria-pressed={mouseLocked} onClick={()=>void toggleMouseAim()}>Mouse aim</Button> : null}
      </div>
      <PracticeHud {...summary}/>
      {mouseError?<Notice tone="info">Mouse capture is unavailable here. You can still aim with the arrow keys.</Notice>:null}
      {unsupported?<Notice tone="bad">This device could not open the game canvas.</Notice>:null}
      {ui.locked?<LandscapePrompt/>:null}
      <div hidden={ui.locked} className="tc-relay-stage" data-retro={retro?'on':'off'}>
        <canvas width={width} height={height} ref={canvas} tabIndex={0} aria-label="Practice field" aria-describedby="tc-relay-guide"
          onBlur={()=>{keys.current.clear();jump.current=false;}}
          onMouseMove={event=>{
            if(!running || document.pointerLockElement!==canvas.current) return;
            step(model.current,0,0,0,event.movementX*.006,-event.movementY*.006);
          }}
          onPointerMove={touchLook.onPointerMove} onLostPointerCapture={touchLook.onLostPointerCapture}
          onPointerDown={(event)=>{if(!touchLook.onPointerDown(event)&&event.pointerType==='mouse'&&event.button===0)touchTag();}}
          onKeyDown={event=>{
            if(!running||event.ctrlKey||event.metaKey||event.altKey) return;
            const key=event.key.toLowerCase();
            if(!['a','d','w','s','arrowleft','arrowright',' '].includes(key) &&
              !(enhanced&&['j','arrowup','arrowdown'].includes(key)))return;
            if(key==='j'&&!event.repeat)jump.current=true;
            event.preventDefault();keys.current.add(key);
            if(key===' '&&!event.repeat){fire(model.current);refresh();}
          }}
          onKeyUp={event=>keys.current.delete(event.key.toLowerCase())}/>
        {ui.touch&&!ui.locked&&running?<RelayTouch change={touchMove} tag={touchTag} jump={enhanced?()=>{canvas.current?.focus({preventScroll:true});jump.current=true;}:undefined}/>:null}
      </div>
      <p className="tb-muted" id="tc-relay-guide" hidden={ui.touch}>WASD moves. Left and right arrows turn, or enable Mouse aim. Space or click tags a drone. The clock pauses if you leave the field. {enhanced?'J jumps. Up and Down look vertically.':''}</p>
      {ui.touch&&!ui.locked?<p className="tb-muted">Drag the arena to aim. Use the arrows to move and Tag to fire.</p>:null}
      {summary.finished?<p role="status">{summary.hit===summary.total?'Relay clear.':'Time up.'} {summary.hit} of {summary.total} tagged.</p>:null}
    </div>
  </RelaySurface>;
}
