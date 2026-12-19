import { lazy, Suspense, useEffect, useRef, useState, type ReactNode, type RefObject, type CSSProperties } from 'react';
import { DEFAULT_HUD, normalizeRelayHud, readRelayHud, saveRelayHud, type RelayHudPreferences } from './relayHudPreferences';
import { LandscapePrompt } from './RelayTouch';
import type { RelayRoomPage, RelayRoomScreens } from './relayMenuTypes';
import './relay-game-viewport.css';

const RelayOperativeInspector=lazy(()=>import('./RelayOperativeInspector'));

type Page=RelayRoomPage|'main'|'paused'|'playing'|'settings'|'loadout'|'help'|'results'|'practice-setup'|'operatives';
type SettingGroup={label:string;content:ReactNode};
export function useRelayMenu(initial:Page='main'){
  const [page,setPage]=useState<Page>(initial);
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

function HudControls({ value, change }: { value: RelayHudPreferences; change: (next: RelayHudPreferences) => void }) {
  const edit = (field: keyof RelayHudPreferences, next: unknown) => change(normalizeRelayHud({ ...value, [field]: next }));
  return <fieldset className="tc-game-hud-settings">
    <legend>HUD and crosshair</legend>
    <label className="tc-game-range"><span>HUD scale</span>
      <input type="range" min={75} max={125} step={5} value={value.scale} aria-label="HUD scale" aria-valuetext={value.scale + '%'}
        onChange={event => edit('scale', event.currentTarget.valueAsNumber)} />
      <output aria-hidden="true">{value.scale}%</output>
    </label>
    <label className="tc-game-range"><span>HUD opacity</span>
      <input type="range" min={50} max={100} step={5} value={value.opacity} aria-label="HUD opacity" aria-valuetext={value.opacity + '%'}
        onChange={event => edit('opacity', event.currentTarget.valueAsNumber)} />
      <output aria-hidden="true">{value.opacity}%</output>
    </label>
    <label className="tc-game-range"><span>Crosshair shape</span>
      <select className="ui-input" value={value.crosshair} onChange={event => edit('crosshair', event.currentTarget.value)}>
        <option value="cross">Cross</option><option value="dot">Dot</option><option value="ring">Ring</option>
      </select>
    </label>
    <label className="tc-game-range"><span>Crosshair color</span>
      <select className="ui-input" value={value.color} onChange={event => edit('color', event.currentTarget.value)}>
        <option value="warm">Warm white</option><option value="white">White</option><option value="mint">Mint</option>
      </select>
    </label>
    <div className="tc-game-hud-preview" aria-hidden="true">
      <span className="tc-game-crosshair" data-shape={value.crosshair} data-color={value.color} />
    </div>
    <button type="button" className="tc-game-menu-action" onClick={() => change({ ...DEFAULT_HUD })}>Reset HUD and crosshair</button>
  </fieldset>;
}

export default function RelayGameViewport({title,mode,menu,canvas,stage,settings,loadout,help,hud,notice,overlay,landscape,touch,retro,mouseAim,
  onPlay,onResume,onExit,onGameKey,controls,reducedMotion,highContrast,equipment,results,disabled=false,rooms,playEnabled=true,playLabel,exitLabel,returnFromPause,practiceSetup}:{
  title:string;mode:string;menu:ReturnType<typeof useRelayMenu>;canvas:RefObject<HTMLCanvasElement|null>;
  stage:ReactNode;settings:SettingGroup[];rooms?:RelayRoomScreens;playEnabled?:boolean;playLabel?:string;exitLabel?:string;returnFromPause?:()=>void;loadout?:ReactNode;practiceSetup?:ReactNode;help:ReactNode;hud:ReactNode;notice?:ReactNode;overlay?:ReactNode;
  landscape:boolean;touch:boolean;retro:boolean;mouseAim:boolean;reducedMotion:boolean;highContrast:boolean;
  onPlay:()=>void;onResume?:()=>void;onExit:()=>void;onGameKey?:(key:string)=>boolean;controls?:ReactNode;equipment?:ReactNode;results?:(replay:()=>void)=>ReactNode;disabled?:boolean;
}){
  const {page,setPage,played}=menu;
  const [group,setGroup]=useState(0);
  const [hudPreferences, setHudPreferences] = useState(readRelayHud);
  const changeHud = (value: RelayHudPreferences) => { setHudPreferences(value); saveRelayHud(value); };
  const displayGroups = settings.some(setting => setting.label === 'Interface')
    ? settings : [...settings, { label: 'Interface', content: null }];
  const activeSetting = displayGroups[group];
  const hudStyle = {
    '--relay-hud-scale': hudPreferences.scale / 100,
    '--relay-hud-opacity': hudPreferences.opacity / 100,
  } as CSSProperties;
  const [captureIssue,setCaptureIssue]=useState(false);
  const view=useRef<HTMLElement>(null);
  const expanded=useRef<'embedded'|'expanded'|'native'>('embedded');
  const [display,setDisplay]=useState(expanded.current);
  const updateDisplay=(mode:typeof expanded.current)=>{expanded.current=mode;setDisplay(mode);};
  useEffect(()=>{
    const target=view.current;
    const sync=()=>{
      if(document.fullscreenElement===target)updateDisplay('native');
      else if(expanded.current==='native')updateDisplay('embedded');
    };
    document.addEventListener('fullscreenchange',sync);
    return ()=>{
      document.removeEventListener('fullscreenchange',sync);
      if(document.fullscreenElement===target)void document.exitFullscreen?.().catch(()=>{});
    };
  },[]);
  async function toggleFullscreen(){
    const target=view.current;
    if(!target)return;
    if(expanded.current!=='embedded'){
      if(document.fullscreenElement===target)await document.exitFullscreen?.().catch(()=>{});
      else updateDisplay('embedded');
      return;
    }
    if(typeof target.requestFullscreen==='function'){
      try{
        await target.requestFullscreen();
        if(document.fullscreenElement===target){
          if(touch){
            const orientation=screen.orientation as ScreenOrientation&{lock?:(value:string)=>Promise<void>};
            void orientation?.lock?.('landscape').catch(()=>{});
          }
          return;
        }
      }catch{ /* A viewport-sized layer also works when iOS blocks element fullscreen. */ }
    }
    if(target.isConnected)updateDisplay('expanded');
  }
  const first=useRef<HTMLButtonElement>(null);
  const menuContent=useRef<HTMLDivElement>(null);
  const lockedBefore=useRef(false);
  const visiblePage=page==='playing'&&landscape?'paused':page;
  const hasOverlay=Boolean(overlay);
  const playing=visiblePage==='playing'&&!hasOverlay;
  useEffect(()=>{if(landscape&&page==='playing')setPage('paused');},[landscape,page,setPage]);
  useEffect(()=>{
    if(playing)return;
    const frame=requestAnimationFrame(()=>{
      const resultTitle = visiblePage === 'results'
        ? menuContent.current?.querySelector<HTMLElement>('[data-relay-results-heading]') : null;
      const target = hasOverlay ? view.current?.querySelector<HTMLButtonElement>('.tc-round-buy button:not(:disabled)')
        : resultTitle ?? (first.current&&!first.current.disabled ? first.current
          : menuContent.current?.querySelector<HTMLButtonElement>('button:not(:disabled)'));
      target?.focus({preventScroll:true});
    });
    return ()=>cancelAnimationFrame(frame);
  },[playing,visiblePage,hasOverlay]);
  useEffect(()=>{
    const update=()=>{
      const locked=!!canvas.current&&document.pointerLockElement===canvas.current;
      if(lockedBefore.current&&!locked)setPage(value=>value==='playing'?'paused':value);
      lockedBefore.current=locked;
    };
    document.addEventListener('pointerlockchange',update);
    return ()=>document.removeEventListener('pointerlockchange',update);
  },[canvas,setPage]);
  useEffect(()=>{
    if(canvas.current&&document.pointerLockElement===canvas.current&&(!playing||touch)){
      if (touch&&playing) lockedBefore.current=false;
      document.exitPointerLock?.();
    }
  },[playing,canvas,touch]);
  function release(){
    if(canvas.current&&document.pointerLockElement===canvas.current)document.exitPointerLock?.();
  }
  function play(resume:boolean){
    if(landscape||disabled)return;
    setCaptureIssue(false);
    if(!resume){onPlay();played.current=true;}else onResume?.();
    setPage('playing');
    canvas.current?.focus({preventScroll:true});
    if(mouseAim&&!touch&&canvas.current&&document.pointerLockElement!==canvas.current){
      try{
        if(typeof canvas.current.requestPointerLock!=='function'){setCaptureIssue(true);return;}
        const result=canvas.current.requestPointerLock();
        if(result)void result.then(()=>{
          if(document.pointerLockElement===canvas.current)lockedBefore.current=true;
        }).catch(()=>setCaptureIssue(true));
      }catch{setCaptureIssue(true);}
    }
  }
  const goBack=()=>setPage(played.current?'paused':'main');
  const nav=(name:string,run:()=>void)=><button type="button" className="tc-game-menu-action" onClick={run}>{name}</button>;
  const settingsPage=visiblePage==='settings', loadoutPage=visiblePage==='loadout', helpPage=visiblePage==='help';
  const operativesPage=visiblePage==='operatives';
  const setupPage=visiblePage==='practice-setup'&&!!practiceSetup;
  const roomPage=visiblePage==='versus'||visiblePage==='quick' ? rooms?.[visiblePage] : undefined;
  const resultsPage=visiblePage==='results'&&!!results;
  const liveMatch = mode === 'Team Tag' || mode === 'Round Tag';
  const heading = roomPage ? roomPage.title : visiblePage === 'main' ? title : visiblePage === 'paused'
    ? (liveMatch ? 'Controls paused' : 'Paused') : settingsPage ? 'Settings' : loadoutPage ? 'Loadout' : setupPage ? 'Practice setup' : operativesPage ? 'Operative Lab' : 'Controls';
  return <section className="tc-game-viewport" ref={view} data-display={display} data-input-mode={touch?"touch":"mouse"} data-game-viewport data-no-interface-sound aria-label={title} data-retro={retro?'on':'off'}
    data-motion={reducedMotion?'still':'normal'} data-contrast={highContrast?'high':'normal'}
    onContextMenu={event=>event.preventDefault()}
    onDragStart={event=>event.preventDefault()}
    onKeyDownCapture={event=>{
      const target=event.target as HTMLElement;
      if(!event.repeat&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!target.closest('input,textarea,select,[contenteditable="true"]')&&
        onGameKey?.(event.key.toLowerCase())){event.preventDefault();event.stopPropagation();return;}
      if(event.key==='Tab'&&display!=='embedded'){
        const items=[...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), input:not(:disabled), [tabindex="0"]')];
        if(items.length&&event.shiftKey&&document.activeElement===items[0]){event.preventDefault();items.at(-1)?.focus();}
        else if(items.length&&!event.shiftKey&&document.activeElement===items.at(-1)){event.preventDefault();items[0]?.focus();}
        return;
      }
      if(event.key!=='Escape'||event.repeat||hasOverlay)return;
      event.preventDefault();event.stopPropagation();
      if(playing){setPage('paused');release();}
      else if(roomPage){
        menuContent.current?.querySelector<HTMLButtonElement>('[data-relay-menu-back]:not(:disabled)')?.click();
      }
      else if(settingsPage||loadoutPage||helpPage||setupPage||operativesPage)goBack();
      else if(display!=='embedded')void toggleFullscreen();
      else if(resultsPage){
        const back = menuContent.current?.querySelector<HTMLButtonElement>('[data-relay-results-exit]:not(:disabled)');
        if(back) back.click();
        else onExit();
      }
      else if(visiblePage==='paused')play(true);
    }}>
    <div className="tc-game-canvas">{stage}</div>
    {playing ? <>
      <div className="tc-game-hud" style={hudStyle}>{hud}</div>
      <span className="tc-game-crosshair" data-shape={hudPreferences.crosshair} data-color={hudPreferences.color} aria-hidden="true" />
      {equipment?<div className="tc-game-equipment" style={hudStyle}>{equipment}</div>:null}
      <button type="button" className="tc-game-pause" aria-keyshortcuts="Escape" onClick={()=>{setPage('paused');release();}}>Menu</button>
      {controls}
      {captureIssue?<p className="tc-game-notice" role="status">Mouse capture unavailable. Arrow keys still work.</p>:null}
    </>:null}
    {overlay&&!resultsPage?overlay:null}
    {notice&&!resultsPage?<div className="tc-game-event">{notice}</div>:null}
    {!playing&&!hasOverlay ? <div className="tc-game-menu">
      <div className={"tc-game-menu-content"+(roomPage?" tc-game-room-content":"")} ref={menuContent}>
        {!resultsPage?<header className="tc-game-menu-head">
          <p className="tc-game-kicker"><span aria-hidden="true" />Relay <span className="tc-game-mode">{mode}</span></p>
          <h2>{heading}</h2>
          {visiblePage === 'paused' && liveMatch ? <p className="tc-game-menu-note">Your controls are paused. The match is still running.</p> : null}
        </header>:null}
        {landscape&&!roomPage?<LandscapePrompt/>:null}
        {roomPage ? roomPage.render(goBack) : resultsPage ? results(()=>play(false)) : settingsPage ? <>
          <div className="tc-game-settings-nav" role="group" aria-label="Settings categories">
            {displayGroups.map(({label},index)=><button type="button" key={label} aria-pressed={group===index} onClick={()=>setGroup(index)}>{label}</button>)}
          </div>
          {activeSetting ? <section className="tc-game-settings" aria-label={activeSetting.label}>
            <h3>{activeSetting.label}</h3>
            {activeSetting.content}
            {activeSetting.label === 'Interface' ? <HudControls value={hudPreferences} change={changeHud} /> : null}
          </section> : <p>No settings are available here.</p>}
          <button ref={first} type="button" className="tc-game-menu-action" onClick={goBack}>Back</button>
        </>:operativesPage ? <>
          <Suspense fallback={<p role="status">Opening Operative Lab…</p>}><RelayOperativeInspector /></Suspense>
          <button ref={first} type="button" className="tc-game-menu-action" onClick={goBack}>Back</button>
        </>:setupPage ? <>
          <div className="tc-game-settings">{practiceSetup}</div>
          <div className="tc-game-menu-nav">
            <button type="button" className="tc-game-menu-action is-primary" disabled={landscape||disabled} onClick={()=>play(false)} ref={first}>Start session</button>
            <button type="button" className="tc-game-menu-action" onClick={goBack}>Back</button>
          </div>
        </>:loadoutPage||helpPage ? <>
          <div className="tc-game-settings">{loadoutPage?loadout:help}</div>
          <button ref={first} type="button" className="tc-game-menu-action" onClick={goBack}>Back</button>
        </>:<div className="tc-game-menu-nav">
          {playEnabled?<button ref={first} type="button" className="tc-game-menu-action is-primary" disabled={landscape||disabled} onClick={()=>play(visiblePage==='paused')}>
            {visiblePage==='paused'?'Resume':playLabel??'Play'}
          </button>:null}
          {visiblePage==='main'&&practiceSetup?nav('Practice setup',()=>setPage('practice-setup')):null}
          {visiblePage==='main'&&rooms?.versus?nav(rooms.versus.label,()=>setPage('versus')):null}
          {visiblePage==='main'&&rooms?.quick?nav(rooms.quick.label,()=>setPage('quick')):null}
          {loadout?nav('Loadout',()=>setPage('loadout')):null}
          {visiblePage==='main'?nav('Operative Lab',()=>setPage('operatives')):null}
          {nav('Settings',()=>{setGroup(0);setPage('settings');})}
          {nav(visiblePage==='paused'?'Controls':'How to Play',()=>setPage('help'))}
          {nav(display==='embedded'?'Fullscreen':'Exit fullscreen',()=>void toggleFullscreen())}
          <button type="button" className="tc-game-menu-action tc-game-menu-exit" onClick={()=>{release();if(visiblePage==='paused'&&returnFromPause)returnFromPause();else onExit();}}>
            {visiblePage==='paused'?(returnFromPause?'Return to Main Menu':'Return to Lobby'):exitLabel??'Return to Activity Lobby'}
          </button>
        </div>}
      </div>
    </div>:null}
  </section>;
}
