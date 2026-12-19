import { lazy,Suspense,useCallback,useEffect,useRef,useState } from 'react';
import { AetherGameBoot,AetherGameStage } from './AetherGameStage';
import ScraplineResearchPanel from './ScraplineResearchPanel';
import {earnScraplineResearch,lockedScraplineParts,readScraplineResearch,unlockScraplineResearch,type ResearchAward} from './scraplineResearch';
import ScraplineGaragePanel from './ScraplineGaragePanel';
import { changeScraplineGarage,readScraplineGarage,scraplineGarageKey,scraplineGarageDraftKey,type ScraplineGarageChange } from './scraplineGarage';
import type { ScraplineWorkshopScene } from './scraplineWorkshopScene';
import { inspectScraplineBlueprint } from './scraplineAssembly';
import type { ScraplineStorage } from './scraplineHostStorage';
import './scrapline-title.css';

const Workshop=lazy(()=>import('./ScraplineWorkshop'));

type Destination='workshop'|'practice'|'combat';
type Panel='garage'|'settings'|'research';
type TitleOption={label:string;detail:string} & ({to:Destination}|{panel:Panel}|{exit:true});
const entries:readonly TitleOption[]=[
  {label:'Workshop',detail:'Build a machine',to:'workshop'},
  {label:'Play',detail:'Local skirmish',to:'combat'},
  {label:'Practice',detail:'Proving grounds',to:'practice'},
  {label:'Garage',detail:'Manage chassis slots',panel:'garage'},
  {label:'Technology',detail:'Research parts',panel:'research'},
  {label:'Settings',detail:'Presentation',panel:'settings'},
  {label:'Exit',detail:'Return to Activities',exit:true},
];
const motionKey='trycord.scrapline.menu-motion';
function readLocal(storage:ScraplineStorage|null,key:string){
  try{return storage?.getItem(key)??null;}catch{return null;}
}

