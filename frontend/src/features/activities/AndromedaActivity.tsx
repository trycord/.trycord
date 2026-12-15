import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { advanceCampaign, CAMPAIGN_LIMITS, CAMPAIGN_RULES, createCampaign, loadCampaign,
  projectCampaign, saveCampaign, submitOrder, type CampaignState, type CampaignView, type Order,
} from '../../../../backend/src/services/activities/andromeda/campaign.mjs';
import { GALAXY_LIMITS, GALAXY_SHAPES, type GalaxyShape } from '../../../../backend/src/services/activities/andromeda/galaxy.mjs';
import './andromeda-activity.css';

const names={surveyor:'Surveyor',colonyVessel:'Colony vessel',foundry:'Foundry',
  surveyNetwork:'Survey network',industrialEcology:'Industrial ecology'};
const description: Partial<Record<string,string>>={
  surveyNetwork:'Improves survey speed.', industrialEcology:'Unlocks foundries.',
  foundry:'Adds 8 alloy income per round.',
};
const issues: Record<string,string> = {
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
    case 'produced': return 'Built ' + (names[value as keyof typeof names] ?? 'equipment');
    default: return 'Researched ' + (names[value as keyof typeof names] ?? 'technology');
  }
}
function GalaxyMap({view,selected,select}:{view:CampaignView;selected:number|null;select:(id:number)=>void}) {
  const systems=new Map(view.systems.map(item=>[item.id,item]));
  const [zoom,setZoom]=useState(false);
  const target=selected===null?undefined:systems.get(selected);
  const wide=view.extent*1.1;
  const radius=zoom&&target?view.extent*.36:wide;
  const x=zoom&&target?target.x:0,y=zoom&&target?target.y:0;
  return <section className="tc-andromeda-map" aria-label="Galactic map">
    <svg viewBox={`${x-radius} ${y-radius} ${radius*2} ${radius*2}`} role="img" aria-label="Surveyed systems and your visible frontier">
      {view.lanes.map(({from,to})=>{
        const a=systems.get(from),b=systems.get(to);
        return a&&b?<line key={`${from}:${to}`} x1={a.x} x2={b.x} y1={a.y} y2={b.y}/>:null;
      })}
      {view.systems.map(s=>{
        const owner='owner' in s?s.owner:null;
        return <g key={s.id} data-status={owner===view.factionId?'home':owner?'rival':s.visibility}
          data-selected={s.id===selected} onClick={()=>select(s.id)}>
          <title>{systemName(s.id)} · {owner===view.factionId?'Your territory':owner?'Rival territory':s.visibility}</title>
          <circle className="tc-andromeda-hit" cx={s.x} cy={s.y} r={radius*.033} />
          <circle className="tc-andromeda-ring" cx={s.x} cy={s.y} r={radius*.022} />
          <circle className="tc-andromeda-star" cx={s.x} cy={s.y} r={radius*.012} />
        </g>;
      })}
    </svg>
    <div className="tc-andromeda-map-tools"><span>● Owned　◇ Frontier　◌ Charted</span>
      <button type="button" disabled={!target&&!zoom} onClick={()=>setZoom(!zoom)}>{zoom?'Whole map':'Focus system'}</button>
    </div>
  </section>;
}

