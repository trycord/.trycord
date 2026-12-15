import {useEffect,useRef,useState} from 'react';
import {availablePower,bridgeAction,bridgeField,bridgeMission,defaults,MISSION_SECONDS,rescueDuration,stations,terminal,tickBridge,usedPower,type Action,type Assignment,type Order,type Ship,type Station} from './bridgeSimulation';
import BridgeViewport, { type BridgeQuality } from './BridgeViewport';
import './bridge-activity.css';

const objectives={
  signal:'Verify the beacon and chart a safe corridor.',
  outbound:'Approach the distress pod.',
  rescue:'Hold position and bring survivors aboard.',
  return:'Bring the survivors back to harbor.',
  docking:'Request clearance and dock at low speed.',
  won:'Survivors delivered',lost:'Rescue failed',
};
const roles:Record<Station,string>={
  captain:'Issue the orders that advance the mission.',
  navigation:'Plot your course and set the ship’s approach speed.',
  engineering:'Allocate the finite reactor output across four systems.',
  tactical:'Chart the hazardous corridor and protect the hull.',
  science:'Identify the hazard so Navigation can plot a sheltered course.',
  comms:'Verify the beacon, coordinate transfer, and obtain clearance.',
};
const orderList:Order[]=['intercept','recover','return','dock'];
function ThrottleControl({ship,editable,apply,commit}:{ship:Ship;editable:boolean;apply:(action:Action)=>void;commit:boolean}){
  const [draft,setDraft]=useState<number|null>(null);
  const target=draft??ship.throttle;
  return <label>Throttle <input type="range" min="0" max="1" step=".05" value={commit?target:ship.throttle} disabled={!editable}
    onChange={event=>commit?setDraft(event.target.valueAsNumber):apply({type:'throttle',value:event.target.valueAsNumber})}/> {Math.round((commit?target:ship.throttle)*100)}%
    {commit?<button type="button" disabled={!editable||target===ship.throttle} onClick={()=>{apply({type:'throttle',value:target});setDraft(null);}}>Set throttle</button>:null}
  </label>;
}
export function RoleConsole({station,ship,apply,editable,commitThrottle=false}:{station:Station;ship:Ship;apply:(action:Action)=>void;editable:boolean;commitThrottle?:boolean}){
  const weather=bridgeField(ship);
  const forecast=weather.observed?(weather.surging?`Surge active · clears in ${Math.ceil(weather.seconds)}s`:`Next surge in ${Math.ceil(weather.seconds)}s`):'No live forecast';
  const button=(name:string,action:Action,valid=true)=><button type="button" disabled={!editable||!valid} onClick={()=>apply(action)}>{name}</button>;
  if(station==='captain')return <div className="tc-bridge-command">
    {orderList.map(value=><button type="button" key={value} disabled={!editable||bridgeAction(ship,{type:'order',value})===ship}
      onClick={()=>apply({type:'order',value})}>{value}</button>)}
    <p>Current order: <strong>{ship.order}</strong>{ship.phase==='signal'&&(!ship.authenticated||!ship.scanned)
      ? ' · Waiting for beacon authentication and a corridor scan.'
      : ship.phase==='rescue'&&ship.recovered<rescueDuration?' · Return unlocks when the survivors are aboard.'
      : ship.phase==='docking'&&!ship.clearance?' · Waiting for docking clearance.':''}</p>
  </div>;
  if(station==='navigation')return <div className="tc-bridge-command">
    {(['hold','sheltered','direct'] as const).map(value=><button type="button" key={value} disabled={!editable||(value==='sheltered'&&(!ship.scanned||!ship.identified))} aria-pressed={ship.course===value}
      onClick={()=>apply({type:'course',value})}>{value}</button>)}
    {ship.phase==='outbound'||ship.phase==='return'?<p>{forecast}{weather.field?' · In radiation field':' · Outside radiation field'}</p>:null}
    <ThrottleControl ship={ship} editable={editable} apply={apply} commit={commitThrottle}/>
    {ship.phase==='docking'?<p>Docking: aim for 15–30% throttle, with drive power available.</p>:null}
  </div>;
  if(station==='engineering')return <div>
    <p>Reactor capacity: {usedPower(ship)} / {availablePower} units</p>
    <p>Sensors {Math.ceil(ship.sensorIntegrity)}% · Shield systems {Math.ceil(ship.shieldIntegrity)}% · Repair kits {ship.repairKits}</p>
    {button('Repair equipment',{type:'repair'},bridgeAction(ship,{type:'repair'})!==ship)}
    <div className="tc-bridge-buses">{(Object.keys(ship.power) as Array<keyof Ship['power']>).map(bus=><div key={bus}>
      <strong>{bus}</strong><output>{ship.power[bus]}</output>
      <button type="button" aria-label={`Reduce ${bus} power`} disabled={!editable||!ship.power[bus]} onClick={()=>apply({type:'power',bus,delta:-1})}>−</button>
      <button type="button" aria-label={`Increase ${bus} power`} disabled={!editable||ship.power[bus]>=4||usedPower(ship)>=availablePower}
        onClick={()=>apply({type:'power',bus,delta:1})}>+</button>
    </div>)}</div>
  </div>;
  if(station==='science')return <div className="tc-bridge-command">
    {button(ship.identified?'Hazard identified':'Analyze hazard',{type:'analyze'},bridgeAction(ship,{type:'analyze'})!==ship)}
    <p>{forecast}</p>
    <p>{ship.identified?'Navigation can now use a sheltered route. Sensors and comms power keep the forecast live.':'Analysis needs Tactical’s scan, two comms power units, and working sensors.'}</p>
  </div>;
  if(station==='tactical')return <div className="tc-bridge-command">
    {button(ship.scanned?'Corridor mapped':'Scan corridor',{type:'scan'},bridgeAction(ship,{type:'scan'})!==ship)}
    {button(ship.shield?'Lower shields':'Raise shields',{type:'shield'},bridgeAction(ship,{type:'shield'})!==ship)}
    <p>Scan requires one shield-bus unit. Protection requires two while shields are raised.</p>
  </div>;
  return <div className="tc-bridge-command">
    {button(ship.authenticated?'Beacon verified':'Verify distress beacon',{type:'authenticate'},ship.phase==='signal'&&!ship.authenticated&&ship.power.comms>=2)}
    {button(ship.transfer?'Transfer link open':'Open transfer link',{type:'transfer'},ship.phase==='rescue'&&ship.order==='recover'&&!ship.transfer&&ship.velocity<.08&&ship.power.comms>=2)}
    {button(ship.clearance?'Clearance granted':'Request docking clearance',{type:'clearance'},ship.phase==='docking'&&!ship.clearance&&ship.power.comms>=2)}
    <p>Comms needs two reactor units. Transfer requires a rescue order and a stationary ship.</p>
  </div>;
}
export default function BridgeActivity({onExit}:{onExit:()=>void}){
  const [ship,setShip]=useState(bridgeMission), current=useRef(ship);
  const [page,setPage]=useState<'main'|'flight'|'paused'>('main');
  const [assignment,setAssignment]=useState<Assignment>(defaults);
  const [station,setStation]=useState<Station>('captain');
  const [focus,setFocus]=useState<{station:Station;revision:number}|null>(null);
  const [quality,setQuality]=useState<BridgeQuality>('medium');
  function selectStation(value:Station,changeView:boolean){
    setStation(value);
    if(changeView)setFocus(prev=>({station:value,revision:(prev?.revision??0)+1}));
  }
  const active=page==='flight'&&!terminal(ship);
  function assign(role:Station,value:Assignment[Station]){
    setAssignment(prev=>({...prev,[role]:value}));
  }
  function apply(action:Action){
    current.current=bridgeAction(current.current,action);
    setShip(current.current);
  }
  useEffect(()=>{
    if(!active)return;
    const run=window.setInterval(()=>{
      if(document.visibilityState==='hidden')return;
      current.current=tickBridge(current.current,assignment,.05);
      setShip(current.current);
    },50);
    return ()=>window.clearInterval(run);
  },[active,assignment]);
  function start(reset:boolean){
    if(reset){current.current=bridgeMission();setShip(current.current);}
    setPage('flight');
  }
  return <section className="tc-bridge" aria-label="Bridge activity" onKeyDown={e=>{
    if(e.key==='Escape'&&active){e.stopPropagation();setPage('paused');}
  }}>
    <BridgeViewport ship={ship} assignments={assignment} active={active} focus={focus} select={value=>selectStation(value,false)} quality={quality}/>
    {active?<div className="tc-bridge-console">
      <header><div><span className="tc-bridge-eyebrow">TSV Wayfarer</span><strong>{objectives[ship.phase]}</strong></div>
        <time aria-label="Seconds remaining">{Math.max(0,Math.ceil(MISSION_SECONDS-ship.time))} s</time>
        <button type="button" onClick={()=>setPage('paused')}>Pause</button></header>
      <dl className="tc-bridge-gauges">
        <div><dt>Hull</dt><dd><meter aria-label="Hull integrity" min={0} max={100} value={ship.hull}/>{Math.ceil(ship.hull)}%</dd></div>
        <div><dt>Speed</dt><dd>{Math.round(ship.velocity*100)}%</dd></div>
        <div><dt>Heat</dt><dd><meter aria-label="Reactor heat" min={0} max={100} low={70} high={90} optimum={0} value={ship.heat}/>{Math.floor(ship.heat)}%</dd></div>
        {ship.phase==='rescue'?<div><dt>Transfer</dt><dd><progress aria-label="Rescue progress" max={rescueDuration} value={ship.recovered}/></dd></div>:null}
      </dl>
      <div className="tc-bridge-stations" aria-label="Stations">
        {stations.map(name=><button type="button" key={name} onClick={()=>selectStation(name,true)} aria-label={name+' '+(assignment[name]==='crew'?'Crew':'You')} aria-pressed={station===name}>{name}<small>{assignment[name]==='crew'?'Crew':'You'}</small></button>)}
      </div>
      <section className="tc-bridge-role" aria-label={station+' station'}>
        <header><div><h3>{station}</h3><p>{roles[station]}</p></div>
          <button type="button" onClick={()=>assign(station,assignment[station]==='player'?'crew':'player')}>{assignment[station]==='player'?'Hand to crew':'Take station'}</button></header>
        <RoleConsole station={station} ship={ship} editable={assignment[station]==='player'} apply={apply}/>
      </section>
      <details className="tc-bridge-log"><summary>Ship log · {ship.log[0]}</summary><ol>{ship.log.map((line,i)=><li key={line+i}>{line}</li>)}</ol></details>
    </div>:<div className="tc-bridge-menu">
      <p className="tc-bridge-eyebrow">Bridge / Solo</p>
      <h2>{terminal(ship)?objectives[ship.phase]:page==='paused'?'Flight paused':'The Hollow Passage'}</h2>
      <p>{terminal(ship)?ship.log[0]:'Six stations. One ship. Walk with WASD, look with the mouse or arrow keys, and press E near a console. You can also focus a station directly.'}</p>
      {!terminal(ship)?<div className="tc-bridge-assignments">{stations.map(name=><label key={name}>{name}
        <select aria-label={name} value={assignment[name]} onChange={e=>assign(name,e.target.value as Assignment[Station])}><option value="player">Take station</option><option value="crew">Crew</option></select>
      </label>)}</div>:null}
      {!terminal(ship)?<label>Graphics
        <select value={quality} onChange={event=>setQuality(event.currentTarget.value as BridgeQuality)}>
          {(['potato','low','medium','high','ultra'] as const).map(level=><option key={level} value={level}>{level}</option>)}
        </select>
      </label>:null}
      <div className="tc-bridge-menu-actions">
        <button type="button" onClick={()=>start(page!=='paused')}>{terminal(ship)?'Replay mission':page==='paused'?'Resume':'Launch rescue'}</button>
        <button type="button" onClick={onExit}>Leave activity</button>
      </div>
    </div>}
  </section>;
}
