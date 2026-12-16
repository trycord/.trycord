import { ActivityNativeDisplayButton } from './ActivityViewport';
import {ActivitySoundToggle,useClientTurnAudio} from './clientTurnAudio';
import {useId,useState} from 'react';
import {advanceScenario,ATLAS,BUILDINGS,CONSERVATION,createScenario,loadScenario,previewAction,projectScenario,saveScenario,TRADE_RULES,TREATIES,VICTORY,
  type ActionError,type Building,type Direction,type PlayerAction,type RegionId,type Report,type Scenario,type Treaty} from '../../../../backend/src/services/activities/sovereign/scenario.mjs';
import './sovereign-activity.css';

const regions=Object.keys(ATLAS) as RegionId[];
const buildings=Object.keys(BUILDINGS) as Building[];
const treaties=Object.keys(TREATIES) as Treaty[];
const colors=['#e6b269','#95b6a4','#9899ba','#b287a7'];
const errors:Record<ActionError,string>={
  SCENARIO_COMPLETE:'The scenario has ended.',INVALID_ACTION:'Choose a valid order.',UNKNOWN_BUILDING:'Unknown project.',
  CONSTRUCTION_BUSY:'Finish the current project first.',ALREADY_BUILT:'Already built.',INSUFFICIENT_FUNDS:'Not enough coin.',
  NOT_NEIGHBORS:'Choose a neighboring region.',AID_COOLDOWN:'Too soon to send aid again.',NO_SAFE_SURPLUS:'Not enough grain to gift safely.',
  UNKNOWN_TREATY:'Unknown accord.',TREATY_ACTIVE:'Already active.',MARKET_REQUIRED:'Open a market first.',OFFER_DECLINED:'Build more trust first.',
  INVALID_TRADE:'Enter a whole quantity of at least four.',SHIPMENT_LIMIT:'Above this route’s shipment limit.',
  TRADE_FUNDS:'The buyer cannot afford this shipment.',TRADE_STOCK:'This shipment exceeds available stock, safe surplus, or storage.',
  CONSERVATION_ACTIVE:'Food conservation is already active.',
};
function reportText(report:Report){
  const name=ATLAS[report.id].name;
  switch(report.code){
    case 'construction': return `${name} commissioned ${BUILDINGS[report.amount].name}.`;
    case 'completed': return `${name} completed ${BUILDINGS[report.amount].name}.`;
    case 'accord': return `${name} and ${ATLAS[report.partner].name} signed ${TREATIES[report.amount].name}.`;
    case 'gift': return `${name} donated ${report.amount} grain to ${ATLAS[report.partner].name}.`;
    case 'trade': return `${name} traded ${report.amount} grain with ${ATLAS[report.partner].name}.`;
    case 'pactShipment': return `${name} supplied ${report.amount} emergency grain to ${ATLAS[report.partner].name}.`;
    case 'shortage': return `${name} was short ${report.amount} grain.`;
    case 'debt': return `${name} carried ${report.amount} in debt.`;
    case 'conservationStarted': return `${name} began food conservation for ${report.amount} months.`;
    case 'conservationEnded': return `${name} returned to regular provisions.`;
    case 'lost': return `${name} did not meet its civic charter.`;
    case 'won': return `${name} fulfilled its civic charter.`;
  }
}
function Atlas({selected,onSelect}:{selected:RegionId;onSelect:(region:RegionId)=>void}){
  const grid=useId();
  return <div className="tc-sovereign-atlas">
    <svg viewBox="0 0 100 100" aria-label="Map of the Common Ground districts" role="img">
      <defs><pattern id={grid} width="6" height="6" patternUnits="userSpaceOnUse"><path d="M6 0H0V6" fill="none" stroke="#71938c" strokeWidth=".15" opacity=".38"/></pattern></defs>
      <rect width="100" height="100" fill={`url(#${grid})`}/>
      {regions.map((id,i)=><g key={id}><polygon fill={colors[i]} fillOpacity={id===selected ? .45 : .22}
        stroke={id===selected?'#fff5df':colors[i]} strokeWidth={id===selected ? .65 : .3} points={ATLAS[id].land.map(pair=>pair.join(',')).join(' ')}/>
        <text x={ATLAS[id].label[0]} y={ATLAS[id].label[1]} textAnchor="middle" fill="#f3eedc" fontSize="3.15">{ATLAS[id].name}</text></g>)}
    </svg>
    <div className="tc-sovereign-regions" aria-label="Districts">
      {regions.map(id=><button type="button" key={id} aria-pressed={selected===id} onClick={()=>onSelect(id)}>{ATLAS[id].name}</button>)}
    </div>
  </div>;
}
export default function SovereignActivity({saveKey,onExit}:{saveKey:string;onExit:()=>void}){
  const [state,setState]=useState<Scenario|null>(null);
  const [menu,setMenu]=useState(true);
  const [seed,setSeed]=useState(44);
  const [selected,setSelected]=useState<RegionId>('ivesh');
  const [direction,setDirection]=useState<Direction>('buy');
  const [quantity,setQuantity]=useState(4);
  const [notice,setNotice]=useState('');
  const [saved,setSaved]=useState(()=>{try{return !!localStorage.getItem(saveKey);}catch{return false;}});
  const view=state&&projectScenario(state);
  const audio=useClientTurnAudio('sovereign',!menu&&!!view);
  function open(next:Scenario){setState(next);setMenu(false);setSelected('ivesh');setNotice('');}
  function act(action:PlayerAction){
    if(!state)return;
    const result=advanceScenario(state,action);
    if(result.ok){setState(result.state);setNotice('');const outcome=result.state.result;audio.play(outcome==='won'?'win':outcome==='lost'?'loss':'turn');}
    else setNotice(errors[result.code]);
  }
  function save(){
    if(!state)return;
    try{localStorage.setItem(saveKey,JSON.stringify(saveScenario(state)));setSaved(true);setNotice('Saved on this device.');}
    catch{setNotice('Could not save on this device.');}
  }
  function load(){
    try{open(loadScenario(JSON.parse(localStorage.getItem(saveKey)??'null')));}
    catch{setNotice('This device save could not be loaded.');}
  }
  const actionButton=(label:string,action:PlayerAction)=>{
    const preview=state&&previewAction(state,action);
    return <div className="tc-sovereign-choice"><button type="button" disabled={!preview?.ok} onClick={()=>act(action)}>{label}</button>
      {preview&&!preview.ok?<small>{errors[preview.code]}</small>:null}</div>;
  };
  if(menu||!view||!state)return <section className="tc-sovereign tc-sovereign-menu" aria-label="Sovereign activity">
    <Atlas selected={selected} onSelect={setSelected}/>
    <div className="tc-sovereign-intro"><span className="tc-sovereign-kicker">COMMON GROUND / CIVIC SCENARIO</span>
      <h2>Sovereign</h2><p>Keep Ivesh fed, build lasting infrastructure, and earn mutual-aid accords before the charter deadline.</p>
      <form onSubmit={event=>{event.preventDefault();try{open(createScenario({seed}));}catch{setNotice('Enter a whole seed from 0 to 4,294,967,295.');}}}>
        <label>Scenario seed<input type="number" min={0} max={4294967295} required value={Number.isFinite(seed)?seed:''} onChange={event=>setSeed(event.currentTarget.valueAsNumber)}/></label>
        <button type="submit">{state?'Start new scenario':'Begin Common Ground'}</button>
      </form>
      <div className="tc-sovereign-row">
        {state?<button type="button" onClick={()=>{setMenu(false);setNotice('');}}>Resume</button>:null}
        {saved?<button type="button" onClick={load}>Load local save</button>:null}
        <ActivityNativeDisplayButton />
        <button type="button" onClick={onExit}>Return to Trycord</button>
      </div>
      {notice?<p role="status">{notice}</p>:null}
    </div></section>;
  const player=view.regions.ivesh;
  const region=view.regions[selected];
  const relation=view.relations[['ivesh',selected].sort().join(':')];
  const trade={type:'trade',partner:selected,quantity,direction} as const;
  const quote=previewAction(state,trade);
  const active=view.result==='running';
  const goals:[boolean,string][]=[
    [view.goals.population,`Population ≥ ${VICTORY.population}`],[view.goals.stability,`Stability ≥ ${VICTORY.stability}`],
    [view.goals.treasury,`Treasury ≥ ${VICTORY.treasury}`],[view.goals.grain,`Grain ≥ ${VICTORY.grain}`],
    [view.goals.infrastructure,'Sun terraces, granary depot, and rest house'],[view.goals.aidPacts,`Mutual aid accords · ${view.goals.aidPactCount}/${VICTORY.aidPacts}`],
  ];
  return <section className="tc-sovereign" aria-label="Sovereign activity">
    <header className="tc-sovereign-heading"><div><span className="tc-sovereign-kicker">SOVEREIGN / COMMON GROUND</span>
      <h2>{active?'The Ivesh charter':view.result==='won'?'Charter fulfilled':'Charter failed'}</h2>
      <p>Month {view.month} · {view.remainingTurns} remaining</p></div>
      <div className="tc-sovereign-row"><ActivitySoundToggle audio={audio}/><button type="button" onClick={save}>Save</button><button type="button" onClick={()=>{setMenu(true);setNotice('');}}>Menu</button></div></header>
    <dl className="tc-sovereign-resources">{[[player.coin,'Treasury'],[`${player.grain}/${view.playerGrainCapacity}`,'Grain'],[player.population,'Population'],[player.stability,'Stability']].map(([value,label])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="tc-sovereign-board"><Atlas selected={selected} onSelect={setSelected}/>
    <div className="tc-sovereign-district"><h3>{ATLAS[selected].name}</h3>
      {selected==='ivesh'?<>
        {active?<p>Next month: {view.nextHarvest} forecast harvest · {view.nextDemand} demand. Each order advances one month.</p>:null}
        {active?<section aria-label="Food policy">
          {player.conservation>0?<p>Food conservation · {player.conservation} {player.conservation===1?'month':'months'} left · {view.ordinaryDemand} regular demand. Population growth paused.</p>
            :<div className="tc-sovereign-policy"><p>Use about {CONSERVATION.grainReductionPercent}% less grain for {CONSERVATION.turns} months. Population growth pauses. Costs {CONSERVATION.cost} coin.</p>
            {actionButton('Start food conservation',{type:'conserve'})}</div>}
        </section>:null}
        {player.project?<p>{BUILDINGS[player.project.building].name} under construction · {player.project.remaining} remaining</p>:null}
        {active?<div className="tc-sovereign-projects">{buildings.map(building=><div key={building}>
          <div>{BUILDINGS[building].description} <small>{BUILDINGS[building].cost} coin · {BUILDINGS[building].turns} months · {BUILDINGS[building].upkeep} upkeep</small></div>
          {actionButton(`Build ${BUILDINGS[building].name}`,{type:'build',building})}
        </div>)}</div>:null}
      </>:<>
        <p>Population {region.population} · Grain {region.grain} · Stability {region.stability}</p>
        <p>{relation?`Trust ${relation.trust} · ${relation.mutualAid?'Mutual aid active':relation.market?'Open market':'No active accords'}`:'No shared route with Ivesh.'}</p>
        {relation&&active?<div className="tc-sovereign-projects">
          {treaties.map(treaty=><div key={treaty}><div>{TREATIES[treaty].description}</div>{actionButton(`Offer ${TREATIES[treaty].name}`,{type:'offer',partner:selected,treaty})}</div>)}
          <div><div>Send {TRADE_RULES.aidGrain} grain and {TRADE_RULES.aidCoin} coin as a gift.</div>{actionButton('Send aid',{type:'aid',partner:selected})}</div>
          <div className="tc-sovereign-trade">
            <label>Trade<select value={direction} onChange={event=>setDirection(event.currentTarget.value as Direction)}><option value="buy">Buy grain</option><option value="sell">Sell grain</option></select></label>
            <label>Quantity<input type="number" min={TRADE_RULES.minimum} max={TRADE_RULES.depotMax} value={Number.isFinite(quantity)?quantity:''} onChange={event=>setQuantity(event.currentTarget.valueAsNumber)}/></label>
            {actionButton(quote.ok&&quote.trade?`Confirm trade · ${direction==='buy'?quote.trade.paid+' coin cost':quote.trade.earned+' coin income'}`:'Confirm trade',trade)}
          </div>
        </div>:null}
      </>}
      {active?<button type="button" onClick={()=>act({type:'wait'})}>Advance month without an order</button>:null}
    </div></div>
    {notice?<p role="status">{notice}</p>:null}
    <details open><summary>Charter goals · {view.goals.stableTurns}/{VICTORY.stableTurns} consecutive qualifying months</summary>
      <ul className="tc-sovereign-goals">{goals.map(([done,label])=><li key={label}>{label} <small>{done?'Met':'Pending'}</small></li>)}</ul>
    </details>
    {view.reports.length?<details><summary>Monthly record</summary><ul>{view.reports.map((row,i)=><li key={row.code+i}>{reportText(row)}</li>)}</ul></details>:null}
    {view.failure?<p>{({deadline:'The charter deadline passed.',insolvent:'The treasury could not sustain Ivesh.',civicCollapse:'Stability collapsed.'})[view.failure]}</p>:null}
  </section>;
}
