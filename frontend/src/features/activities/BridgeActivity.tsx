import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {ASTEROIDS,bridgeMission,HARBOR,LIMIT,POD,RADIATION,tickBridge,type BridgeState,type Point,type ShipPower,type Stations} from './bridgeSimulation';
import './bridge-activity.css';

const directions:Record<string,Point>={
  w:{x:0,y:-1},arrowup:{x:0,y:-1},a:{x:-1,y:0},arrowleft:{x:-1,y:0},
  s:{x:0,y:1},arrowdown:{x:0,y:1},d:{x:1,y:0},arrowright:{x:1,y:0},
};
const systems:ShipPower[]=['drive','shields','cooling'];
const defaultStations:Stations={helm:'pilot',systems:'crew'};
const hazardMarks=Array.from({length:43},(_,i)=>({x:((i*177)%791)+4,y:((i*79)%348)+4}));

function TacticalPlot({state}:{state:BridgeState}){
  const destination=state.stage==='return'||state.stage==='won'?HARBOR:POD;
  return <svg className="tc-bridge-plot" viewBox="0 0 800 360" role="img" aria-label="Rescue area: harbor on the left, asteroid field in the middle, distress pod in the radiation field on the right.">
    <g className="tc-bridge-stars">{hazardMarks.map(({x,y},i)=><circle key={i} cx={x} cy={y} r={i%6===0?1.6:.8}/>)}</g>
    <circle className="tc-bridge-radiation" cx={RADIATION.x} cy={RADIATION.y} r={RADIATION.r}/>
    <text className="tc-bridge-plot-label" x="588" y="284">RADIATION</text>
    {ASTEROIDS.map(({x,y,r})=><g key={x}>
      <circle className="tc-bridge-asteroid" cx={x} cy={y} r={r}/>
      <path className="tc-bridge-rock-lines" d={`M${x-r*.79},${y-r*.45} L${x-r*.1},${y-r*.4} L${x+r*.48},${y+r*.6} M${x-r*.43},${y+r*.67} L${x+r*.23},${y+r*.13} L${x+r*.7},${y-r*.4}`}/>
    </g>)}
    <circle className="tc-bridge-destination" cx={destination.x} cy={destination.y} r="29"/>
    <path className="tc-bridge-pin" d={`M${HARBOR.x-8},${HARBOR.y}h16m-8,-8v16 M${POD.x-8},${POD.y}h16m-8,-8v16`}/>
    <text className="tc-bridge-plot-label" x={HARBOR.x} y={HARBOR.y+50}>HARBOR</text>
    {state.stage==='outbound'?<text className="tc-bridge-plot-label" x={POD.x} y={POD.y+49}>DISTRESS POD</text>:null}
    <g transform={`translate(${state.pos.x} ${state.pos.y})`}>
      {state.power==='shields'&&<circle className="tc-bridge-shield" r="15"/>}
      <path className="tc-bridge-ship" transform={`rotate(${Math.atan2(state.velocity.y,state.velocity.x)*180/Math.PI})`} d="M14 0L-9 10L-5 0L-9 -10Z"/>
    </g>
  </svg>;
}

