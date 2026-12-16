import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { advanceCampaign, advanceCampaignDay, campaignDate, CAMPAIGN_CALENDAR, CAMPAIGN_LIMITS, CAMPAIGN_RULES, createCampaign, loadCampaign,
  projectCampaign, saveCampaign, submitOrder, type CampaignState, type CampaignView, type Order,
} from '../../../../backend/src/services/activities/andromeda/campaign.mjs';
import { GALAXY_LIMITS, GALAXY_SHAPES, type GalaxyShape } from '../../../../backend/src/services/activities/andromeda/galaxy.mjs';
import type { SpaceInk, SpaceLines, SpaceObject, SpaceScene } from './clientSpaceRenderer';
import { createAndromedaStellarScene, miningStationPosition, MINING_STATION_VISUAL_ID } from './andromedaStellarScene';
import { makeAndromedaPlanetSurface } from './andromedaPlanetSurface';
import { makeAndromedaGalaxyAtmosphere } from './andromedaGalaxyAtmosphere';
import { AetherGameStage } from './AetherGameStage';
import { AndromedaEconomyLedger } from './AndromedaEconomyLedger';
import { ActivityNativeDisplayButton } from './ActivityViewport';
import './andromeda-activity.css';

const names={surveyor:'Surveyor',colonyVessel:'Colony vessel',foundry:'Foundry',
  surveyNetwork:'Survey network',industrialEcology:'Industrial ecology'};
const districtNames={agriculture:'Agriculture',housing:'Housing',industry:'Industry',research:'Research campus'};
const description: Partial<Record<string,string>>={
  surveyNetwork:'Improves survey speed.', industrialEcology:'Unlocks foundries.',
  foundry:'Adds 8 alloy income per month.',
};
const issues: Record<string,string> = {
  DEPOSIT_REQUIRED:'Select a surveyed mineral deposit.', CONSTRUCTION_SHIP_REQUIRED:'Select your construction ship.',
  CONSTRUCTION_ROUTE_REQUIRED:'No known route to this deposit.', STATION_POWER_CHANGED:'You already changed station power this month.',
  MINING_STATION_REQUIRED:'This system has no mining station.', MINING_UNAVAILABLE:'Orbital mining is unavailable in this legacy campaign.', MINING_STATION_EXISTS:'This system already has a mining station.',
  COLONY_REQUIRED:'Select a colony you own.', DISTRICT_LIMIT:'This colony is at its district limit.', TOO_LATE:'Construction would finish after the campaign ends.',
  SURVEY_IN_PROGRESS:'A surveyor is already on its way to that system.', INVALID_SYSTEM:'Select an available system.', NOT_ON_FRONTIER:'Choose a system on your survey frontier.',
  NOT_COLONIZABLE:'Survey this system before colonizing it.', SYSTEM_OCCUPIED:'That system is already occupied.',
  SHIP_REQUIRED:'Build the appropriate ship first.', QUEUE_BUSY:'This queue is already working on an order.',
  INSUFFICIENT_RESOURCES:'Not enough resources for this order.', TECHNOLOGY_REQUIRED:'Research the prerequisite first.',
};

