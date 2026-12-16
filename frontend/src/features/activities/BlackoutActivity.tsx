import { ActivityNativeDisplayButton } from './ActivityViewport';
import { ActivityGraphicsSelect, useActivityGraphics } from './ActivityGraphics';
import {useId,useMemo,useRef,useState} from 'react';
import {advanceScenario,createScenario,loadScenario,projectScenario,saveScenario,ROOMS,LINKS,DAMPENER,LAMP_CAPACITY,STRAIN_LIMIT} from '../../../../backend/src/services/activities/blackout/scenario.mjs';
import BlackoutViewport,{type BlackoutAim} from './BlackoutViewport';
import {blackoutStart,buildBlackoutScene} from './blackoutScene';
import {useBlackoutSpindleAudio} from './blackoutSpindleAudio';
import './blackout-activity.css';

type State=ReturnType<typeof createScenario>;
type Action=Parameters<typeof advanceScenario>[1];
type View=ReturnType<typeof projectScenario>;
const objectiveText={
  spindle:'Find the sun spindle in the Moth Locker.',power:'Fit the spindle in the Spindle Chamber.',
  index:'Read the prism index in the Index Stacks.',lens:'Recover the lens from the Nightglass Vault.',
  extraction:'Return to the Departure Dock and leave with the lens.',
};
const reasons:Record<string,string>={POWER_REQUIRED:'Needs spindle power',SEAL_REQUIRED:'Needs the prism index',
  LIFT_LOCKED:'The vault releases this lift',SPINDLE_REQUIRED:'Requires the sun spindle',NO_COVER:'No cover in this room',LAMP_EMPTY:'No lamp charge',
  NO_DAMPENER:'You already placed the dampener',NOTHING_TO_USE:'Nothing to use here',SCENARIO_COMPLETE:'The expedition has ended'};
