import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { LandscapePrompt } from './RelayTouch';
import './relay-game-viewport.css';

type Page='main'|'paused'|'playing'|'settings'|'loadout'|'help';
type SettingGroup={label:string;content:ReactNode};
export function useRelayMenu(){
  const [page,setPage]=useState<Page>('main');
  const played=useRef(false);
  return {page,setPage,played};
}
export function useRelayPreference(key:string, fallback:boolean){
  const name='trycord.relay.'+key;
  const [value,setValue]=useState(()=>{
    try {const saved=localStorage.getItem(name);return saved===null?fallback:saved==='on';}
    catch{return fallback;}
  });
  const choose=(flag:boolean)=>{
    setValue(flag);
    try{localStorage.setItem(name,flag?'on':'off');}catch{/* session-only fallback */}
  };
  return [value,choose] as const;
}

export default function RelayGameViewport({title,mode,menu,canvas,stage,settings,loadout,help,hud,notice,landscape,touch,retro,mouseAim,
  onPlay,onResume,onExit,controls,reducedMotion,highContrast,equipment,disabled=false}:{
  title:string;mode:string;menu:ReturnType<typeof useRelayMenu>;canvas:RefObject<HTMLCanvasElement|null>;
  stage:ReactNode;settings:SettingGroup[];loadout?:ReactNode;help:ReactNode;hud:ReactNode;notice?:ReactNode;
  landscape:boolean;touch:boolean;retro:boolean;mouseAim:boolean;reducedMotion:boolean;highContrast:boolean;
  onPlay:()=>void;onResume?:()=>void;onExit:()=>void;controls?:ReactNode;equipment?:string;disabled?:boolean;
}){
  const {page,setPage,played}=menu;
  const [group,setGroup]=useState(0);
  const [captureIssue,setCaptureIssue]=useState(false);
  const first=useRef<HTMLButtonElement>(null);
  const lockedBefore=useRef(false);
  const visiblePage=page==='playing'&&landscape?'paused':page;
  const playing=visiblePage==='playing';
  useEffect(()=>{if(landscape&&page==='playing')setPage('paused');},[landscape,page,setPage]);
  useEffect(()=>{
    if(playing)return;
    const frame=requestAnimationFrame(()=>first.current?.focus({preventScroll:true}));
    return ()=>cancelAnimationFrame(frame);
  },[playing,visiblePage]);
  useEffect(()=>{
    const update=()=>{
      const locked=document.pointerLockElement===canvas.current;
      if(lockedBefore.current&&!locked)setPage(value=>value==='playing'?'paused':value);
      lockedBefore.current=locked;
    };
    document.addEventListener('pointerlockchange',update);
    return ()=>document.removeEventListener('pointerlockchange',update);
  },[canvas,setPage]);
  useEffect(()=>{
    if(!playing&&canvas.current&&document.pointerLockElement===canvas.current)document.exitPointerLock?.();
  },[playing,canvas]);
  function release(){
    if(canvas.current&&document.pointerLockElement===canvas.current)document.exitPointerLock?.();
  }
  function play(resume:boolean){
    if(landscape||disabled)return;
    setCaptureIssue(false);
    if(!resume){onPlay();played.current=true;}else onResume?.();
    setPage('playing');
    canvas.current?.focus({preventScroll:true});
    if(mouseAim&&!touch&&document.pointerLockElement!==canvas.current){
      try{
        const result=canvas.current?.requestPointerLock?.();
        if(result)void result.catch(()=>setCaptureIssue(true));
      }catch{setCaptureIssue(true);}
    }
  }
  const goBack=()=>setPage(played.current?'paused':'main');
  const nav=(name:string,run:()=>void,large=false)=><button type="button" className={'tc-game-menu-action'+(large?' is-primary':'')} onClick={run}>{name}</button>;
  const settingsPage=visiblePage==='settings', loadoutPage=visiblePage==='loadout', helpPage=visiblePage==='help';
  return <section className="tc-game-viewport" data-no-interface-sound aria-label={title} data-retro={retro?'on':'off'}
    data-motion={reducedMotion?'still':'normal'} data-contrast={highContrast?'high':'normal'}
    onKeyDownCapture={event=>{
      if(event.key!=='Escape'||event.repeat)return;
      event.preventDefault();event.stopPropagation();
      if(playing){setPage('paused');release();}
      else if(settingsPage||loadoutPage||helpPage)goBack();
      else if(visiblePage==='paused')play(true);
    }}>
    <div className="tc-game-canvas">{stage}</div>
    {playing ? <>
      <div className="tc-game-hud">{hud}</div>
      {equipment?<p className="tc-game-equipment">{equipment}</p>:null}
      <button type="button" className="tc-game-pause" data-touch={touch?'yes':'no'} onClick={()=>{setPage('paused');release();}}>Menu</button>
      {controls}
      {captureIssue?<p className="tc-game-notice" role="status">Mouse capture unavailable. Arrow keys still work.</p>:null}
    </>:null}
    {notice?<div className="tc-game-event">{notice}</div>:null}
    {!playing ? <div className="tc-game-menu">
      <div className="tc-game-menu-content">
        <p className="tc-game-kicker">RELAY / {mode}</p>
        <h2>{visiblePage==='main'?title:visiblePage==='paused'?'Paused':settingsPage?'Settings':loadoutPage?'Loadout':'Controls'}</h2>
        {landscape?<LandscapePrompt/>:null}
        {settingsPage ? <>
          <div className="tc-game-settings-nav" role="group" aria-label="Settings categories">
            {settings.map(({label},index)=><button type="button" key={label} aria-pressed={group===index} onClick={()=>setGroup(index)}>{label}</button>)}
          </div>
          <div className="tc-game-settings">{settings[group]?.content}</div>
          <button ref={first} type="button" className="tc-game-menu-action" onClick={goBack}>Back</button>
        </>:loadoutPage||helpPage ? <>
          <div className="tc-game-settings">{loadoutPage?loadout:help}</div>
          <button ref={first} type="button" className="tc-game-menu-action" onClick={goBack}>Back</button>
        </>:<div className="tc-game-menu-nav">
          <button ref={first} type="button" className="tc-game-menu-action is-primary" disabled={landscape||disabled} onClick={()=>play(visiblePage==='paused')}>
            {visiblePage==='paused'?'Resume':'Play'}
          </button>
          {loadout?nav('Loadout',()=>setPage('loadout')):null}
          {nav('Settings',()=>{setGroup(0);setPage('settings');})}
          {nav(visiblePage==='paused'?'Controls':'How to Play',()=>setPage('help'))}
          {nav(visiblePage==='paused'?'Return to Lobby':'Return to Activity Lobby',()=>{release();onExit();})}
        </div>}
      </div>
    </div>:null}
  </section>;
}