export default function BridgeActivity({onExit}:{onExit:()=>void}){
  const [page,setPage]=useState<'main'|'flight'|'paused'>('main');
  const [state,setState]=useState(bridgeMission);
  const [stations,setStations]=useState<Stations>(defaultStations);
  const [power,setPower]=useState<ShipPower>('drive');
  const controls=useRef(new Set<string>());
  const model=useRef(state);
  const panel=useRef<HTMLElement>(null);
  const active=page==='flight'&&state.stage!=='won'&&state.stage!=='lost';
  useEffect(()=>{
    if(!active)return;
    let frame=0,last=0,display=0;
    const run=(now:number)=>{
      let x=0,y=0;
      for(const key of controls.current){x+=directions[key]?.x??0;y+=directions[key]?.y??0;}
      if(last)model.current=tickBridge(model.current,{x,y,recover:controls.current.has(' '),power,stations},(now-last)/1000);
      last=now;
      const s=model.current;
      if(now-display>=32||s.stage==='lost'||s.stage==='won'){setState(s);display=now;}
      if(s.stage!=='won'&&s.stage!=='lost')frame=requestAnimationFrame(run);
    };
    const clear=()=>controls.current.clear();
    window.addEventListener('blur',clear);
    frame=requestAnimationFrame(run);
    return ()=>{window.removeEventListener('blur',clear);cancelAnimationFrame(frame);};
  },[active,power,stations]);
  function start(restart:boolean){
    controls.current.clear();
    if(restart){model.current=bridgeMission();setState(model.current);setPower('drive');}
    setPage('flight');panel.current?.focus();
  }
  function hold(key:string){
    return {
      onPointerDown:(event:PointerEvent<HTMLButtonElement>)=>{
        event.currentTarget.setPointerCapture(event.pointerId);controls.current.add(key);
      },
      onPointerUp:()=>controls.current.delete(key),
      onPointerCancel:()=>controls.current.delete(key),
      onLostPointerCapture:()=>controls.current.delete(key),
    };
  }
  return <section className="tc-bridge" aria-label="Bridge activity" ref={panel} tabIndex={0}
    onKeyDown={event=>{
      if(!active||event.altKey||event.metaKey||event.ctrlKey)return;
      const key=event.key.toLowerCase();
      if(key==='escape'){event.stopPropagation();controls.current.clear();setPage('paused');return;}
      if(event.target!==panel.current)return;
      if(directions[key]||key===' '){event.preventDefault();controls.current.add(key);}
      if(stations.systems==='engineer'&&['1','2','3'].includes(key))setPower(systems[Number(key)-1]!);
    }}
    onKeyUp={e=>controls.current.delete(e.key.toLowerCase())}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))controls.current.clear();}}>
    <TacticalPlot state={state}/>
    {active?<div className="tc-bridge-console">
      <header><strong>{state.stage==='return'?'Return to harbor':'Recover the distress pod'}</strong>
        <time aria-label="Seconds remaining">{Math.max(0,Math.ceil(LIMIT-state.time))} s</time>
        <button type="button" onClick={()=>{controls.current.clear();setPage('paused');}}>Pause</button></header>
      <dl className="tc-bridge-gauges">
        <div><dt>Hull</dt><dd><meter aria-label="Hull integrity" min={0} max={100} value={state.hull}/>{Math.ceil(state.hull)}%</dd></div>
        <div><dt>Heat</dt><dd><meter aria-label="Reactor heat" min={0} max={100} low={70} high={90} optimum={0} value={state.heat}/>{Math.floor(state.heat)}%</dd></div>
        {state.stage==='outbound'&&state.recovery>0?<div><dt>Recovery</dt><dd><progress aria-label="Rescue progress" max={2.2} value={state.recovery}/></dd></div>:null}
      </dl>
      <div className="tc-bridge-controls">
        {stations.helm==='pilot'?<fieldset><legend>Helm · WASD / arrows</legend>
          <div className="tc-bridge-direction">
            {Object.entries({w:'Up',a:'Left',s:'Down',d:'Right'}).map(([key,label])=><button type="button" key={key} aria-label={label} {...hold(key)}>{({Up:'↑',Left:'←',Down:'↓',Right:'→'})[label]}</button>)}
          </div>{state.stage==='outbound'?<button type="button" {...hold(' ')}>Hold to recover</button>:null}
        </fieldset>:<p>Crew at helm</p>}
        {stations.systems==='engineer'?<fieldset><legend>Engineering · 1 / 2 / 3</legend>
          {systems.map(mode=><button type="button" key={mode} aria-pressed={power===mode} onClick={()=>{setPower(mode);panel.current?.focus();}}>{mode}</button>)}
        </fieldset>:<p>Crew power: <strong>{state.power}</strong></p>}
      </div>
    </div>:<div className="tc-bridge-menu">
      <p className="tc-bridge-eyebrow">Bridge / Solo</p>
      <h2>{state.stage==='won'?'Rescue complete':state.stage==='lost'?'Mission lost':page==='paused'?'Flight paused':'The Hollow Passage'}</h2>
      <p>{state.reason||'Recover a stranded pod behind the radiation field, then bring its crew back before the corridor closes.'}</p>
      {!state.reason?<><p>Stop within the rescue ring and hold Space or Recover. Shift power from drive to shields or cooling to survive. Crew handles stations you leave unattended.</p>
        <label>Helm <select value={stations.helm} onChange={e=>setStations({...stations,helm:e.target.value as Stations['helm']})}><option value="pilot">Pilot</option><option value="crew">Crew</option></select></label>
        <label>Engineering <select value={stations.systems} onChange={e=>setStations({...stations,systems:e.target.value as Stations['systems']})}><option value="engineer">Engineer</option><option value="crew">Crew</option></select></label></>:null}
      <div className="tc-bridge-menu-actions">
        <button type="button" onClick={()=>start(page!=='paused')}>{state.reason?'Replay mission':page==='paused'?'Resume':'Launch rescue'}</button>
        <button type="button" onClick={onExit}>Leave activity</button>
      </div>
    </div>}
  </section>;
}
