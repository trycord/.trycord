import {useEffect,useRef,useState} from 'react';
import {availablePower,bridgeAction,bridgeMission,defaults,MISSION_SECONDS,rescueDuration,stations,terminal,tickBridge,usedPower,type Action,type Assignment,type Order,type Ship,type Station} from './bridgeSimulation';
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
  comms:'Verify the beacon, coordinate transfer, and obtain clearance.',
};
const orderList:Order[]=['intercept','recover','return','dock'];
const stars=Array.from({length:43},(_,i)=>({x:(i*177)%791+4,y:(i*79)%252+4}));
function ForwardView({ship}:{ship:Ship}){
  const nearing=ship.phase==='rescue'||ship.phase==='docking';
  const distance=nearing?0:1-Math.min(1,ship.leg);
  const approach=.6+(.55*(1-distance));
  const harbor=ship.phase==='return'||ship.phase==='docking'||ship.phase==='won';
  return <div className="tc-bridge-forward">
    <svg viewBox="0 0 800 260" role="img" aria-label="Forward cockpit view">
      <g fill="#8bb4c9">{stars.map(({x,y},i)=><circle cx={x} cy={y} r={i%7===0?1.8:.7} opacity={i%7===0?.85:.44} key={i}/>)}</g>
      <g transform={`translate(400 130) scale(${approach})`}>
        {harbor?<path d="M-102 44V-38H-51V-61H51V-38H102V44H47V10H-47V44Z" fill="#284755" stroke="#a2cacf" strokeWidth="3"/>:
          <path d="m-23 -34 51 9 23 25-35 22-49-12-16-29Z" fill="#814c32" stroke="#ffbb86" strokeWidth="3"/>}
        <path d="M-34 0H-16m32 0h18m-34 -34v18m0 32v18" stroke="#c7edff" fill="none" strokeWidth="1.5"/>
      </g>
      <path d="M0 0H800L752 20H48ZM0 0l82 100-44 160H0Zm800 0-82 100 44 160h38ZM0 260l73-40h654l73 40Z" fill="#142029" stroke="#597588"/>
      <path d="M56 18 98 99 54 238m690-220-42 81 44 139M180 236h440" stroke="#7eaabd" opacity=".8" fill="none"/>
    </svg>
    <div><strong>{harbor?'Harbor approach':'Distress sector'}</strong>
      <span>{ship.phase==='signal'?'Awaiting intercept order':nearing?'In close proximity':`${Math.round(distance*100)}% of current leg remaining`}</span></div>
  </div>;
}
function RoleConsole({station,ship,apply,editable}:{station:Station;ship:Ship;apply:(action:Action)=>void;editable:boolean}){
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
    {(['hold','sheltered','direct'] as const).map(value=><button type="button" key={value} disabled={!editable} aria-pressed={ship.course===value}
      onClick={()=>apply({type:'course',value})}>{value}</button>)}
    <label>Throttle <input type="range" min="0" max="1" step=".05" value={ship.throttle} disabled={!editable}
      onChange={e=>apply({type:'throttle',value:e.target.valueAsNumber})}/> {Math.round(ship.throttle*100)}%</label>
    {ship.phase==='docking'?<p>Docking: aim for 15–30% throttle, with drive power available.</p>:null}
  </div>;
  if(station==='engineering')return <div>
    <p>Reactor capacity: {usedPower(ship)} / {availablePower} units</p>
    <div className="tc-bridge-buses">{(Object.keys(ship.power) as Array<keyof Ship['power']>).map(bus=><div key={bus}>
      <strong>{bus}</strong><output>{ship.power[bus]}</output>
      <button type="button" aria-label={`Reduce ${bus} power`} disabled={!editable||!ship.power[bus]} onClick={()=>apply({type:'power',bus,delta:-1})}>−</button>
      <button type="button" aria-label={`Increase ${bus} power`} disabled={!editable||ship.power[bus]>=4||usedPower(ship)>=availablePower}
        onClick={()=>apply({type:'power',bus,delta:1})}>+</button>
    </div>)}</div>
  </div>;
  if(station==='tactical')return <div className="tc-bridge-command">
    {button(ship.scanned?'Corridor mapped':'Scan corridor',{type:'scan'},!ship.scanned&&ship.power.shield>=1)}
    {button(ship.shield?'Lower shields':'Raise shields',{type:'shield'},ship.shield||ship.power.shield>=1)}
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
    <ForwardView ship={ship}/>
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
        {stations.map(name=><button type="button" key={name} onClick={()=>setStation(name)} aria-label={name+' '+(assignment[name]==='crew'?'Crew':'You')} aria-pressed={station===name}>{name}<small>{assignment[name]==='crew'?'Crew':'You'}</small></button>)}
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
      <p>{terminal(ship)?ship.log[0]:'Five stations. One ship. Take a station yourself or leave it to your simulated crew.'}</p>
      {!terminal(ship)?<div className="tc-bridge-assignments">{stations.map(name=><label key={name}>{name}
        <select value={assignment[name]} onChange={e=>assign(name,e.target.value as Assignment[Station])}><option value="player">Take station</option><option value="crew">Crew</option></select>
      </label>)}</div>:null}
      <div className="tc-bridge-menu-actions">
        <button type="button" onClick={()=>start(page!=='paused')}>{terminal(ship)?'Replay mission':page==='paused'?'Resume':'Launch rescue'}</button>
        <button type="button" onClick={onExit}>Leave activity</button>
      </div>
    </div>}
  </section>;
}