function systemName(id:number) { return 'System ' + String(id+1).padStart(3,'0'); }
function notice(kind:string,value:string|number) {
  switch(kind){
    case 'explored': return 'Surveyed ' + systemName(Number(value));
    case 'colonized': return 'Established a colony in ' + systemName(Number(value));
    case 'colonizationConflict': return 'Another empire reached ' + systemName(Number(value)) + ' first';
    case 'miningStationBuilt': return 'Mining station completed in ' + systemName(Number(value));
    case 'districtBuilt': return 'District completed on ' + systemName(Number(value));
    case 'produced': return 'Built ' + (names[value as keyof typeof names] ?? 'equipment');
    default: return 'Researched ' + (names[value as keyof typeof names] ?? 'technology');
  }
}
const galaxyColors={
  home:[.34,.83,.76], rival:[.96,.52,.24], frontier:[.34,.46,.66], observed:[.58,.73,.96],
} as const satisfies Record<string,SpaceInk>;
type SpaceRenderer=Awaited<ReturnType<typeof import('./clientSpaceRenderer')['mountClientSpaceRenderer']>>;
function GalaxyMap({view,selected,select,shape,seed,renderScale,focusVersion,orderMining,miningCost,miningAffordable,dayOfMonth}:{
  view:CampaignView;selected:number|null;select:(id:number)=>void;shape:GalaxyShape;seed:string;renderScale:number;focusVersion:number;
  orderMining:(order:Order)=>void;miningCost:string;miningAffordable:boolean;dayOfMonth:number;
}) {
  const [mapMode,setMapMode]=useState<'political'|'survey'>('political');
  const [stellarId,setStellarId]=useState<number|null>(null);
  const [selectedBody,setSelectedBody]=useState<string|null>(null);
  const [shipPreview,setShipPreview]=useState(false);
  const [constructorSelected,selectConstructor]=useState(false);
  const [graphics,setGraphics]=useState<'loading'|'ready'|'unavailable'>('loading');
  const unavailable=graphics==='unavailable';
  const [attempt,setAttempt]=useState(0);
  const viewport=useRef<HTMLDivElement>(null);
  const mapTools=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const tools=mapTools.current, stage=tools?.closest<HTMLElement>('.tc-andromeda');
    if(!tools||!stage||typeof ResizeObserver==='undefined')return;
    const measure=()=>stage.style.setProperty('--space-chart-height',tools.offsetHeight+'px');
    const observer=new ResizeObserver(measure);
    observer.observe(tools);measure();
    return ()=>{observer.disconnect();stage.style.removeProperty('--space-chart-height');};
  },[]);
  const renderer=useRef<SpaceRenderer>(undefined);
  const pick=useRef<(id:string)=>void>(()=>{});
  pick.current=id=>{
    if(stellarId===null)select(Number(id));
    else setSelectedBody(id);
  };
  const extent=Math.max(1,view.extent);
  const atmosphere=useMemo(()=>makeAndromedaGalaxyAtmosphere(shape,extent,seed),[shape,extent,seed]);
  const systems=useMemo(()=>new Map(view.systems.map(s=>{
    const owner='owner' in s?s.owner:null;
    const status=mapMode==='survey'?(s.visibility==='frontier'?'frontier':'observed'):owner===view.factionId?'home':owner?'rival':s.visibility==='frontier'?'frontier':'observed';
    const elevation=(((Math.imul(s.id+1,0x45d9f3b)>>>17)&511)/511-.5)*extent*.36;
    return [s.id,{...s,id:String(s.id),at:{x:s.x,y:elevation,z:s.y},radius:extent*(status==='home'?.017:.011),color:galaxyColors[status]}];
  })),[view.systems,view.factionId,extent,mapMode]);
  const stellarSystem=stellarId===null?undefined:systems.get(stellarId);
  const stellar=useMemo(()=>stellarSystem
    ?createAndromedaStellarScene(Number(stellarSystem.id),`${stellarSystem.x},${stellarSystem.y}`):undefined,
    [stellarSystem?.id,stellarSystem?.x,stellarSystem?.y]);
  const body=stellar?.bodies.find(item=>item.id===selectedBody);
  const station=view.miningStations.find(item=>item.systemId===stellarId);
  const deposit=view.miningDeposits.find(item=>item.systemId===stellarId);
  const constructionShip=view.constructionShip;
  const assignment=constructionShip?.assignment;
  const atSite=assignment?.systemId===stellarId?assignment:undefined;
  const belt=stellar?.belts[0];
  const homeOrbit=stellar?.bodies.find(item=>item.kind==='terrestrial')?.at;
  const {stationVisual,depositVisual,constructorVisual,extras}=useMemo(()=>{
    const hasStation=!!station||atSite?.phase==='build';
    const site=belt&&miningStationPosition(belt);
    const stationVisual:SpaceObject|undefined=hasStation&&site?{
      id:MINING_STATION_VISUAL_ID,at:site,radius:1.04,
      color:station?.online?[.33,.86,.72]:[.86,.52,.24],
      station:station?(station.online?'active':'offline'):'building',
    }:undefined;
    const depositVisual:SpaceObject|undefined=deposit&&site&&!hasStation?{
      id:deposit.id,at:{...site,y:0},radius:1.44,color:[.9,.65,.25],utility:'mining-deposit',
    }:undefined;
    const dock=site&&assignment?{x:site.x+2.9,y:site.y+.25,z:site.z+1.6}:
      homeOrbit&&{x:homeOrbit.x+.65,y:homeOrbit.y+2.35,z:homeOrbit.z};
    const constructorVisual:SpaceObject|undefined=constructionShip&&constructionShip.systemId===stellarId&&dock?{
      id:constructionShip.id,at:dock,radius:.72,color:[.84,.64,.36],utility:'construction-ship',
    }:undefined;
    return {stationVisual,depositVisual,constructorVisual,
      extras:[stationVisual,depositVisual,constructorVisual].filter((object):object is SpaceObject=>!!object)};
  },[station,atSite,belt,deposit,assignment,homeOrbit,constructionShip,stellarId]);
  const stationSelected=selectedBody===MINING_STATION_VISUAL_ID&&!!stationVisual;
  const depositSelected=selectedBody===deposit?.id;
  const miningJob=view.jobs.industry?.order.type==='buildMiningStation'&&
    view.jobs.industry.order.systemId===stellarId?view.jobs.industry:null;
  const canMine=stellarId!==null&&view.expandedEconomy&&view.colonies.some(colony=>colony.systemId===stellarId);
  const miningRule=CAMPAIGN_RULES.miningStation;
  const daysUntil=(round:number)=>Math.max(0,(round-view.round)*CAMPAIGN_CALENDAR.daysPerMonth-dayOfMonth);
  function focusObject(id:string){
    setSelectedBody(id);renderer.current?.focus(id);
  }
  const galaxyLinks=useMemo(()=>view.lanes.flatMap(({from,to})=>{
    const a=systems.get(from),b=systems.get(to);
    return a&&b?[{from:a.at,to:b.at}]:[];
  }),[view.lanes,systems]);
  const stellarLinks=useMemo<SpaceLines>(()=>stellar?.bodies.flatMap(item=>{
    if(!item.orbitRadius)return [];
    const radius=item.orbitRadius, origin=item.orbitCenter??{x:0,y:0,z:0};
    const tilt=item.orbitInclination??0;
    const at=(i:number)=>{
      const angle=i*Math.PI/48, side=Math.sin(angle)*radius;
      return {x:origin.x+Math.cos(angle)*radius,y:origin.y+side*Math.sin(tilt),z:origin.z+side*Math.cos(tilt)};
    };
    return Array.from({length:96},(_,i)=>({from:at(i),to:at(i+1)}));
  })??[],[stellar]);
  const dust=useMemo(()=>stellar?.belts.flatMap(({inner,outer,count,seed})=>{
    let state=seed;
    const random=()=>{state=(Math.imul(state,1664525)+1013904223)|0;return (state>>>0)/4294967296;};
    return Array.from({length:count},(_,i)=>{
      const angle=Math.PI*2*(i+random())/count,radius=inner+(outer-inner)*random();
      const grey=.20+random()*.23;
      return {id:`belt-${seed}-${i}`,at:{x:radius*Math.cos(angle),y:(random()-.5)*.8,z:radius*Math.sin(angle)},
        radius:.08+random()*.14,color:[grey,grey*.93,grey*.89] as const};
    });
  }),[stellar]);
  const scene=useMemo<SpaceScene>(()=>stellar?{
    mode:'stellar',extent:stellar.extent,links:stellarLinks,dust,
    objects:[...stellar.bodies.map(item=>({...item,primary:item.kind==='star',albedo:item.kind==='star'?undefined:()=>makeAndromedaPlanetSurface(item)})),
      ...extras],
    selected:selectedBody,
  }:{
    mode:'galaxy',extent,links:galaxyLinks,atmosphere,objects:[...systems.values()],selected:selected===null?null:String(selected),
  },[stellar,stellarLinks,dust,selectedBody,extent,galaxyLinks,atmosphere,systems,selected,extras]);
  const latest=useRef(scene);latest.current=scene;
  const latestScale=useRef(renderScale);latestScale.current=renderScale;
  useEffect(()=>{
    const abort=new AbortController();
    void import('./clientSpaceRenderer').then(async ({mountClientSpaceRenderer})=>{
      if(abort.signal.aborted||!viewport.current)return;
      const mounted=await mountClientSpaceRenderer(viewport.current,{
        signal:abort.signal,onPick:id=>pick.current(id),onUnavailable:()=>setGraphics('unavailable'),
      });
      if(abort.signal.aborted){mounted.dispose();return;}
      renderer.current=mounted;
      mounted.setRenderScale(latestScale.current);
      mounted.setScene(latest.current);
      setGraphics('ready');
    }).catch(()=>{if(!abort.signal.aborted)setGraphics('unavailable');});
    return ()=>{renderer.current?.dispose();renderer.current=undefined;abort.abort();};
  },[attempt]);
  useEffect(()=>{renderer.current?.setScene(scene);},[scene]);
  useEffect(()=>{renderer.current?.setRenderScale(renderScale);},[renderScale]);
  useEffect(()=>{
    renderer.current?.setShipPreview(Boolean(shipPreview&&stellar));
    if(!stellar&&shipPreview)setShipPreview(false);
  },[shipPreview,stellar,graphics]);

  const lastFocus=useRef(focusVersion);
  useEffect(()=>{
    if(lastFocus.current===focusVersion)return;
    lastFocus.current=focusVersion;
    if(stellarId!==null){setStellarId(null);setSelectedBody(null);}
    if(selected!==null){
      // Wait until the galaxy scene replaces the stellar objects before focusing a system.
      const id=requestAnimationFrame(()=>renderer.current?.focus(String(selected)));
      return ()=>cancelAnimationFrame(id);
    }
  },[focusVersion]); // Only an explicit outliner focus command moves the camera.
  const target=selected===null?undefined:systems.get(selected);
  const focused=stellar?selectedBody:selected===null?null:String(selected);
  return <section className="tc-andromeda-map" aria-label="Three-dimensional space navigation">
    <div className="tc-andromeda-map-surface">
      <div className="tc-andromeda-chart" ref={viewport} aria-label={shipPreview&&stellar?'3D ship visual preview':stellar?'3D stellar system':'3D galaxy'} role="img"/>
      {graphics==='loading'?<p className="tc-andromeda-space-status" role="status">Opening the 3D star chart…</p>:null}
      {unavailable?<div className="tc-andromeda-space-status"><p role="status">The 3D view requires WebGPU or WebGL 2. Your campaign is still available.</p>
        <button type="button" onClick={()=>{setGraphics('loading');setAttempt(value=>value+1);}}>Retry 3D view</button></div>:null}
    </div>
    <div className="tc-andromeda-map-tools" ref={mapTools}>
      <span>{shipPreview&&stellar?'Ship visual preview':stellarSystem?systemName(Number(stellarSystem.id)):target?`Galaxy · ${systemName(Number(target.id))}`:'Galaxy'}</span>
      <div className="tc-andromeda-chart-tools">
        {shipPreview&&stellar?<>
          <button type="button" onClick={()=>setShipPreview(false)}>Back to system</button>
          <button type="button" disabled={unavailable} onClick={()=>renderer.current?.playShipEffect('pulse')}>Pulse volley</button>
          <button type="button" disabled={unavailable} onClick={()=>renderer.current?.playShipEffect('beam')}>Arc beam</button>
          <span>Visual test only. No campaign damage or costs.</span>
        </>:stellar?<>
          <button type="button" onClick={()=>{setStellarId(null);setSelectedBody(null);}}>Return to galaxy</button>
          <button type="button" disabled={graphics!=='ready'} onClick={()=>setShipPreview(true)}>Ship visuals</button>
          <label>Celestial body <select value={selectedBody??''} onChange={event=>setSelectedBody(event.currentTarget.value||null)}>
            <option value="">Select a body</option>
            {stellar.bodies.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            {depositVisual?<option value={depositVisual.id}>Asteroid mineral deposit</option>:null}
            {constructorVisual?<option value={constructorVisual.id}>Construction Ship 01</option>:null}
            {stationVisual?<option value={MINING_STATION_VISUAL_ID}>{station?'Mining station':'Mining station frame'}</option>:null}
          </select></label>
          {stationSelected?<span role="status">{station?'Mining station · orbital infrastructure':'Mining station frame · under construction'}</span>:body?<span role="status">{body.name} · {body.kind.replaceAll('-',' ')}</span>:null}
        </>:<button type="button" disabled={!target||target.visibility!=='observed'||unavailable}
          onClick={()=>{if(target){setStellarId(Number(target.id));setSelectedBody(null);}}}>Open stellar system</button>}
        {!stellar?<label>Map mode <select value={mapMode} onChange={event=>setMapMode(event.target.value as typeof mapMode)}>
          <option value="political">Political</option><option value="survey">Survey</option>
        </select></label>:null}
        {!shipPreview?<button type="button" disabled={!focused||unavailable} onClick={()=>{if(focused)renderer.current?.focus(focused);}}>Focus selected {stellar?'body':'system'}</button>:null}
        <button type="button" disabled={unavailable} onClick={()=>renderer.current?.orbit(-1)}>Orbit left</button>
        <button type="button" disabled={unavailable} onClick={()=>renderer.current?.orbit(1)}>Orbit right</button>
        <button type="button" disabled={unavailable} onClick={()=>renderer.current?.zoom(.75)}>Zoom in</button>
        <button type="button" disabled={unavailable} onClick={()=>renderer.current?.zoom(1.33)}>Zoom out</button>
        <button type="button" disabled={unavailable} onClick={()=>renderer.current?.reset()}>Reset camera</button>
      </div>
      {stellar&&(canMine||deposit)&&!shipPreview?<div className="tc-andromeda-chart-tools tc-andromeda-orbital" role="group" aria-label="Orbital mining">
        {station?<><button type="button" disabled={unavailable} onClick={()=>focusObject(MINING_STATION_VISUAL_ID)}>Inspect mining station</button>
          {view.orbitalMining?<button type="button" disabled={view.complete} onClick={()=>orderMining({
            type:'setMiningStationEnabled',systemId:station.systemId,enabled:!station.enabled,
          })}>{station.enabled?'Disable mining station':'Enable mining station'}</button>:null}
          <span>{!station.enabled?'Disabled · no production or upkeep':station.online?
            `Forecast: +${station.minerals} minerals · −${station.energy} energy / month`:
            `Unpowered · needs ${station.energy} energy / month`}</span></>:
          atSite?<><span>{atSite.phase==='travel'?
            `Construction Ship 01 in transit · ${daysUntil(atSite.arrivesAt)} days to the belt`:
            `Mining station under construction · ${daysUntil(atSite.finishesAt)} days left`}</span>
            <progress aria-label={atSite.phase==='travel'?'Construction ship transit':'Mining station construction'}
              max={Math.max(1,(atSite.phase==='travel'?atSite.arrivesAt-atSite.startedAt:atSite.finishesAt-atSite.arrivesAt)*CAMPAIGN_CALENDAR.daysPerMonth)}
              value={Math.max(0,(view.round-(atSite.phase==='travel'?atSite.startedAt:atSite.arrivesAt))*CAMPAIGN_CALENDAR.daysPerMonth+dayOfMonth)} /></>:
          miningJob?<span>Mining station under construction · {daysUntil(miningJob.finishesAt)} days left</span>:
          view.orbitalMining&&deposit?<>{depositVisual?<button type="button" disabled={unavailable}
            aria-pressed={depositSelected} onClick={()=>focusObject(deposit.id)}>Select mineral deposit</button>:null}
            <span>Surveyed belt · {deposit.minerals} minerals / month with a powered station</span>
            {canMine?<><label>Construction ship <select value={constructorSelected&&constructionShip?constructionShip.id:''}
              onChange={event=>selectConstructor(Boolean(event.currentTarget.value))}>
              <option value="">Select a ship</option>
              {constructionShip?<option value={constructionShip.id}>Construction Ship 01 · {systemName(constructionShip.systemId)}</option>:null}
            </select></label>
            <button type="button" disabled={view.complete||!!view.jobs.industry||!miningAffordable||!depositSelected||!constructorSelected||!constructionShip}
              onClick={()=>{if(constructionShip)orderMining({
                type:'constructMiningStation',systemId:deposit.systemId,depositId:deposit.id,shipId:constructionShip.id,
              });}}>Build mining station</button>
            <span>{miningCost} on site, plus travel · {miningRule.upkeep} energy / month upkeep</span></>:
              <span>Establish a colony here before building orbital infrastructure.</span>}</>:
          canMine&&!view.orbitalMining?<><button type="button" disabled={view.complete||!!view.jobs.industry||!miningAffordable}
            onClick={()=>orderMining({type:'buildMiningStation',systemId:stellarId!})}>Build mining station</button>
            <span>{miningCost} · yields {miningRule.output} minerals / month for {miningRule.upkeep} energy</span></>:null}
      </div>:null}
    </div>
  </section>;
}