export default function AndromedaActivity({onExit,saveKey}:{onExit:()=>void;saveKey:string}) {
  const [state,setState]=useState<CampaignState|null>(null);
  const [menu,setMenu]=useState(true);
  const [speed,setSpeed]=useState(0);
  const [selected,setSelected]=useState<number|null>(null);
  const [seed,setSeed]=useState('Meridian');
  const [shape,setShape]=useState<GalaxyShape>('spiral');
  const [size,setSize]=useState(50);
  const [rivals,setRivals]=useState(2);
  const [message,setMessage]=useState('');
  const [hasSave,setHasSave]=useState(()=>{try{return localStorage.getItem(saveKey)!==null;}catch{return false;}});
  const view=useMemo(()=>state?projectCampaign(state):null,[state]);
  const system=view?.systems.find(s=>s.id===selected);
  useEffect(()=>{
    if(menu||!speed||!state||view?.complete)return;
    const tick=window.setInterval(()=>{
      if(document.visibilityState==='visible')advance();
    },1000/speed);
    return ()=>window.clearInterval(tick);
  },[menu,speed,!!state,view?.complete]);
  function advance(){
    setMessage('');
    setState(prev=>prev?advanceCampaign(prev):prev);
  }
  function enter(next:CampaignState){
    setState(next);setSpeed(0);setSelected(projectCampaign(next).systems.find(s=>'owner' in s&&s.owner==='player')?.id??null);
    setMessage('');setMenu(false);
  }
  function launch(event:FormEvent){
    event.preventDefault();
    try{enter(createCampaign({seed:seed.trim(),shape,systemCount:size,rivals}));}
    catch {setMessage('Use a printable seed and a galaxy size within the supported limits.');}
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
  const costs=(cost:{alloy:number;science:number;rounds:number})=>
    [cost.alloy&&cost.alloy+' alloy',cost.science&&cost.science+' science',cost.rounds+' rounds'].filter(Boolean).join(' · ');
  function canAfford(cost:{alloy:number;science:number}) {return !!view&&view.alloy>=cost.alloy&&view.science>=cost.science;}
  const surveyingSelected = [view?.jobs.mission,view?.jobs.survey].some(job =>
    job?.order.type==='explore'&&job.order.systemId===selected);
  function jobTitle(job:NonNullable<CampaignView['jobs']['industry']>){
    const value=job.order;
    return (value.type==='produce'?names[value.item]:value.type==='research'?names[value.technology]:
      (value.type==='explore'?'Survey ':'Colonize ')+systemName(value.systemId))+
      ' · '+Math.max(0,job.finishesAt-(view?.round??0))+' rounds left';
  }
  return <section className="tc-andromeda" aria-label="Andromeda activity">
    {menu||!view?<div className="tc-andromeda-menu">
      <small>TRYCORD ACTIVITIES / SOLO CAMPAIGN</small><h2>Andromeda</h2>
      <p>Survey the frontier, develop your colonies, and expand before rival empires reach the same systems.</p>
      <form onSubmit={launch}>
        <label>Galaxy seed<input value={seed} maxLength={GALAXY_LIMITS.maxSeedLength} required onChange={event=>setSeed(event.currentTarget.value)}/></label>
        <label>Shape<select value={shape} onChange={event=>setShape(event.currentTarget.value as GalaxyShape)}>
          {GALAXY_SHAPES.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
        <label>Systems<input type="number" value={size} min={GALAXY_LIMITS.minSystems} max={GALAXY_LIMITS.maxSystems} required onChange={event=>setSize(event.currentTarget.valueAsNumber)}/></label>
        <label>Rival empires<input type="number" value={rivals} min={0} max={CAMPAIGN_LIMITS.maxRivals} required onChange={event=>setRivals(event.currentTarget.valueAsNumber)}/></label>
        <button type="submit">{state?'Start a new campaign':'Start campaign'}</button>
      </form>
      <div className="tc-andromeda-actions">
        {state?<button type="button" onClick={()=>{setSpeed(0);setMenu(false);}}>Resume</button>:null}
        {hasSave?<button type="button" onClick={load}>Load local save</button>:null}
        <button type="button" onClick={onExit}>Return to Trycord</button>
      </div>
      <p className="tc-andromeda-message" aria-live="polite">{message}</p>
    </div>:<>
      <header className="tc-andromeda-bar">
        <h2>Andromeda</h2>
        <div><span>Round <strong>{view.round}</strong></span><span>Alloy <strong>{view.alloy}</strong></span><span>Science <strong>{view.science}</strong></span></div>
        <div>
          <button type="button" disabled={view.complete} onClick={advance}>Advance round</button>
          <label>Speed <select value={speed} onChange={event=>setSpeed(Number(event.currentTarget.value))} disabled={view.complete}>
            <option value={0}>Paused</option><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option>
          </select></label>
          <button type="button" onClick={save}>Save</button>
          <button type="button" onClick={()=>{setSpeed(0);setMenu(true);}}>Menu</button>
        </div>
      </header>
      <div className="tc-andromeda-workspace">
        <GalaxyMap view={view} selected={selected} select={setSelected} />
        <aside aria-label="Campaign control">
          {view.complete?<p role="status">Campaign reached its round limit.</p>:null}
          <section><h3>Frontier</h3>
            <label>Visible system <select value={selected??''} onChange={event=>setSelected(event.currentTarget.value===''?null:Number(event.currentTarget.value))}>
              <option value="">Select a system</option>{view.systems.map(item=><option key={item.id} value={item.id}>{systemName(item.id)} · {item.visibility}</option>)}
            </select></label>
            {system?.visibility==='frontier'?<button type="button" disabled={view.complete||(!!view.jobs.mission&&!!view.jobs.survey)||surveyingSelected||!view.ships.surveyor||!canAfford(CAMPAIGN_RULES.exploration)}
              onClick={()=>order({type:'explore',systemId:system.id})}>{surveyingSelected?'Survey in progress':'Survey'} · {costs({...CAMPAIGN_RULES.exploration,rounds:view.technology.includes('surveyNetwork')?1:CAMPAIGN_RULES.exploration.rounds})}</button>:null}
            {system?.visibility==='observed'&&system.owner===null?<button type="button" disabled={view.complete||!!view.jobs.mission||!view.ships.colonyVessel||!canAfford(CAMPAIGN_RULES.colonization)}
              onClick={()=>order({type:'colonize',systemId:system.id})}>Colonize · {costs(CAMPAIGN_RULES.colonization)}</button>:null}
            <p>Main mission: {view.jobs.mission?jobTitle(view.jobs.mission):'Available'}</p>
            <p>Reserve survey: {view.jobs.survey?jobTitle(view.jobs.survey):'Available with a free surveyor'}</p>
          </section>
          <section><h3>Industry</h3><p>{view.ships.surveyor} surveyors · {view.ships.colonyVessel} colony vessels · {view.foundries} foundries</p>
            {view.jobs.industry?<p>{jobTitle(view.jobs.industry)}</p>:null}
            {(Object.keys(CAMPAIGN_RULES.production) as (keyof typeof CAMPAIGN_RULES.production)[]).map(item=>{
              const rule=CAMPAIGN_RULES.production[item];
              return <button type="button" key={item} title={description[item]} disabled={view.complete||!!view.jobs.industry||!canAfford(rule)||!!rule.technology&&!view.technology.includes(rule.technology)}
                onClick={()=>order({type:'produce',item})}>{names[item]} · {costs(rule)}</button>;
            })}
          </section>
          <section><h3>Research</h3>
            {view.jobs.science?<p>{jobTitle(view.jobs.science)}</p>:null}
            {(Object.keys(CAMPAIGN_RULES.technology) as (keyof typeof CAMPAIGN_RULES.technology)[]).map(technology=>{
              const rule=CAMPAIGN_RULES.technology[technology],learned=view.technology.includes(technology);
              return <button type="button" key={technology} title={description[technology]} disabled={view.complete||learned||!!view.jobs.science||!canAfford(rule)||!!rule.requires&&!view.technology.includes(rule.requires)}
                onClick={()=>order({type:'research',technology})}>{names[technology]} · {learned?'Researched':costs(rule)}</button>;
            })}
          </section>
        </aside>
      </div>
      <footer className="tc-andromeda-feed" aria-live="polite">
        {message|| (view.messages.at(-1)?notice(view.messages.at(-1)!.kind,view.messages.at(-1)!.value):'Your home system is charted. Select a frontier system to begin.')}
      </footer>
    </>}
  </section>;
}
