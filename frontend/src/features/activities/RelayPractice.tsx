import { startClientSceneLoop } from './clientSceneLoop';
import { relayLookDelta } from './relayLook';
import type { RelayRoomPage, RelayRoomScreens } from './relayMenuTypes';
import { useRelayTagger } from './useRelayTagger';
import { relayKeyAction } from './relayKeys';
import { disposeRelayWorld } from './relayWebGL';
import RelayRoundResults from './RelayRoundResults';
import { relayMap } from './relayMaps';
import { useEffect, useRef, useState } from 'react';
import RelayGameViewport, { useRelayMenu, useRelayPreference } from './RelayGameViewport';
import RelayTouch, { RelayTouchLayout, neutralTouch, relayMoveAxes, useRelayTouch, useTouchLook } from './RelayTouch';
import RelayGraphics, { useRelayResolution, useRelayGraphics } from './RelayGraphics';
import { PracticeHud, RelayEquipmentHud, rechargeSegments } from './RelayHud';
import RelayMapPicker from './RelayMapPicker';
import RelayTaggerPicker from './RelayTaggerPicker';
import { loadoutProfile, relayRangeLabel } from './relayLoadouts';
import { taggerName } from './relayModels';
import { defaultRelayMap } from './relayMaps';
import { arenaScale, arenaScene, fire, newRound, newSignalRound, relayTouchAimSpeed, render, step } from './relayEngine';
import { useRelayAudio } from './relayAudio';
import RelayAudioSettings from './RelayAudioSettings';
import './relay-practice.css';
import {armSignal,signalView} from './relaySignalMission';
import {RelaySignalHud,RelaySignalResults} from './RelaySignalHud';