export default function ScraplineTitle({blueprintKey,onExit,storage}:{blueprintKey?:string;onExit:()=>void;storage:ScraplineStorage|null}){
  const [destination,setDestination]=useState<Destination|null>(null);
  const [panel,setPanel]=useState<Panel|null>(null);
  const [motion,setMotion]=useState(()=>readLocal(storage,motionKey)!=='off');
  const [sceneState,setSceneState]=useState<'loading'|'ready'|'fallback'>('loading');
  const bay=useRef<HTMLDivElement>(null),returnFocus=useRef<HTMLButtonElement|null>(null);
  const initialFocus=useRef<HTMLButtonElement>(null),backFocus=useRef<HTMLButtonElement>(null);
  const [garage,setGarage]=useState(()=>readScraplineGarage(blueprintKey,storage));
  const active=garage.slots.find(slot=>slot.id===garage.active)??garage.slots[0]!;
  const saved=active.build;
  const [research,setResearch]=useState(()=>readScraplineResearch(blueprintKey,storage));
  const [researchMessage,setResearchMessage]=useState('');
  const award=useCallback((event:ResearchAward)=>{
    const next=earnScraplineResearch(blueprintKey,storage,event);
    if(next)setResearch(next);
    return !!next;
  },[blueprintKey,storage]);
  const locked=saved?lockedScraplineParts(saved,research):[];
  const deployable=!!saved&&inspectScraplineBlueprint(saved).combatReady&&!locked.length;
  const activeKey=blueprintKey?scraplineGarageDraftKey(blueprintKey,active.id):undefined;
  const hangarBuild=useRef(saved??[]),hangarScene=useRef<ScraplineWorkshopScene|undefined>(undefined);
  hangarBuild.current=saved??[];
  useEffect(()=>{
    if(destination||!blueprintKey)return;
    return storage?.subscribe?.(key=>{
      if(key===null||key===blueprintKey+':research:1')setResearch(readScraplineResearch(blueprintKey,storage));
      if(key===null||key===blueprintKey||key===scraplineGarageKey(blueprintKey)||
        key.startsWith(blueprintKey+':garage:blueprint:1:'))setGarage(readScraplineGarage(blueprintKey,storage));
    });
  },[blueprintKey,destination,storage]);
  useEffect(()=>{
    hangarScene.current?.setBlueprint(saved??[]);
    hangarScene.current?.fit();
  },[saved]);
  function garageChange(change:ScraplineGarageChange){
    const result=changeScraplineGarage(blueprintKey,change,storage);
    if(!result.ok)return result.message;
    setGarage(result.garage);
    return '';
  }
  function returnToTitle(){
    setGarage(readScraplineGarage(blueprintKey,storage));
    setDestination(null);
  }
  useEffect(()=>{
    if(destination)return;
    const host=bay.current;if(!host)return;
    const stop=new AbortController();
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame=0,last=0;
    setSceneState('loading');
    void import('./scraplineWorkshopScene').then(async ({openScraplineWorkshopScene})=>{
      if(stop.signal.aborted)return;
      const view=await openScraplineWorkshopScene(host,{
        signal:stop.signal,presentation:true,onError:()=>{if(!stop.signal.aborted)setSceneState('fallback');},
      });
      if(stop.signal.aborted){view.dispose();return;}
      hangarScene.current=view;
      view.setBlueprint(hangarBuild.current);
      setSceneState('ready');
      function drift(now:number){
        if(stop.signal.aborted)return;
        if(!last)last=now;
        if(now-last>=33){
          if(!document.hidden&&!reduced.matches)view.orbit(Math.min(now-last,75)*.000075,0);
          last=now;
        }
        frame=requestAnimationFrame(drift);
      }
      if(motion&&!reduced.matches)frame=requestAnimationFrame(drift);
    }).catch(()=>{if(!stop.signal.aborted)setSceneState('fallback');});
    return()=>{stop.abort();cancelAnimationFrame(frame);hangarScene.current=undefined;};
  },[destination,motion]);
  useEffect(()=>{
    if(destination)return;
    if(panel)backFocus.current?.focus();
    else (returnFocus.current?.isConnected?returnFocus.current:initialFocus.current)?.focus();
  },[panel,destination]);
  function toggleMotion(){
    const next=!motion;
    setMotion(next);
    try{storage?.setItem(motionKey,next?'on':'off');}catch{}
  }
  if(destination)return <Suspense fallback={<AetherGameBoot title="Scrapline"/>}>
    <Workshop key={activeKey} blueprintKey={activeKey} storage={storage} onExit={returnToTitle}
      initialMode={destination==='workshop'?undefined:destination==='practice'?'test':'combat'}
      initialBlueprint={saved??undefined} research={research} onResearchAward={award}/>
  </Suspense>;
  return <AetherGameStage title="Scrapline launch bay" className="sc-title" onEscape={panel?()=>setPanel(null):undefined}
    scene={<div ref={bay} className="sc-title-scene" data-renderer={sceneState==='ready'?'webgl2':sceneState}/>}
    screen={<div className="sc-title-interface">
      <div className="sc-title-mast"><span className="sc-title-logomark" aria-hidden="true">▰</span><span>AETHER<span> // </span>DESKTOP DIVISION</span></div>
      <div className="sc-title-content">
        <p className="sc-title-eyebrow"><span aria-hidden="true"/> ASSEMBLY BAY 07</p>
        <h1>SCRAPLINE<span>.</span></h1>
        <p className="sc-title-tagline">Build it from scrap. Put it on the line.</p>
        {!panel?<nav aria-label="Scrapline main menu" className="sc-title-options">
          {entries.map((entry,i)=><button key={entry.label} ref={i===0?initialFocus:undefined} type="button" aria-label={entry.label} aria-description={'to' in entry&&entry.to==='combat'&&!deployable?(locked.length?'Research these skirmish parts: '+locked.join(', '):'Save a powered chassis with an upright PIP-2 in the Workshop'):entry.detail}
            disabled={'to' in entry&&entry.to==='combat'&&!deployable} onClick={event=>{
            returnFocus.current=event.currentTarget;
            if('exit' in entry)onExit();
            else if('to' in entry)setDestination(entry.to);
            else setPanel(entry.panel);
          }}>
            <span className="sc-title-number">{String(i+1).padStart(2,'0')}</span>
            <strong>{entry.label}</strong><small>{entry.detail}</small><span className="sc-title-arrow" aria-hidden="true">›</span>
          </button>)}
        </nav>:<section className={panel==='garage'?'sc-title-panel sc-title-garage-panel':panel==='research'?'sc-title-panel sc-title-garage-panel sc-title-research':'sc-title-panel'} aria-label="Menu details">
          <h2>{panel==='garage'?'Garage':panel==='research'?'Technology':'Settings'}</h2>
          {panel==='garage'?<ScraplineGaragePanel garage={garage} onChange={garageChange} onOpen={()=>setDestination('workshop')}/>:panel==='research'?<>
            <ScraplineResearchPanel state={research} onUnlock={id=>{
              const next=unlockScraplineResearch(blueprintKey,storage,id);
              if(next){setResearch(next);setResearchMessage('Research unlocked.');}
              else setResearchMessage('Research could not be saved in this browser.');
            }}/>
            <div className="sc-research-cert" role="status">{researchMessage}</div>
          </>:<label><input type="checkbox" checked={motion} onChange={toggleMotion}/> Animate launch-bay camera</label>}
          <button type="button" ref={backFocus} onClick={()=>setPanel(null)}>Back to launch bay</button>
        </section>}
      </div>
      <footer className="sc-title-footer"><span>ASSEMBLY DIVISION</span>
        <span>{sceneState==='fallback'?'3D hangar unavailable on this device':saved?'SAVED CHASSIS ON DECK':'ASSEMBLY PAD CLEAR'}</span>
      </footer>
    </div>}/>
}
