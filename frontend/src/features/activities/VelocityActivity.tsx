import { ActivityNativeDisplayButton } from './ActivityViewport';
import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {advanceRace,CARS,createRace,projectRace,RACE_LIMITS,TICK_MS,TRACKS,
  type CarId,type TrackId,type Track,type Driver,type RaceInput,type RaceView} from '../../../../backend/src/services/activities/velocity/race.mjs';
import {disposeRelayWorld,paintRelayWorld} from './relayWebGL';
import {paintSceneFallback} from './clientSceneFallback';
import {buildVelocityCircuit,velocityCamera,velocityCar} from './velocityScene';
import './velocity-activity.css';

const circuits=(Object.keys(TRACKS) as TrackId[]);
const scenes=new Map<TrackId,ReturnType<typeof buildVelocityCircuit>>();
function sceneFor(track:Track){
  let scene=scenes.get(track.id);
  if(!scene){scene=buildVelocityCircuit(track);scenes.set(track.id,scene);}
  return scene;
}
function CircuitPreview({track}:{track:Track}){
  const xs=track.gates.map(g=>g.x/1000),zs=track.gates.map(g=>-g.z/1000);
  const x=Math.min(...xs)-16,z=Math.min(...zs)-16;
  const outline=xs.map((px,i)=>`${i?'L':'M'}${px} ${zs[i]}`).join(' ')+'Z';
  return <svg className="tc-velocity-circuit-preview" aria-hidden="true"
    viewBox={`${x} ${z} ${Math.max(...xs)-x+16} ${Math.max(...zs)-z+16}`}>
    <path d={outline}/><circle cx={xs[0]} cy={zs[0]} r={5}/>
  </svg>;
}
const keyboard:Record<string,'throttle'|'brake'|'left'|'right'|'recover'>={
  w:'throttle',arrowup:'throttle',s:'brake',arrowdown:'brake',a:'left',arrowleft:'left',
  d:'right',arrowright:'right',r:'recover',
};
type Input=typeof keyboard[string];
const time=(ms:number)=>{const cs=Math.floor(ms/10);return `${Math.floor(cs/6000)}:${String(Math.floor(cs/100)%60).padStart(2,'0')}.${String(cs%100).padStart(2,'0')}`;};
function mix(a:Driver|undefined,b:Driver,alpha:number){
  if(!a||a.recoveries!==b.recoveries)return b;
  const angle=((b.heading-a.heading+128)&255)-128;
  return {...b,x:a.x+(b.x-a.x)*alpha,z:a.z+(b.z-a.z)*alpha,heading:a.heading+angle*alpha};
}
function inputFrom(keys:Set<Input>):RaceInput {
  return {throttle:keys.has('throttle')?100:0,brake:keys.has('brake')?100:0,
    steer:100*(Number(keys.has('right'))-Number(keys.has('left'))),recover:keys.has('recover')};
}
export default function VelocityActivity({onExit}:{onExit:()=>void}){
  const [car,setCar]=useState<CarId>('vector'),[laps,setLaps]=useState(2),[rivals,setRivals]=useState(3);
  const [track,setTrack]=useState<TrackId>('meridian-loop');
  const [mode,setMode]=useState<'menu'|'racing'|'paused'|'results'>('menu');
  const [view,setView]=useState<RaceView>(()=>projectRace(createRace()));
  const canvas=useRef<HTMLCanvasElement>(null),model=useRef(createRace()),keys=useRef(new Set<Input>());
  function start(){
    model.current=createRace({car,laps,rivals,track});
    setView(projectRace(model.current));keys.current.clear();setMode('racing');
    canvas.current?.focus({preventScroll:true});
  }
  useEffect(()=>{
    const node=canvas.current,ctx=node?.getContext('2d',{alpha:false});
    if(!node||!ctx)return;
    const c=node,context=ctx;
    let last=0,carry=0,frame=0,lastHud=0,previous=model.current.cars,timer=0;
    function draw(now:number){
      if(document.visibilityState==='visible'){
        if(mode==='racing'){
          carry+=last?Math.min(200,now-last):0;
          while(carry>=TICK_MS){
            previous=model.current.cars;
            const result=advanceRace(model.current,inputFrom(keys.current));
            keys.current.delete('recover');
            carry-=TICK_MS;
            if(result.ok)model.current=result.state;
            if(model.current.phase==='finished'||model.current.cars[0]?.finishTick!=null){
              setView(projectRace(model.current));setMode('results');keys.current.clear();
              break;
            }
          }
        }
        const w=Math.min(1700,Math.max(260,Math.round(c.clientWidth*.91)));
        const h=Math.min(930,Math.max(190,Math.round(c.clientHeight*.91)));
        if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
        const cars=mode==='racing'?model.current.cars.map((d,i)=>mix(previous[i],d,Math.min(1,carry/TICK_MS))):model.current.cars;
        const circuit=TRACKS[model.current.track],scene=sceneFor(circuit);
        const own=cars[0]!;
        const camera=velocityCamera(own),actors=cars.flatMap(velocityCar);
        const sky=context.createLinearGradient(0,0,0,h*.72);
        sky.addColorStop(0,circuit.id==='breakwater-run'?'#345c7a':'#527c8f');
        sky.addColorStop(1,circuit.id==='breakwater-run'?'#b4c6ca':'#b3b395');
        context.fillStyle=sky;context.fillRect(0,0,w,h);
        if(!paintRelayWorld(context,camera,scene,actors,'#859391',2,w,h))
          paintSceneFallback(context,camera,scene,actors,w,h);
        if(mode==='racing'&&now-lastHud>=100){lastHud=now;setView(projectRace(model.current));}
      }
      last=now;
      if(mode==='racing')frame=requestAnimationFrame(draw);
      else timer=window.setTimeout(()=>draw(performance.now()),240);
    }
    function clear(){keys.current.clear();}
    window.addEventListener('blur',clear);
    // Browser visibility changes never advance this solo simulation.
    document.addEventListener('visibilitychange',clear);
    frame=requestAnimationFrame(draw);
    return ()=>{window.removeEventListener('blur',clear);document.removeEventListener('visibilitychange',clear);
      cancelAnimationFrame(frame);clearTimeout(timer);};
  },[mode]);
  useEffect(()=>{const node=canvas.current;return ()=>{if(node)disposeRelayWorld(node);};},[]);
  const player=view.standings.find(driver=>driver.id==='player')!;
  const hold=(key:Input)=>({
    onPointerDown:(event:PointerEvent<HTMLButtonElement>)=>{
      event.currentTarget.setPointerCapture(event.pointerId);keys.current.add(key);
    },onPointerUp:()=>keys.current.delete(key),onPointerCancel:()=>keys.current.delete(key),onLostPointerCapture:()=>keys.current.delete(key),
  });
  const pause=()=>{keys.current.clear();setMode('paused');};
  const resume=()=>{keys.current.clear();setMode('racing');canvas.current?.focus({preventScroll:true});};
  return <section className="tc-velocity" aria-label="Velocity activity" onKeyDown={e=>{
    if(e.key==='Escape'&&mode==='racing'){e.preventDefault();e.stopPropagation();pause();}
  }}>
    <canvas ref={canvas} aria-label="Three-dimensional race circuit" tabIndex={mode==='racing'?0:-1}
      onKeyDown={e=>{
        if(mode!=='racing'||e.ctrlKey||e.altKey||e.metaKey)return;
        const key=keyboard[e.key.toLowerCase()];if(key){e.preventDefault();keys.current.add(key);}
      }}
      onKeyUp={e=>{const key=keyboard[e.key.toLowerCase()];if(key)keys.current.delete(key);}}
      onBlur={()=>keys.current.clear()}
    />
    {mode==='racing'?<>
      <div className="tc-velocity-hud">
        <p>Position <strong>{player.rank}/{view.standings.length}</strong></p>
        <p>Lap <strong>{Math.min(view.targetLaps,player.laps+1)}/{view.targetLaps}</strong></p>
        <p className="tc-velocity-speed"><strong>{Math.round(player.speedMmPerSecond*.0036)}</strong> km/h</p>
        <p>Time <strong>{time(view.elapsedMs)}</strong></p>
        <button type="button" onClick={pause}>Pause</button>
      </div>
      <div className="tc-velocity-split">{player.offTrack?'Off track':view.track.gates[player.nextGate]?.name}</div>
      <div className="tc-velocity-touch" aria-label="Touch driving controls">
        <button type="button" aria-label="Steer left" {...hold('left')}>←</button>
        <button type="button" aria-label="Steer right" {...hold('right')}>→</button>
        <button type="button" {...hold('brake')}>Brake</button>
        <button type="button" {...hold('throttle')}>Throttle</button>
      </div>
    </>:<div className="tc-velocity-menu">
      <small>VELOCITY / {view.track.name.toUpperCase()}</small>
      <h2>{mode==='paused'?'Race paused':mode==='results'?(player.finishMs===null?'Did not finish':'Finish'): 'Velocity'}</h2>
      {mode==='menu'?<>
        <p>A closed circuit race. Opponents use the same driving rules and do not collide with your car in this mode.</p>
        <div className="tc-velocity-track-row">
          <CircuitPreview track={TRACKS[track]}/>
          <label>Circuit <select aria-label="Circuit" value={track} onChange={event=>{
            const id=event.currentTarget.value as TrackId;
            setTrack(id);model.current=createRace({car,laps,rivals,track:id});setView(projectRace(model.current));
          }}>
            {circuits.map(id=><option key={id} value={id}>{TRACKS[id].name}</option>)}
          </select></label>
        </div>
        <div className="tc-velocity-options">
          <label>Car <select aria-label="Car" value={car} onChange={event=>setCar(event.currentTarget.value as CarId)}>
            {(Object.keys(CARS) as CarId[]).map(id=><option key={id} value={id}>{CARS[id].name}</option>)}
          </select></label>
          <label>Laps <select aria-label="Laps" value={laps} onChange={event=>setLaps(Number(event.currentTarget.value))}>
            {Array.from({length:RACE_LIMITS.maxLaps},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
          </select></label>
          <label>AI rivals <select aria-label="AI rivals" value={rivals} onChange={event=>setRivals(Number(event.currentTarget.value))}>
            {Array.from({length:RACE_LIMITS.maxRivals+1},(_,i)=><option key={i} value={i}>{i}</option>)}
          </select></label>
        </div>
        <p>{car==='finch'?'Agile setup with the strongest braking.':car==='cinder'?'Fastest setup on the straights, less grip through turns.':'Balanced braking, grip and acceleration.'}</p>
        <details><summary>Controls</summary><p>WASD or arrows to drive. R recovers to the last checkpoint. Escape pauses. Touch controls appear on touchscreens.</p></details>
      </>:null}
      {mode==='results'?<>
        <p>{player.finishMs===null?'The race ended before you completed all laps.':`You finished ${player.finishRank} in ${time(player.finishMs)}.`} Recoveries: {player.recoveries}.</p>
        <ol>{view.standings.map(d=><li key={d.id}>{d.ai?CARS[d.car].name+' · AI':'You'} · {d.finishMs!==null?time(d.finishMs):d.laps+' laps'}</li>)}</ol>
      </>:null}
      <div className="tc-velocity-actions">
        {mode==='paused'?<button type="button" onClick={resume}>Resume race</button>:<button type="button" onClick={start}>{mode==='results'?'Race again':'Start race'}</button>}
        {mode!=='menu'?<button type="button" onClick={()=>setMode('menu')}>Main menu</button>:null}
        <ActivityNativeDisplayButton />
        <button type="button" onClick={onExit}>Return to Trycord</button>
      </div>
    </div>}
  </section>;
}
