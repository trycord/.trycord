import { startClientSceneLoop } from './clientSceneLoop';
import { relayLookDelta } from './relayLook';
import type { RelayRoomPage, RelayRoomScreens } from './relayMenuTypes';
import { useRelayCombatKit, useRelayTagger } from './useRelayTagger';
import { relayKeyAction } from './relayKeys';
import { relayCombatKey, relayCombatSlot, nextRelayCombatSlot, useRelayWheel } from './relayEquipmentKeys';
import { disposeRelayWorld, relayWorldDiagnostics } from './relayWebGL';
import RelayRoundResults from './RelayRoundResults';
import { isRelayLocalMap, relayPracticeMap } from './relayMaps';
import { useEffect, useRef, useState } from 'react';
import RelayGameViewport, { useRelayMenu, useRelayPreference } from './RelayGameViewport';
import RelayTouch, { RelayTouchLayout, neutralTouch, relayMoveAxes, useRelayTouch, useTouchLook } from './RelayTouch';
import RelayGraphics, { useRelayResolution, useRelayGraphics } from './RelayGraphics';
import { RelayFrameMonitor } from './relayRenderDiagnostics';
import { RelayGraphicsDiagnostics, type RelayGraphicsSnapshot } from './RelayGraphicsDiagnostics';
import { PracticeHud, RelayEquipmentHud, rechargeSegments } from './RelayHud';
import RelayMapPicker from './RelayMapPicker';
import RelayTaggerPicker from './RelayTaggerPicker';
import { loadoutProfile, relayRangeLabel } from './relayLoadouts';
import { taggerName, type Tagger } from './relayModels';
import { defaultRelayMap } from './relayMaps';
import { arenaScale, arenaScene, fire, newRound, newSignalRound, relayTouchAimSpeed, render, step, type RelayPracticeFormat } from './relayEngine';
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
  const combat=useRelayCombatKit();
  const equipAt=useRef(-Infinity);
  const [enhanced,setEnhanced]=useRelayPreference('practice.physics',true);
  const [retro,setRetro]=useRelayPreference('retro',false);
  const [tapToTag,setTapToTag]=useRelayPreference('tap.tag',true);
  const [leftHanded,setLeftHanded]=useRelayPreference('touch.leftHanded',false);
  const [aimAssist,setAimAssist]=useRelayPreference('practice.aimAssist',false);
  const [mouseAim,setMouseAim]=useRelayPreference('pointer',true);
  const [reduced,setReduced]=useRelayPreference('motion',window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [contrast,setContrast]=useRelayPreference('contrast',false);
  const [minimap,setMinimap]=useRelayPreference('minimap',true);
  const [practiceFormat,setPracticeFormat]=useState<RelayPracticeFormat>('trial');
  const [mapId,setMapId]=useState(defaultRelayMap.id);
  const enhancedRound=enhanced||isRelayLocalMap(mapId);
  const [unsupported,setUnsupported]=useState(false);
  const lastSummary=useRef({hit:0,total:5,seconds:45,finished:false,format:'trial' as RelayPracticeFormat,tags:0,hits:0,shots:0,energy:5 as number|null,mission:model.current.mission?signalView(model.current.mission,model.current.player,model.current.yaw):null});
  const [summary,setSummary]=useState(lastSummary.current);
  const menu=useRelayMenu(initialPage);
  function mainMenu(){clear();menu.played.current=false;menu.setPage('main');}
  const sound=useRelayAudio(),audio=sound.audio;
  const ui=useRelayTouch();
  const [quality,setQuality]=useRelayGraphics();
  const [tactileSurfaces,setTactileSurfaces]=useRelayPreference('surfaces.tactile',true);
  const [profilePreference,setProfiler]=useRelayPreference('practice.graphicsProfiler',false);
  const [adaptivePreference,setAdaptive]=useRelayPreference('practice.adaptiveResolution',false);
  const profiler=!mission&&profilePreference,adaptive=!mission&&adaptivePreference;
  const [resolutionScale,setResolutionScale]=useState(1);
  const [graphicsReport,setGraphicsReport]=useState<RelayGraphicsSnapshot|null>(null);
  const monitor=useRef(new RelayFrameMonitor());
  const scale=adaptive?resolutionScale:1;
  const {width,height}=useRelayResolution(canvas,quality,scale);
  function resetFrameMonitor(){
    monitor.current=new RelayFrameMonitor();
    setResolutionScale(1);
    setGraphicsReport(null);
  }
  const active=menu.page==='playing'&&!ui.locked;
  function equip(value:Tagger){
    const previous=model.current.tagger??tagger;
    if(value===previous)return;
    combat.select(previous,value);
    if(active)equipAt.current=performance.now();
    model.current.tagger=value;
    setTagger(value);
    refresh();
  }
  useRelayWheel(canvas,active,direction=>equip(combat.resolve(nextRelayCombatSlot(relayCombatSlot(model.current.tagger??tagger),direction))));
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
    const next:typeof lastSummary.current={hit:m.targets.filter(t=>t.hit).length,total:m.targets.length,seconds:Math.ceil(m.remaining),finished:m.state==='ended',format:m.practice?.format??'trial',tags:m.practice?.tags??0,hits:m.practice?.hits??0,shots:m.practice?(m.nextBoltId??0):0,
      energy:rechargeSegments((m.cooldown??0)*1000,m.cooldownCycleMs??loadoutProfile(m.tagger).cycleMs),
      mission:m.mission?signalView(m.mission,m.player,m.yaw):null};
    const last=lastSummary.current;
    if(last.hit!==next.hit||last.seconds!==next.seconds||last.finished!==next.finished||last.format!==next.format||last.tags!==next.tags||last.hits!==next.hits||last.shots!==next.shots||last.energy!==next.energy||JSON.stringify(last.mission)!==JSON.stringify(next.mission)){lastSummary.current=next;setSummary(next);}
  }
  function tag(){
    if(!active||performance.now()-equipAt.current<145)return;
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
    resetFrameMonitor();
    audio.unlock('relay');
    model.current=mission?newSignalRound(enhanced):newRound(mapId,enhanced,menu.page==='practice-setup'?practiceFormat:'trial');model.current.state='playing';
    model.current.tagger=tagger;model.current.quality=quality;model.current.tactileSurfaces=tactileSurfaces;model.current.hideMinimap=!minimap;model.current.suppressFlash=reduced;clear();refresh();
  }
  const setPage=menu.setPage;
  useEffect(()=>{
    const node=canvas.current,ctx=node?.getContext('2d',{alpha:false});
    if(!node||!ctx){setUnsupported(true);return;}
    if(model.current.state==='ready'&&!!model.current.body!==enhancedRound)model.current=mission?newSignalRound(enhanced):newRound(mapId,enhanced);
    model.current.tagger=tagger;model.current.quality=quality;model.current.tactileSurfaces=tactileSurfaces;model.current.hideMinimap=!minimap;
    model.current.suppressFlash=reduced;model.current.preview=!active;
    const scene=arenaScene(model.current.arena??defaultRelayMap);
    if(!active){
      monitor.current.resetWindow();
      const previewLoop=startClientSceneLoop(node,()=>{render(ctx,model.current,width,height,scene);return false;},clear);
      return previewLoop.dispose;
    }
    let hasPainted=false, previouslyFocused=false;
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
        model.current.taggerMotion={timeMs:performance.now(),swapAgeMs:performance.now()-equipAt.current,
          move:Math.min(1,Math.hypot(now.x-x,now.z-z)/Math.max(.004,dt)/3.2),
          strafe:right,turn:axis('arrowright','arrowleft'),reducedMotion:reduced};
        if(now.y>y+.035&&y<1.56)audio.play('jump');
        if(y>1.61&&now.y<1.57)audio.play('landing');
        if(now.y<1.57&&Math.hypot(now.x-x,now.z-z)>.002)audio.play('step');
        if(seconds<=4&&seconds>Math.ceil(model.current.remaining)&&model.current.remaining>0)audio.play('tick');
        refresh();
      }
      if(!focused&&previouslyFocused)monitor.current.resetWindow();
      previouslyFocused=focused;
      if(focused||!hasPainted){
        const observing=focused&&(profiler||adaptive)&&elapsedMs!==null;
        const started=observing?performance.now():0;
        render(ctx,model.current,width,height,scene);
        if(observing){
          const frames=monitor.current.sample(elapsedMs,performance.now()-started,adaptive);
          if(frames){
            if(adaptive&&monitor.current.scale!==scale)setResolutionScale(monitor.current.scale);
            if(profiler)setGraphicsReport({frames,renderer:node.dataset.renderer??'unknown',width,height,scale,
              webgl:relayWorldDiagnostics(node)});
          }
        }
        hasPainted=true;
      }
      if(model.current.state==='ended'){audio.play('finish');menu.played.current=false;setPage('results');return false;}
      return true;
    },clear);
    return loop.dispose;
  },[active,mapId,enhanced,enhancedRound,mission,tagger,quality,tactileSurfaces,width,height,profiler,adaptive,scale,setPage,menu.page,menu.played,minimap,reduced,audio]);
  function choosePracticeMap(id:string){
    model.current=newRound(id,enhanced);setMapId(id);refresh();
  }
  const drillLabel=summary.format==='explore'?'Free exploration':'Shooting range';
  return <RelayGameViewport title={mission?"Signal Recovery":"Relay"} mode={mission?"Solo mission · Ember Yard":"Main Menu"} menu={menu} canvas={canvas}
    rooms={rooms} playEnabled={practiceEnabled} playLabel={mission?"Start Signal Recovery":"Play Practice"} returnFromPause={mainMenu} landscape={ui.locked} touch={ui.touch}
    retro={retro} mouseAim={mouseAim} reducedMotion={reduced} highContrast={contrast} disabled={unsupported}
    onPlay={start} onResume={()=>audio.unlock()} onExit={onClose} equipment={<RelayEquipmentHud name={taggerName[tagger]} range={relayRangeLabel(tagger)} integrity={summary.mission?.integrity??null} energy={summary.energy} kit={combat.kit} active={tagger} onPick={ui.touch?equip:undefined}/>}
    practiceSetup={!mission&&practiceEnabled?<div className="tc-relay-practice-setup">
      <label className="tp-field">Drill
        <select className="ui-input" value={practiceFormat} onChange={event=>setPracticeFormat(event.currentTarget.value as RelayPracticeFormat)}>
          <option value="trial">Timed target trial</option>
          <option value="range">Shooting range</option>
          <option value="explore">Free exploration</option>
        </select>
      </label>
      <p className="tb-muted">{practiceFormat==='explore'?'Walk the arena without targets or a timer.':
        practiceFormat==='range'?'Targets reset after a tag. Track accuracy without a clock.':'Clear the targets before time runs out.'}</p>
      <RelayMapPicker practice value={mapId} onChange={choosePracticeMap}/>
    </div>:undefined}
    hud={<>{summary.mission?<RelaySignalHud view={summary.mission} seconds={summary.seconds} arm={arm}/>:summary.format==='trial'?<PracticeHud {...summary}/>:
      <div className="tc-relay-score is-solo" aria-label="Practice drill">
        <div><span className="tc-relay-score-label">{drillLabel}</span>
          {summary.format==='range'?<strong>{summary.tags} {summary.tags===1?'target':'targets'} · {summary.shots ? Math.round(summary.hits*100/summary.shots) : 0}% accuracy</strong>:
            <strong>No timer</strong>}
        </div>
      </div>}{profiler?<RelayGraphicsDiagnostics report={graphicsReport}/>:null}</>}
    notice={unsupported?<span role="alert">This device could not open the game canvas.</span>:null}
    results={replay=>summary.mission?<RelaySignalResults view={summary.mission} seconds={summary.seconds} replay={ui.locked?undefined:replay} exit={mainMenu}/>:<RelayRoundResults result={{kind:'practice',hit:summary.hit,total:summary.total,
      secondsLeft:summary.seconds,mapName:relayPracticeMap(mapId).name}} onReplay={ui.locked?undefined:replay} onExit={mainMenu} exitLabel="Back to main menu"/>}
    loadout={<>{!mission&&practiceEnabled?<RelayMapPicker practice value={mapId} disabled={menu.played.current&&!summary.finished} onChange={choosePracticeMap}/>:null}
      <RelayTaggerPicker value={tagger} onChange={equip}/></>}
    settings={[
      {label:'Graphics',content:<><RelayGraphics value={quality} onChange={value=>{setQuality(value);resetFrameMonitor();}}/>
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={tactileSurfaces}
          onChange={event=>{setTactileSurfaces(event.currentTarget.checked);resetFrameMonitor();}}/> Detailed surface lighting (High / Ultra)</label>
        {!mission?<><label className="tc-game-setting-toggle"><input type="checkbox" checked={adaptive}
          onChange={event=>{setAdaptive(event.currentTarget.checked);resetFrameMonitor();}}/> Adaptive resolution (Practice)</label>
        <p className="tb-muted">Changes only the number of pixels drawn, never the chosen quality preset.</p>
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={profiler}
          onChange={event=>{setProfiler(event.currentTarget.checked);setGraphicsReport(null);}}/> Local graphics profiler</label></>:null}
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={retro} onChange={event=>setRetro(event.currentTarget.checked)}/> Retro filter</label></>},
      {label:'Controls',content:<><label className="tc-game-setting-toggle"><input type="checkbox" checked={mouseAim} onChange={event=>setMouseAim(event.currentTarget.checked)}/> Capture mouse on Play or Resume</label>
        {ui.touch?<><label className="tc-game-setting-toggle"><input type="checkbox" checked={tapToTag}
          onChange={event=>setTapToTag(event.currentTarget.checked)}/> Tap the arena to fire</label>
        <RelayTouchLayout leftHanded={leftHanded} onChange={setLeftHanded}/>
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={aimAssist}
          onChange={event=>setAimAssist(event.currentTarget.checked)}/> Practice aim assist (slows aim near visible targets)</label></>:null}
        <label className="tc-game-setting-toggle"><input type="checkbox" disabled={isRelayLocalMap(mapId)||(menu.played.current&&!summary.finished)} checked={enhancedRound} onChange={event=>setEnhanced(event.currentTarget.checked)}/> Enhanced physics for next round</label></>},
      {label:'Audio',content:<RelayAudioSettings sound={sound}/>},
      {label:'Interface',content:<label className="tc-game-setting-toggle"><input type="checkbox" checked={minimap} onChange={event=>setMinimap(event.currentTarget.checked)}/> Show minimap</label>},
      {label:'Accessibility',content:<><label className="tc-game-setting-toggle"><input type="checkbox" checked={reduced} onChange={event=>setReduced(event.currentTarget.checked)}/> Reduce visual motion</label>
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={contrast} onChange={event=>setContrast(event.currentTarget.checked)}/> Stronger HUD contrast</label></>},
    ]}
    help={<dl className="tc-game-help"><dt>Move</dt><dd>WASD or drag the thumbstick</dd><dt>Aim</dt><dd>Arrow keys, captured mouse, or drag</dd><dt>Fire</dt><dd>F, Enter, click, or the Fire button</dd><dt>Switch gear</dt><dd>1 primary · 2 sidearm · 3 melee · Q previous · scroll to cycle</dd>{mission?<><dt>Objective</dt><dd>Reach each uplink in order. Press E or tap Link station, then stay in range. Repeat at the extraction pad.</dd></>:null}<dt>Jump</dt><dd>Space or Jump with Enhanced physics</dd><dt>Menu</dt><dd>Escape or tap Menu</dd></dl>}
    controls={active&&ui.touch?<RelayTouch leftHanded={leftHanded} move={next=>{if(next.right||next.forward)canvas.current?.focus({preventScroll:true});stick.current=next;}}
      tag={tag} jump={enhancedRound?()=>{canvas.current?.focus({preventScroll:true});jump.current=true;}:undefined}/>:null}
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
        const slot=relayCombatKey(key);
        if(slot){event.preventDefault();if(!event.repeat)equip(combat.resolve(slot));return;}
        const action=relayKeyAction(key,enhancedRound);
        if(!action)return;
        event.preventDefault();
        if(action==='move')keys.current.add(key);
        else if(!event.repeat){
          if(action==='jump')jump.current=true;
          else tag();
        }
      }} onKeyUp={event=>keys.current.delete(event.key.toLowerCase())}/>}/>
}