export default function AndromedaActivity({onExit,saveKey}:{onExit:()=>void;saveKey:string}) {
  const [state,setState]=useState<CampaignState|null>(null);
  const [campaignEpoch,setCampaignEpoch]=useState(0);
  const [menu,setMenu]=useState(true);
  const [confirmExit,setConfirmExit]=useState(false);
  const [settings,setSettings]=useState(false);
  const scaleKey=saveKey+':render-scale';
  const [renderScale,setRenderScale]=useState(()=>{
    try{const saved=Number(localStorage.getItem(scaleKey));return [.5,.75,1].includes(saved)?saved:1;}catch{return 1;}
  });
  const changeResolution=(value:number)=>{
    if(![.5,.75,1].includes(value))return;
    setRenderScale(value);
    try{localStorage.setItem(scaleKey,String(value));}catch{/* The setting still applies during play. */}
  };
  const [drawer,setDrawer]=useState<'industry'|'research'|'colony'|'economy'|null>(null);
  const [focusVersion,setFocusVersion]=useState(0);
  const narrowHud=()=>typeof window.matchMedia==='function'&&window.matchMedia('(max-width: 760px)').matches;
  const [showOrders,setShowOrders]=useState(()=>typeof window.matchMedia!=='function'||window.matchMedia('(min-width: 1000px)').matches);
  const menuFocus=useRef<HTMLHeadingElement>(null);
  const menuButton=useRef<HTMLButtonElement>(null);
  const stayButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(confirmExit)stayButton.current?.focus({preventScroll:true});
    else if(menu)menuFocus.current?.focus({preventScroll:true});
    else menuButton.current?.focus({preventScroll:true});
  },[menu,confirmExit,settings]);
  const [speed,setSpeed]=useState(0);
  const lastSpeed=useRef(5);
  const changeSpeed=(value:number)=>{
    if(![0,5,10,20].includes(value))return;
    if(value)lastSpeed.current=value;
    setSpeed(value);
  };
  const [selected,setSelected]=useState<number|null>(null);
  const [seed,setSeed]=useState('Meridian');
  const [shape,setShape]=useState<GalaxyShape>('spiral');
  const [size,setSize]=useState(50);
  const [rivals,setRivals]=useState(2);
  const [endgameYear,setEndgameYear]=useState(CAMPAIGN_CALENDAR.lateGameYear);
  const [victoryYear,setVictoryYear]=useState(CAMPAIGN_CALENDAR.defaultVictoryYear);
  const [sandbox,setSandbox]=useState(false);
  const [message,setMessage]=useState('');
  const [hasSave,setHasSave]=useState(()=>{try{return localStorage.getItem(saveKey)!==null;}catch{return false;}});
  // Daily ticks share the economic snapshot. Reproject only when it changes.
  const view=useMemo(()=>state?projectCampaign(state):null,[state?.factions,state?.round]);
  const date=state?campaignDate(state):null;
  useEffect(()=>{
    if(view?.complete){setSpeed(0);setDrawer(null);setShowOrders(true);}
  },[view?.complete]);
  const dateLabel=date?[date.year,String(date.month).padStart(2,'0'),String(date.day).padStart(2,'0')].join('.'):'';
  const system=view?.systems.find(s=>s.id===selected);
  const colony=view?.colonies.find(entry=>entry.systemId===selected);
  useEffect(()=>{
    if(menu||!speed||!state||view?.complete)return;
    const tick=window.setInterval(()=>{
      if(document.visibilityState==='visible')setState(prev=>prev?advanceCampaignDay(prev):prev);
    },1000/speed);
    return ()=>window.clearInterval(tick);
  },[menu,speed,!!state,view?.complete]);
  function advance(){
    setMessage('');
    setState(prev=>prev?advanceCampaign(prev):prev);
  }
  function enter(next:CampaignState){
    setCampaignEpoch(value=>value+1);setDrawer(null);setState(next);setSpeed(0);setSelected(projectCampaign(next).systems.find(s=>'owner' in s&&s.owner==='player')?.id??null);
    setMessage('');setMenu(false);
  }
  function launch(event:FormEvent){
    event.preventDefault();
    try{enter(createCampaign({seed:seed.trim(),shape,systemCount:size,rivals,endgameYear,victoryYear:sandbox?0:victoryYear}));}
    catch {setMessage('Check the seed, galaxy size, and campaign years. Victory cannot precede late game.');}
  }
  function save() {
    if(!state)return;
    try{localStorage.setItem(saveKey,JSON.stringify(saveCampaign(state)));setHasSave(true);setMessage('Saved on this device.');}
    catch{setMessage('This device could not save the campaign.');}
  }
  function load() {
    try{const item=localStorage.getItem(saveKey);if(!item)throw new Error();enter(loadCampaign(JSON.parse(item)));}
    catch{setMessage('This local save could not be loaded.');}
  }
  function order(command:Order) {
    if(!state)return;
    const result=submitOrder(state,command);
    if(result.ok){setState(result.state);setMessage('Order queued.');}
    else setMessage(issues[result.code]??('Order rejected: '+result.code.toLowerCase().replaceAll('_',' ')+'.'));
  }
  const costs=(cost:{alloy:number;science:number;energy?:number;minerals?:number;rounds:number})=>{
    const days=cost.rounds*CAMPAIGN_CALENDAR.daysPerMonth-(state?.dayOfMonth??0);
    return [cost.alloy&&cost.alloy+' alloy',cost.science&&cost.science+' science',view?.expandedEconomy&&cost.energy&&cost.energy+' energy',view?.expandedEconomy&&cost.minerals&&cost.minerals+' minerals',days+' days'].filter(Boolean).join(' · ');
  };
  function canAfford(cost:{alloy:number;science:number;energy?:number;minerals?:number}) {return !!view&&view.alloy>=cost.alloy&&view.science>=cost.science&&(!view.expandedEconomy||(view.energy>=(cost.energy??0)&&view.minerals>=(cost.minerals??0)));}
  const surveyingSelected = [view?.jobs.mission,view?.jobs.survey].some(job =>
    job?.order.type==='explore'&&job.order.systemId===selected);
  function jobTitle(job:NonNullable<CampaignView['jobs']['industry']>){
    const value=job.order;
    return (value.type==='produce'?names[value.item]:value.type==='research'?names[value.technology]:value.type==='buildDistrict'?districtNames[value.district]+' · '+systemName(value.systemId):
      (value.type==='buildMiningStation'||value.type==='constructMiningStation')?'Mining station · '+systemName(value.systemId):
      (value.type==='explore'?'Survey ':'Colonize ')+systemName(value.systemId))+
      ' · '+Math.max(0,(job.finishesAt-(view?.round??0))*CAMPAIGN_CALENDAR.daysPerMonth-(state?.dayOfMonth??0))+' days left';
  }
  const showMenu=menu||!view;
  const screen=showMenu?<div className="tc-andromeda-menu">
    {confirmExit?<section className="tc-andromeda-brief" role="dialog" aria-modal="true" aria-labelledby="andromeda-exit-title">
      <small>COMMAND TRANSFER</small><h2 id="andromeda-exit-title">Leave the campaign?</h2>
      <p>Changes since your last save will be lost.</p>
      <div className="tc-andromeda-actions">
        <button ref={stayButton} type="button" onClick={()=>setConfirmExit(false)}>Stay in Andromeda</button>
        <button type="button" onClick={onExit}>Exit game</button>
      </div>
    </section>:settings?<section className="tc-andromeda-brief" aria-labelledby="andromeda-settings-title">
      <small>FLIGHT DISPLAY</small><h2 id="andromeda-settings-title" ref={menuFocus} tabIndex={-1}>Settings</h2>
      <label>3D render scale <select value={renderScale} onChange={event=>changeResolution(Number(event.target.value))}>
        <option value={.5}>50%</option><option value={.75}>75%</option><option value={1}>100%</option>
      </select></label>
      <p>Changes the number of pixels drawn in 3D, not the HUD or simulation.</p>
      <div className="tc-andromeda-actions">
        <ActivityNativeDisplayButton />
        <button type="button" onClick={()=>setSettings(false)}>Back to menu</button>
      </div>
    </section>:<div className="tc-andromeda-brief">
      <small>FRONTIER COMMAND / SOLO CAMPAIGN</small><h2 ref={menuFocus} tabIndex={-1}>{state?'Campaign paused':'Andromeda'}</h2>
      <p>Survey the frontier, develop your colonies, and expand before rival empires reach the same systems.</p>
      <form onSubmit={launch}>
        <label>Galaxy seed<input value={seed} maxLength={GALAXY_LIMITS.maxSeedLength} required onChange={event=>setSeed(event.currentTarget.value)}/></label>
        <label>Shape<select value={shape} onChange={event=>setShape(event.currentTarget.value as GalaxyShape)}>
          {GALAXY_SHAPES.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
        <label>Systems<input type="number" value={size} min={GALAXY_LIMITS.minSystems} max={GALAXY_LIMITS.maxSystems} required onChange={event=>setSize(event.currentTarget.valueAsNumber)}/></label>
        <label>Rival empires<input type="number" value={rivals} min={0} max={CAMPAIGN_LIMITS.maxRivals} required onChange={event=>setRivals(event.currentTarget.valueAsNumber)}/></label>
        <label>Late-game year<input type="number" min={CAMPAIGN_CALENDAR.midgameYear+1} max={CAMPAIGN_LIMITS.maxVictoryYear} required
          value={endgameYear} onChange={event=>setEndgameYear(event.currentTarget.valueAsNumber)}/></label>
        <label>Victory year<input type="number" min={endgameYear} max={CAMPAIGN_LIMITS.maxVictoryYear} required={!sandbox} disabled={sandbox}
          value={victoryYear} onChange={event=>setVictoryYear(event.currentTarget.valueAsNumber)}/></label>
        <label className="tc-andromeda-checkbox"><input type="checkbox" checked={sandbox} onChange={event=>setSandbox(event.currentTarget.checked)}/> Sandbox · no scored victory</label>
        <button type="submit">{state?'Start a new campaign':'Start campaign'}</button>
      </form>
      <div className="tc-andromeda-actions">
        {state?<button type="button" onClick={()=>{setSpeed(0);setMenu(false);}}>Resume</button>:null}
        {hasSave?<button type="button" onClick={load}>Load local save</button>:null}
        <button type="button" onClick={()=>setSettings(true)}>Settings</button>
        <button type="button" onClick={()=>state?setConfirmExit(true):onExit()}>Return to Trycord</button>
      </div>
      <p className="tc-andromeda-message" aria-live="polite">{message}</p>
    </div>}
  </div>:null;
  const lastNotice=view?.messages.at(-1);
  const statusText=message||(lastNotice?notice(lastNotice.kind,lastNotice.value):'Your home system is charted. Select a frontier system to begin.');
  const hud=view?<div className="tc-andromeda-instruments">
      <header className="tc-andromeda-bar">
        <h2>Andromeda</h2>
        <div className="tc-andromeda-resources" aria-label="Resources">
          <span title="Alloy stockpile"><i aria-hidden="true">◆</i> Alloy <strong>{view.alloy}</strong><small title="Alloy production per month">+{view.income.alloy}</small></span>
          {view.expandedEconomy?<><span title="Energy stockpile"><i aria-hidden="true">ϟ</i> Energy <strong>{view.energy}</strong><small title="Net energy per month">{view.income.energy>=0?'+':''}{view.income.energy}</small></span>
          <span title="Minerals stockpile"><i aria-hidden="true">◈</i> Minerals <strong>{view.minerals}</strong><small title="Minerals production per month">+{view.income.minerals}</small></span></>:null}
          <span title="Science stockpile"><i aria-hidden="true">✦</i> Science <strong>{view.science}</strong><small title="Science production per month">+{view.income.science}</small></span>
        </div>
        <div className="tc-andromeda-clock">
          <time aria-label="Campaign date" title="Year · Month · Day">{dateLabel}</time>
          <small className="tc-andromeda-era" aria-label="Campaign era">{date?.era==='late'?'Late game':date?.era==='midgame'?'Midgame':'Early game'}</small>
          <button type="button" disabled={view.complete} onClick={()=>changeSpeed(speed?0:lastSpeed.current)}>{speed?'Pause time':'Resume time'}</button>
          <label>Speed <select value={speed} onChange={event=>changeSpeed(Number(event.currentTarget.value))} disabled={view.complete}>
            <option value={0}>Paused</option><option value={5}>1×</option><option value={10}>2×</option><option value={20}>4×</option>
          </select></label>
          <button type="button" disabled={view.complete||speed!==0} onClick={()=>setState(prev=>prev?advanceCampaignDay(prev):prev)}>Next day</button>
          <button type="button" disabled={view.complete||speed!==0} onClick={advance}>Next month</button>
        </div>
      </header>
      <nav className="tc-andromeda-rail" aria-label="Empire commands">
        <button type="button" aria-expanded={showOrders} aria-controls="andromeda-orders" onClick={()=>{if(narrowHud())setDrawer(null);setShowOrders(value=>!value);}}>Outliner</button>
        <button type="button" aria-pressed={drawer==='economy'} onClick={()=>{if(narrowHud())setShowOrders(false);setDrawer(value=>value==='economy'?null:'economy');}}>Economy</button>
        <button type="button" aria-pressed={drawer==='industry'} onClick={()=>{if(narrowHud())setShowOrders(false);setDrawer(value=>value==='industry'?null:'industry');}}>Shipyards</button>
        <button type="button" aria-pressed={drawer==='research'} onClick={()=>{if(narrowHud())setShowOrders(false);setDrawer(value=>value==='research'?null:'research');}}>Research</button>
        <button type="button" onClick={save}>Save</button>
        <button ref={menuButton} type="button" onClick={()=>{setSpeed(0);setMenu(true);}}>Menu</button>
      </nav>
      <aside id="andromeda-orders" hidden={!showOrders} aria-label="Empire outliner">
          <h3 className="tc-andromeda-panel-title">Empire outliner</h3>
          {view.complete?<section aria-label="Campaign results"><h3>Campaign concluded</h3>
            {view.result?<><p>{view.result.reason==='simulationLimit'?'Simulation limit reached.':view.result.winner==='player'?'You lead the final standings.':view.result.winner?'A rival leads the final standings.':'Victory score tied.'}</p>
              <ol>{view.result.standings.map(entry=><li key={entry.factionId}>{entry.factionId==='player'?'Your empire':entry.factionId.replace('rival-','Rival ')} · {entry.score}</li>)}</ol>
            </>:null}
          </section>:null}
          <details open><summary>Colonies</summary>
            {view.systems.filter(item=>'owner' in item && item.owner===view.factionId).map(item=><button type="button" key={item.id}
              onClick={()=>{setSelected(item.id);setFocusVersion(value=>value+1);}}>{systemName(item.id)}</button>)}
          </details>
          <details open><summary>Civilian ships</summary>
            <p>{view.ships.surveyor} surveyors · {view.ships.colonyVessel} colony vessels{view.constructionShip?' · 1 construction ship':''}</p>
          </details>
          <section><h3>Frontier</h3>
            <label>Visible system <select value={selected??''} onChange={event=>setSelected(event.currentTarget.value===''?null:Number(event.currentTarget.value))}>
              <option value="">Select a system</option>{view.systems.map(item=><option key={item.id} value={item.id}>{systemName(item.id)} · {item.visibility}</option>)}
            </select></label>
            {system?.visibility==='frontier'?<button type="button" disabled={view.complete||(!!view.jobs.mission&&!!view.jobs.survey)||surveyingSelected||!view.ships.surveyor||!canAfford(CAMPAIGN_RULES.exploration)}
              onClick={()=>order({type:'explore',systemId:system.id})}>{surveyingSelected?'Survey in progress':'Survey'} · {costs({...CAMPAIGN_RULES.exploration,rounds:view.technology.includes('surveyNetwork')?1:CAMPAIGN_RULES.exploration.rounds})}</button>:null}
            {system?.visibility==='observed'&&system.owner===null?<button type="button" disabled={view.complete||!!view.jobs.mission||!view.ships.colonyVessel||!canAfford(CAMPAIGN_RULES.colonization)}
              onClick={()=>order({type:'colonize',systemId:system.id})}>Colonize · {costs(CAMPAIGN_RULES.colonization)}</button>:null}
            {colony?<button type="button" onClick={()=>{if(narrowHud())setShowOrders(false);setDrawer('colony');}}>Manage colony</button>:null}
            <p>Main mission: {view.jobs.mission?jobTitle(view.jobs.mission):'Available'}</p>
            <p>Reserve survey: {view.jobs.survey?jobTitle(view.jobs.survey):'Available with a free surveyor'}</p>
          </section>
      </aside>
      {drawer?<aside className="tc-andromeda-drawer" aria-label={drawer==='industry'?'Shipyards':drawer==='colony'?'Colony management':drawer==='economy'?'Economy':'Research'}>
        <button className="tc-andromeda-panel-close" type="button" onClick={()=>setDrawer(null)}>Close panel</button>
        {drawer==='economy'?<AndromedaEconomyLedger view={view} systemName={systemName}/>:drawer==='colony'?<section><h3>{colony?systemName(colony.systemId)+' colony':'No colony selected'}</h3>
          {colony?<><p>Population {colony.population} / {colony.housing} housing</p>
            <p>Workforce {colony.workforce} / {colony.jobs} jobs</p>
            <p><span title={colony.food+' food produced · '+colony.foodDemand+' consumed each month'}>Food {colony.foodBalance>=0?'+':''}{colony.foodBalance} / month</span> · Alloy +{colony.alloy} · Science +{colony.science}</p>
            {view.expandedEconomy?<p>Energy +{colony.energy} · Minerals +{colony.minerals} / month</p>:null}
            {colony.foodBalance<0?<p role="status">Food shortage: population and output are at risk.</p>:null}
            {view.jobs.industry?<p>{jobTitle(view.jobs.industry)}</p>:null}
            <p>{colony.districtCount} / {CAMPAIGN_RULES.districtLimit} districts</p>
            {(Object.keys(CAMPAIGN_RULES.districts) as (keyof typeof districtNames)[]).map(district=>{
              const rule=CAMPAIGN_RULES.districts[district];
              return <button type="button" key={district}
                title={rule.technology&&!view.technology.includes(rule.technology)?'Requires '+names[rule.technology]:undefined}
                disabled={view.complete||!!view.jobs.industry||!canAfford(rule)||colony.districtCount>=CAMPAIGN_RULES.districtLimit||!!rule.technology&&!view.technology.includes(rule.technology)}
                onClick={()=>order({type:'buildDistrict',systemId:colony.systemId,district})}>
                Build {districtNames[district]} ({colony.districts[district]}) · {costs(rule)}
              </button>;
            })}</>:null}
        </section>:drawer==='industry'?<section><h3>Industry</h3><p>{view.ships.surveyor} surveyors · {view.ships.colonyVessel} colony vessels · {view.foundries} foundries</p>
            {view.jobs.industry?<p>{jobTitle(view.jobs.industry)}</p>:null}
            {(Object.keys(CAMPAIGN_RULES.production) as (keyof typeof CAMPAIGN_RULES.production)[]).map(item=>{
              const rule=CAMPAIGN_RULES.production[item];
              return <button type="button" key={item} title={description[item]} disabled={view.complete||!!view.jobs.industry||!canAfford(rule)||!!rule.technology&&!view.technology.includes(rule.technology)}
                onClick={()=>order({type:'produce',item})}>{names[item]} · {costs(rule)}</button>;
            })}
          </section>:<section><h3>Research</h3>
            {view.jobs.science?<p>{jobTitle(view.jobs.science)}</p>:null}
            {(Object.keys(CAMPAIGN_RULES.technology) as (keyof typeof CAMPAIGN_RULES.technology)[]).map(technology=>{
              const rule=CAMPAIGN_RULES.technology[technology],learned=view.technology.includes(technology);
              return <button type="button" key={technology} title={description[technology]} disabled={view.complete||learned||!!view.jobs.science||!canAfford(rule)||!!rule.requires&&!view.technology.includes(rule.requires)}
                onClick={()=>order({type:'research',technology})}>{names[technology]} · {learned?'Researched':costs(rule)}</button>;
            })}
          </section>}
        <p className="tc-andromeda-drawer-status" role="status">{statusText}</p>
      </aside>:<footer className="tc-andromeda-feed" aria-live="polite">{statusText}</footer>}
  </div>:null;
  const scene=view&&state?<GalaxyMap key={campaignEpoch}
    orderMining={order}
    miningCost={costs(CAMPAIGN_RULES.miningStation)} miningAffordable={canAfford(CAMPAIGN_RULES.miningStation)}
    dayOfMonth={state.dayOfMonth}
    view={view} selected={selected} select={setSelected} shape={state.options.shape} seed={String(state.options.seed)} renderScale={renderScale} focusVersion={focusVersion} />:null;
  return <AetherGameStage title="Andromeda activity" className="tc-andromeda" scene={scene} hud={hud} screen={screen} onEscape={()=>{
    if(confirmExit)setConfirmExit(false);
    else if(settings)setSettings(false);
    else if(menu&&state)setMenu(false);
    else if(drawer)setDrawer(null);
    else if(!menu){setSpeed(0);setMenu(true);}
  }} />;

}