function Floorplan({view}:{view:View}){
  const known=new Set(view.rooms.map(room=>room.id));
  const sensedRoom=view.threatCue&&'room' in view.threatCue?view.threatCue.room:null;
  return <svg className="tc-blackout-map" viewBox="0 0 105 105" role="img" aria-label="Explored routes and nearby rooms, also listed as controls">
    <path d="M5 5H100V100H5Z M5 32H100 M5 64H100 M32 5V100 M64 5V100" fill="none" stroke="#293b46" strokeWidth=".2"/>
    {LINKS.filter(edge=>known.has(edge.from)&&known.has(edge.to)).map(edge=>{
      const from=ROOMS[edge.from],to=ROOMS[edge.to];
      const closed=edge.lock==='seal'&&!view.seal||edge.lock==='power'&&!view.power||edge.lock==='core'&&!view.core;
      return <path key={edge.from+edge.to} d={`M${from.x} ${from.y} L${to.x} ${to.y}`} fill="none" stroke={closed?'#866f64':'#80a2af'} strokeDasharray={closed?'1.5 2':undefined} strokeWidth=".65"/>;
    })}
    {view.rooms.map(room=><g key={room.id}>
      <rect x={room.x-2} y={room.y-2} width="4" height="4" fill={room.id===view.player?'#e7eccc':'#192630'} stroke={room.id===sensedRoom?'#f4af88':'#92abbb'} strokeWidth={room.id===sensedRoom?'.8':'.35'}/>
      <text x={room.x} y={room.y-3.5} textAnchor={room.x>83?'end':room.x<15?'start':'middle'} fill={room.visited?'#d7e8ef':'#8fa6b6'} fontSize="2.9">{room.name}</text>
    </g>)}
  </svg>;
}
export default function BlackoutActivity({saveKey,onExit}:{saveKey:string;onExit:()=>void}){
  const dampenerHint=useId();
  const graphics=useActivityGraphics('trycord.blackout.graphics.v1');
  const [state,setState]=useState<State|null>(null);
  const [menu,setMenu]=useState(true);
  const [companion,setCompanion]=useState<'spotter'|'technician'|'none'>('spotter');
  const [seed,setSeed]=useState(15);
  const [notice,setNotice]=useState('');
  const [saved,setSaved]=useState(()=>{try{return !!localStorage.getItem(saveKey);}catch{return false;}});
  const yaw=useRef(0);
  const [aim,setAim]=useState<BlackoutAim|null>(null);
  const face=(target:BlackoutAim['target'])=>setAim(old=>({target,revision:(old?.revision??0)+1}));
  const view=useMemo(()=>state?projectScenario(state):null,[state]);
  const scene=useMemo(()=>view?.result==='running'?buildBlackoutScene(view):null,[view]);
  const audio=useBlackoutSpindleAudio(!menu&&view?.result==='running');
  function open(next:State){setState(next);setMenu(false);setAim(null);setNotice('');}
  function act(action:Action){
    if(!state)return;
    const result=advanceScenario(state,action);
    if(result.ok){
      setState(result.state);setNotice('');
      let heard:{pan:number}|undefined;
      if(audio.enabled){
        const next=projectScenario(result.state), cue=next.threatCue;
        if(cue){
          const changed=next.player!==view?.player;
          const room=changed?buildBlackoutScene(next):scene;
          const door='room' in cue?room?.exits.find(exit=>exit.room===cue.room && !exit.blocked):null;
          const facing=changed&&room?blackoutStart(room,view?.player).yaw:yaw.current;
          heard={pan:door?Math.sin(door.yaw-facing)*.8:0};
        }
      }
      audio.play(result.state.report,heard);
    }
    else setNotice(reasons[result.code]??'This action is unavailable.');
  }
  function save(){
    if(!state)return;
    try{localStorage.setItem(saveKey,JSON.stringify(saveScenario(state)));setNotice('Saved on this device.');setSaved(true);}
    catch{setNotice('Could not save on this device.');}
  }
  function load(){
    try{open(loadScenario(JSON.parse(localStorage.getItem(saveKey)??'null')));}
    catch{setNotice('This device save could not be loaded.');}
  }
  if(menu||!view)return <section className="tc-blackout tc-blackout-menu" aria-label="Blackout activity">
    <div className="tc-blackout-iris" aria-hidden="true"><i/><i/><i/></div>
    <div><p className="tc-blackout-kicker">NIGHTGLASS OBSERVATORY / SOLO EXPEDITION</p>
      <h2>Blackout</h2><p>Recover the lens and get back to the dock. Noise carries. Light makes it easier to see, and easier to be seen. Your single-use hush field muffles local sounds temporarily.</p>
      <form className="tc-blackout-row" onSubmit={event=>{event.preventDefault();try{open(createScenario({seed,companion}));}catch{setNotice('Enter a whole seed from 0 to 4,294,967,295.');}}}>
        <label>Crew companion<select value={companion} onChange={event=>setCompanion(event.currentTarget.value as typeof companion)}>
          <option value="spotter">Spotter · warns of nearby movement</option>
          <option value="technician">Technician · carries a spare pack</option>
          <option value="none">No companion</option>
        </select></label>
        <label>Scenario seed<input type="number" min={0} max={4294967295} required value={Number.isFinite(seed)?seed:''} onChange={event=>setSeed(event.currentTarget.valueAsNumber)}/></label>
        <button type="submit">{state?'Start new expedition':'Enter the observatory'}</button>
      </form>
      <div className="tc-blackout-row">
        {state?<button type="button" onClick={()=>{setMenu(false);setNotice('');}}>Resume</button>:null}
        {saved?<button type="button" onClick={load}>Load local save</button>:null}
        <ActivityNativeDisplayButton />
        <button type="button" onClick={onExit}>Return to Trycord</button>
      </div>
      <div className="tc-blackout-row"><ActivityGraphicsSelect {...graphics}/></div>
      {notice?<p role="status">{notice}</p>:null}
    </div>
  </section>;
  const active=view.result==='running';
  const cue=view.threatCue;
  const cueText=cue?.kind==='sighted'?`Wisp sighted: ${ROOMS[cue.room].name} (${cue.mode}).`:cue?.kind==='spotter'?`Spotter heard movement near ${ROOMS[cue.room].name}.`:cue?'Movement nearby.':null;
  return <section className="tc-blackout" aria-label="Blackout activity">
    <header className="tc-blackout-row tc-blackout-heading">
      <div><p className="tc-blackout-kicker">BLACKOUT / NIGHTGLASS</p>
        <h2>{active?ROOMS[view.player].name:view.result==='won'?'Extraction complete':'Expedition lost'}</h2>
        <p>Turn {view.turn} · {view.remainingTurns} remaining</p></div>
      <div className="tc-blackout-row">{active&&audio.available?<button type="button" aria-pressed={audio.enabled} onClick={()=>void audio.toggle()}>Game audio {audio.enabled?'on':'off'}</button>:null}{active&&audio.enabled?<label>Game volume <input type="range" min={0} max={100} value={Math.round(audio.volume*100)} onChange={event=>audio.adjustVolume(event.currentTarget.valueAsNumber/100)}/></label>:null}<button type="button" onClick={save}>Save</button><button type="button" onClick={()=>{setMenu(true);setNotice('');}}>Menu</button></div>
    </header>
    {active&&scene?<div>
      <BlackoutViewport quality={graphics.quality} view={view} scene={scene} aim={aim} act={act} onYaw={value=>{yaw.current=value;}}/>
      <p className="tc-nightglass-controls">WASD to walk. Drag or use arrows to look. E uses a nearby door or object. Walking inside a room does not spend a turn.</p>
    </div>:null}
    <dl className="tc-blackout-resources">
      <div><dt>Lamp cells</dt><dd>{view.charge}/{LAMP_CAPACITY}</dd></div><div><dt>Strain</dt><dd>{view.strain}/{STRAIN_LIMIT}</dd></div>
      <div><dt>Decoys</dt><dd>{view.decoys}</dd></div><div><dt>Lamp</dt><dd>{view.lamp?'On':'Off'}</dd></div>
    </dl>
    <div className="tc-blackout-layout"><Floorplan view={view}/>
      <div className="tc-blackout-console">
        {active?<><h3>Current objective</h3><p>{objectiveText[view.objective]}</p>
          <p role="status">{cueText??'No nearby movement detected.'}{view.hiding?' You are in cover.':''}</p>
          <div aria-live="polite">
            {view.version>=2&&view.player==='dynamo'&&view.spindle&&!view.power?<p>Fitting the spindle will draw the Wisp. You have one action before the first pulse.</p>:null}
            {view.spindleHum?.phase==='primed'?<p>Spindle winding up. Hum starts after your next action. Use the alcove, place a hush field, or move on.</p>
              :view.spindleHum?<p>{view.spindleHum.muffled?'Muffled spindle hum':'Spindle hum'} · {view.spindleHum.pulsesRemaining ? `${view.spindleHum.pulsesRemaining} ${view.spindleHum.pulsesRemaining===1?'pulse':'pulses'} left`:'fading'}</p>:null}
            {view.alcoveBreather>0?<p>Emergency alcove · Listen or leave cover safely this turn.</p>
              :view.player==='dynamo'&&view.power&&view.version>=2&&!view.alcoveUsed?<p>Emergency alcove · One use. Eases up to 2 Strain.</p>:null}
          </div>
          {view.dampener?<p>Hush field in {ROOMS[view.dampener.room].name} · {view.dampener.remainingTurns} {view.dampener.remainingTurns===1?'turn':'turns'} left</p>:null}
          <div className="tc-blackout-row">
            {view.interaction?<div><button type="button" disabled={!!view.interaction.blocked} onClick={()=>act({type:'interact'})}>{view.interaction.label}</button>{!view.hiding?<button type="button" className="tc-blackout-decoy" onClick={()=>face('equipment')}>Face equipment</button>:null}{view.interaction.blocked?<small>{reasons[view.interaction.blocked]}</small>:null}</div>:null}
            <button type="button" disabled={!view.charge&&!view.lamp} onClick={()=>act({type:'lamp'})}>{view.lamp?'Switch lamp off':'Switch lamp on'}</button>
            {ROOMS[view.player].cover?(view.hiding&&view.version>=2
              ?<button type="button" onClick={()=>act({type:'stand'})}>Leave room cover</button>
              :<button type="button" onClick={()=>act({type:'hide'})}>Take cover</button>):null}
            <button type="button" onClick={()=>act({type:'wait'})}>Wait a turn</button>
            {view.dampenerCharges>0?<button type="button" aria-describedby={dampenerHint} onClick={()=>act({type:'dampen'})}>Place hush field</button>:null}
          </div>
          {view.dampenerCharges>0?<small id={dampenerHint}>Single use · muffles actions in this room for {DAMPENER.turns} turns. Lamps and decoys still work normally.</small>:null}
          <h3>Exits</h3><ul className="tc-blackout-exits">{view.exits.map(exit=><li key={exit.room}>
            <button type="button" disabled={!!exit.blocked} onClick={()=>act({type:'move',room:exit.room})}>{ROOMS[exit.room].name}</button>
            {!view.hiding?<button type="button" className="tc-blackout-decoy" onClick={()=>face(exit.room)}>Face {ROOMS[exit.room].name}</button>:null}
            {exit.blocked?<small>{reasons[exit.blocked]}</small>:view.decoys>0?<button type="button" className="tc-blackout-decoy" onClick={()=>act({type:'decoy',room:exit.room})}>Decoy toward {ROOMS[exit.room].name}</button>:null}
          </li>)}</ul>
        </>:<p>{view.result==='won'?'The crew escaped with the Nightglass lens.':'The crew did not make it out with the lens.'}</p>}
      </div>
    </div>
    {notice?<p role="status">{notice}</p>:null}
    {view.report.length?<details open><summary>Last turn</summary><ul>{view.report.map((entry,i)=><li key={entry.code+i}>{entry.text}</li>)}</ul></details>:null}
  </section>;
}