export default function RelayPractice({onClose,rooms,initialPage='main',practiceEnabled=true,mode='practice'}:{
  onClose:()=>void;rooms?:RelayRoomScreens;initialPage?:RelayRoomPage|'main';practiceEnabled?:boolean;mode?:'practice'|'signal-recovery';
}) {
  const mission=mode==='signal-recovery';
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{const surface=canvas.current;return ()=>{if(surface)disposeRelayWorld(surface);};},[]);
  const model=useRef(mission?newSignalRound(true):newRound(undefined,true));
  const keys=useRef(new Set<string>());
  const stick=useRef(neutralTouch);
  const jump=useRef(false);
  const [tagger,setTagger]=useRelayTagger();
  const [enhanced,setEnhanced]=useRelayPreference('practice.physics',true);
  const [retro,setRetro]=useRelayPreference('retro',true);
  const [tapToTag,setTapToTag]=useRelayPreference('tap.tag',true);
  const [leftHanded,setLeftHanded]=useRelayPreference('touch.leftHanded',false);
  const [aimAssist,setAimAssist]=useRelayPreference('practice.aimAssist',false);
  const [mouseAim,setMouseAim]=useRelayPreference('pointer',true);
  const [reduced,setReduced]=useRelayPreference('motion',window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [contrast,setContrast]=useRelayPreference('contrast',false);
  const [minimap,setMinimap]=useRelayPreference('minimap',true);
  const [mapId,setMapId]=useState(defaultRelayMap.id);
  const [unsupported,setUnsupported]=useState(false);
  const lastSummary=useRef({hit:0,total:5,seconds:45,finished:false,energy:5 as number|null,mission:model.current.mission?signalView(model.current.mission,model.current.player,model.current.yaw):null});
  const [summary,setSummary]=useState(lastSummary.current);
  const menu=useRelayMenu(initialPage);
  function mainMenu(){clear();menu.played.current=false;menu.setPage('main');}
  const sound=useRelayAudio(),audio=sound.audio;
  const ui=useRelayTouch();
  const [quality,setQuality]=useRelayGraphics();
  const {width,height}=useRelayResolution(canvas,quality);
  const active=menu.page==='playing'&&!ui.locked;
  const touchLook=useTouchLook((dx,dy)=>{
    if(!active)return;
    const speed=aimAssist?relayTouchAimSpeed(model.current):1;
    const look=relayLookDelta(dx,dy,.009*speed,'camera');
    step(model.current,0,0,0,look.yaw,look.pitch);
  },()=>{if(tapToTag)tag();});
  function clear(){keys.current.clear();stick.current=neutralTouch;jump.current=false;}
  useEffect(()=>{if(!active)clear();},[active]);
  useEffect(()=>{audio.setPlaying(active);return ()=>audio.setPlaying(false);},[audio,active]);
  function refresh() {
    const m=model.current;
    const next={hit:m.targets.filter(t=>t.hit).length,total:m.targets.length,seconds:Math.ceil(m.remaining),finished:m.state==='ended',
      energy:rechargeSegments((m.cooldown??0)*1000,loadoutProfile(m.tagger).cycleMs),
      mission:m.mission?signalView(m.mission,m.player,m.yaw):null};
    const last=lastSummary.current;
    if(last.hit!==next.hit||last.seconds!==next.seconds||last.finished!==next.finished||last.energy!==next.energy||JSON.stringify(last.mission)!==JSON.stringify(next.mission)){lastSummary.current=next;setSummary(next);}
  }
  function tag(){
    if(!active)return;
    canvas.current?.focus({preventScroll:true});
    if(fire(model.current))audio.play('tag');
    refresh();
  }
  function arm(){
    const m=model.current; if(!active||!m.mission)return;
    canvas.current?.focus({preventScroll:true});
    if(armSignal(m.mission,m.player))refresh();
  }
  function start() {
    audio.unlock('relay');
    model.current=mission?newSignalRound(enhanced):newRound(mapId,enhanced);model.current.state='playing';
    model.current.tagger=tagger;model.current.quality=quality;model.current.hideMinimap=!minimap;model.current.suppressFlash=reduced;clear();refresh();
  }
  const setPage=menu.setPage;
  useEffect(()=>{
    const node=canvas.current,ctx=node?.getContext('2d',{alpha:false});
    if(!node||!ctx){setUnsupported(true);return;}
    if(model.current.state==='ready'&&!!model.current.body!==enhanced)model.current=mission?newSignalRound(enhanced):newRound(mapId,enhanced);
    model.current.tagger=tagger;model.current.quality=quality;model.current.hideMinimap=!minimap;
    model.current.suppressFlash=reduced;model.current.preview=!active;
    const scene=arenaScene(model.current.arena??defaultRelayMap);
    if(!active){
      const previewLoop=startClientSceneLoop(node,()=>{render(ctx,model.current,width,height,scene);return false;},clear);
      return previewLoop.dispose;
    }
    let hasPainted=false;
    const loop=startClientSceneLoop(node,({elapsedMs})=>{
      const dt=(elapsedMs??0)/1000;
      const k=keys.current, focused=document.visibilityState==='visible'&&document.activeElement===node;
      const axis=(pos:string,neg:string)=>Number(k.has(pos))-Number(k.has(neg));
      if(focused) {
        const {x,z,y}=model.current.player;
        const seconds=Math.ceil(model.current.remaining);
        const {forward,right}=relayMoveAxes(k,stick.current);
        step(model.current,dt,forward,right,axis('arrowright','arrowleft')*Math.min(dt,.08)*1.8,
          axis('arrowup','arrowdown')*Math.min(dt,.08)*1.65,dt>0&&jump.current);
        if(dt>0)jump.current=false;
        if(model.current.boltImpacts?.some(event=>event.kind==='target'))audio.play('confirm');
        const impact=model.current.boltImpacts?.[0];
        if(impact)audio.play('impact',{source:{x:impact.x*arenaScale,z:impact.y*arenaScale},
          listener:{x:model.current.player.x,z:model.current.player.z,yaw:model.current.yaw}});
        const now=model.current.player;
        model.current.taggerMotion={timeMs:performance.now(),
          move:Math.min(1,Math.hypot(now.x-x,now.z-z)/Math.max(.004,dt)/3.2),
          strafe:right,turn:axis('arrowright','arrowleft'),reducedMotion:reduced};
        if(now.y>y+.035&&y<1.56)audio.play('jump');
        if(y>1.61&&now.y<1.57)audio.play('landing');
        if(now.y<1.57&&Math.hypot(now.x-x,now.z-z)>.002)audio.play('step');
        if(seconds<=4&&seconds>Math.ceil(model.current.remaining)&&model.current.remaining>0)audio.play('tick');
        refresh();
      }
      if(focused||!hasPainted){render(ctx,model.current,width,height,scene);hasPainted=true;}
      if(model.current.state==='ended'){audio.play('finish');menu.played.current=false;setPage('results');return false;}
      return true;
    },clear);
    return loop.dispose;
  },[active,mapId,enhanced,mission,tagger,quality,width,height,setPage,menu.page,menu.played,minimap,reduced,audio]);
  return <RelayGameViewport title={mission?"Signal Recovery":"Relay"} mode={mission?"Solo mission · Ember Yard":"Main Menu"} menu={menu} canvas={canvas}
    rooms={rooms} playEnabled={practiceEnabled} playLabel={mission?"Start Signal Recovery":"Play Practice"} returnFromPause={mainMenu} landscape={ui.locked} touch={ui.touch}
    retro={retro} mouseAim={mouseAim} reducedMotion={reduced} highContrast={contrast} disabled={unsupported}
    onPlay={start} onResume={()=>audio.unlock()} onExit={onClose} equipment={<RelayEquipmentHud name={taggerName[tagger]} range={relayRangeLabel(tagger)} integrity={summary.mission?.integrity??null} energy={summary.energy}/>}
    hud={summary.mission?<RelaySignalHud view={summary.mission} seconds={summary.seconds} arm={arm}/>:<PracticeHud {...summary}/>}
    notice={unsupported?<span role="alert">This device could not open the game canvas.</span>:null}
    results={replay=>summary.mission?<RelaySignalResults view={summary.mission} seconds={summary.seconds} replay={ui.locked?undefined:replay} exit={mainMenu}/>:<RelayRoundResults result={{kind:'practice',hit:summary.hit,total:summary.total,
      secondsLeft:summary.seconds,mapName:relayMap(mapId).name}} onReplay={ui.locked?undefined:replay} onExit={mainMenu} exitLabel="Back to main menu"/>}
    loadout={<>{!mission&&practiceEnabled?<RelayMapPicker value={mapId} disabled={menu.played.current&&!summary.finished} onChange={id=>{model.current=newRound(id,enhanced);setMapId(id);refresh();}}/>:null}
      <RelayTaggerPicker value={tagger} onChange={setTagger}/></>}
    settings={[
      {label:'Graphics',content:<><RelayGraphics value={quality} onChange={setQuality}/>
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={retro} onChange={event=>setRetro(event.currentTarget.checked)}/> Retro filter</label></>},
      {label:'Controls',content:<><label className="tc-game-setting-toggle"><input type="checkbox" checked={mouseAim} onChange={event=>setMouseAim(event.currentTarget.checked)}/> Capture mouse on Play or Resume</label>
        {ui.touch?<><label className="tc-game-setting-toggle"><input type="checkbox" checked={tapToTag}
          onChange={event=>setTapToTag(event.currentTarget.checked)}/> Tap the arena to fire</label>
        <RelayTouchLayout leftHanded={leftHanded} onChange={setLeftHanded}/>
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={aimAssist}
          onChange={event=>setAimAssist(event.currentTarget.checked)}/> Practice aim assist (slows aim near visible targets)</label></>:null}
        <label className="tc-game-setting-toggle"><input type="checkbox" disabled={menu.played.current&&!summary.finished} checked={enhanced} onChange={event=>setEnhanced(event.currentTarget.checked)}/> Enhanced physics for next round</label></>},
      {label:'Audio',content:<RelayAudioSettings sound={sound}/>},
      {label:'Interface',content:<label className="tc-game-setting-toggle"><input type="checkbox" checked={minimap} onChange={event=>setMinimap(event.currentTarget.checked)}/> Show minimap</label>},
      {label:'Accessibility',content:<><label className="tc-game-setting-toggle"><input type="checkbox" checked={reduced} onChange={event=>setReduced(event.currentTarget.checked)}/> Reduce visual motion</label>
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={contrast} onChange={event=>setContrast(event.currentTarget.checked)}/> Stronger HUD contrast</label></>},
    ]}
    help={<dl className="tc-game-help"><dt>Move</dt><dd>WASD or drag the thumbstick</dd><dt>Aim</dt><dd>Arrow keys, captured mouse, or drag</dd><dt>Fire</dt><dd>F, Enter, click, or the Fire button</dd>{mission?<><dt>Objective</dt><dd>Reach each uplink in order. Press E or tap Link station, then stay in range. Repeat at the extraction pad.</dd></>:null}<dt>Jump</dt><dd>Space or Jump with Enhanced physics</dd><dt>Menu</dt><dd>Escape or tap Menu</dd></dl>}
    controls={active&&ui.touch?<RelayTouch leftHanded={leftHanded} move={next=>{if(next.right||next.forward)canvas.current?.focus({preventScroll:true});stick.current=next;}}
      tag={tag} jump={enhanced?()=>{canvas.current?.focus({preventScroll:true});jump.current=true;}:undefined}/>:null}
    stage={<canvas width={width} height={height} ref={canvas} tabIndex={active?0:-1} aria-label={mission?"Signal Recovery field":"Practice field"} onBlur={clear}
      onMouseMove={event=>{
        if(!active||document.pointerLockElement!==canvas.current)return;
        const look=relayLookDelta(event.movementX,event.movementY,.006,'camera');
        step(model.current,0,0,0,look.yaw,look.pitch);
      }}
      onPointerMove={touchLook.onPointerMove} onLostPointerCapture={touchLook.onLostPointerCapture}
      onPointerUp={touchLook.onPointerUp} onPointerCancel={touchLook.onPointerCancel} onPointerLeave={touchLook.onPointerLeave}
      onPointerDown={event=>{if(active&&!touchLook.onPointerDown(event)&&event.pointerType==='mouse'&&event.button===0)tag();}}
      onKeyDown={event=>{
        if(!active||event.ctrlKey||event.metaKey||event.altKey)return;
        const key=event.key.toLowerCase();
        if(mission&&key==='e'){event.preventDefault();if(!event.repeat)arm();return;}
        const action=relayKeyAction(key,enhanced);
        if(!action)return;
        event.preventDefault();
        if(action==='move')keys.current.add(key);
        else if(!event.repeat){
          if(action==='jump')jump.current=true;
          else tag();
        }
      }} onKeyUp={event=>keys.current.delete(event.key.toLowerCase())}/>}/>
}
