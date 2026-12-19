import {useEffect,useRef,useState} from 'react';
import { AetherGameStage } from './AetherGameStage';
import VelocityBuilderGarage from './VelocityBuilderGarage';
import type { openVelocityArenaScene3D } from './velocityArenaScene3D';
import {arenaHandling,arenaModuleSize,newArena,stepArena,type ArenaState} from './velocityArena';
import {editBuild,inspectBuild,LAB_GRID,labBounds,labMarkers,labObstacles,modules,moveBuildCursor,newLab,stepLab,type Build,type ModuleKind} from './velocityModular';
import { readWorkshopBlueprint, saveWorkshopBlueprint } from './velocityWorkshopStorage';
import './velocity-builder.css';
const palette=['frame','wheel','hover','cell'] as const;
type Tool=Exclude<ModuleKind,'core'>|'remove';
const quickTools:Tool[]=[...palette,'remove'];
type Session='build'|'arena'|'drill';
const controls=['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','f',' '];

export default function VelocityBuilder({onExit,blueprintKey}:{onExit:()=>void;blueprintKey?:string}){
  const [grid,setGrid]=useState(()=>readWorkshopBlueprint(blueprintKey)),[tool,setTool]=useState<Tool>('wheel'),[note,setNote]=useState('');
  const [saved,setSaved]=useState(false);
  useEffect(()=>{setSaved(saveWorkshopBlueprint(blueprintKey,grid));},[blueprintKey,grid]);
  const [mirror,setMirror]=useState(false),[cursor,setCursor]=useState(23),[history,setHistory]=useState<Build[]>([]);
  const cells=useRef<Array<HTMLButtonElement|null>>([]);
  const [session,setSession]=useState<Session>('build'),[view,setView]=useState(newLab);
  const [combat,setCombat]=useState<ArenaState|null>(null);
  const canvas=useRef<HTMLCanvasElement>(null),keys=useRef(new Set<string>());
  const arenaView=useRef<HTMLDivElement>(null);
  const info=inspectBuild(grid),running=session!=='build';
  const returnToBuild=()=>{keys.current.clear();setSession('build');setCombat(null);};
  function place(index:number){
    const next=editBuild(grid,index,tool==='remove'?null:tool,mirror);
    if(!next){setNote('Keep every module connected to the core.');return;}
    if(next.every((kind,i)=>kind===grid[i]))return;
    setHistory(items=>[...items.slice(-31),grid]);setGrid(next);setNote('');
  }
  function undo(){
    const previous=history.at(-1);
    if(!previous)return;
    setGrid(previous);setHistory(history.slice(0,-1));setNote('Last edit undone.');
  }
  function begin(next:'arena'|'drill'){
    if(!info.ready)return;
    keys.current.clear();setView(newLab());setCombat(next==='arena'?newArena(grid):null);setSession(next);
  }
  useEffect(()=>{
    if(session==='build')return;
    const field=canvas.current,ctx=field?.getContext('2d');
    if(!field||!ctx)return;
    field.focus();
    let model=newLab(),arena=newArena(grid),frame=0,last=0;
    const build=inspectBuild(grid),arenaRoot=arenaView.current,controller=new AbortController();
    let scene3d:Awaited<ReturnType<typeof openVelocityArenaScene3D>>|null=null;
    const fallback=()=>{
      if(controller.signal.aborted||!arenaRoot)return;
      scene3d?.dispose();scene3d=null;
      arenaRoot.dataset.renderer='canvas2d';
    };
    if(session==='arena'&&arenaRoot){
      arenaRoot.dataset.renderer='canvas2d';
      void import('./velocityArenaScene3D').then(async({openVelocityArenaScene3D})=>{
        if(controller.signal.aborted)return;
        const made=await openVelocityArenaScene3D(arenaRoot,controller.signal,fallback);
        if(controller.signal.aborted){made.dispose();return;}
        scene3d=made;arenaRoot.dataset.renderer='webgl2';made.paint(arena);
      }).catch(fallback);
    }
    const clear=()=>keys.current.clear();
    const craft=(parts:Build,x:number,y:number,angle:number,team:'player'|'bot')=>{
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      const size=session==='arena'?arenaModuleSize:4.7;
      parts.forEach((kind,index)=>{if(!kind)return;
        const x=(index%LAB_GRID-3)*size-size*.43,y=(Math.floor(index/LAB_GRID)-3)*size-size*.43;
        ctx.fillStyle=kind==='core'?(team==='bot'?'#ff737b':'#ffd1a2'):modules[kind].color;
        ctx.fillRect(x,y,size*.86,size*.86);
        ctx.strokeStyle=team==='bot'?'#f77c8f':'#8cf2ea';ctx.lineWidth=.85;ctx.strokeRect(x,y,size*.86,size*.86);
      });
      ctx.strokeStyle=team==='bot'?'#ffa1aa':'#b9fff0';
      ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(size*.5,-size*.28);ctx.lineTo(size*.91,0);ctx.lineTo(size*.5,size*.28);ctx.stroke();ctx.restore();
    };
    const draw=(now:number)=>{
      const held=keys.current,val=(key:string,arrow:string)=>held.has(key)||held.has(arrow);
      const input={throttle:Number(val('w','arrowup'))-Number(val('s','arrowdown')),
        turn:Number(val('d','arrowright'))-Number(val('a','arrowleft')),pulse:held.has('f')||held.has(' ')};
      const dt=last?(now-last)/1000:0;last=now;
      if(session==='arena')arena=stepArena(arena,input,dt);else model=stepLab(model,build,input,dt);
      if(scene3d&&session==='arena'){
        scene3d.paint(arena);
        setCombat(arena);
        if(arena.phase==='active')frame=requestAnimationFrame(draw);
        return;
      }
      ctx.fillStyle='#122031';ctx.fillRect(0,0,labBounds.w,labBounds.h);
      ctx.strokeStyle='#27394b';ctx.lineWidth=1;
      for(let x=0;x<labBounds.w;x+=24){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,labBounds.h);ctx.stroke();}
      for(let y=0;y<labBounds.h;y+=24){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(labBounds.w,y);ctx.stroke();}
      for(const o of labObstacles){ctx.fillStyle='#40566d';ctx.fillRect(o.x,o.y,o.w,o.h);ctx.strokeStyle='#9daec0';ctx.strokeRect(o.x,o.y,o.w,o.h);}
      if(session==='arena'){
        for(const pulse of arena.pulses){
          const color=pulse.team==='player'?'#8cf2ea':'#ff8295';
          ctx.strokeStyle=color;ctx.lineWidth=pulse.hit?2:1;
          ctx.beginPath();ctx.moveTo(pulse.from.x,pulse.from.y);ctx.lineTo(pulse.to.x,pulse.to.y);ctx.stroke();
          if(pulse.hit){ctx.beginPath();ctx.arc(pulse.to.x,pulse.to.y,5,0,Math.PI*2);ctx.stroke();}
        }
        for(const [team,actor] of [['player',arena.player],['bot',arena.bot]] as const){
          craft(actor.grid,actor.body.x,actor.body.y,actor.body.angle,team);
          ctx.fillStyle=team==='player'?'#b9fff0':'#ffadb5';ctx.textAlign='center';
          ctx.fillText(team==='player'?'YOU':'TRAINING BOT',actor.body.x,actor.body.y-19);
        }
        setCombat(arena);
        if(arena.phase==='active')frame=requestAnimationFrame(draw);
      }else{
        labMarkers.forEach((g,i)=>{ctx.beginPath();ctx.arc(g.x,g.y,20,0,Math.PI*2);ctx.strokeStyle=i===model.next?'#ffae79':i<model.next?'#80cfac':'#587386';ctx.lineWidth=i===model.next?3:1;ctx.stroke();
          ctx.fillStyle=ctx.strokeStyle;ctx.textAlign='center';ctx.fillText(String(i+1),g.x,g.y+4);});
        craft(grid,model.x,model.y,model.angle,'player');setView(model);
        if(model.seconds>0&&model.next<labMarkers.length)frame=requestAnimationFrame(draw);
      }
    };
    field.addEventListener('blur',clear);window.addEventListener('blur',clear);
    frame=requestAnimationFrame(draw);
    return ()=>{controller.abort();scene3d?.dispose();cancelAnimationFrame(frame);field.removeEventListener('blur',clear);window.removeEventListener('blur',clear);clear();};
  },[session,grid]);
  const handling=combat&&arenaHandling(combat.player.grid);
  const arenaHud=combat&&handling&&<div className="tc-velocity-lab-hud">
    <strong>{combat.phase==='won'?'Bot disabled':combat.phase==='lost'?'Core disabled':combat.phase==='time'?'Time up':'Bot arena'}</strong>
    <span>{Math.ceil(combat.seconds)} s</span><span>{combat.player.core}/2 core · {combat.bot.core}/2 bot core · {combat.bot.grid.filter(Boolean).length-1} bot modules</span>
    <span>{handling.condition} · {handling.wheels} wheels · {handling.hover} hover · speed cap {Math.round(handling.maxSpeed)}</span>
    <span aria-label="Current craft speed">Speed {Math.round(Math.hypot(combat.player.body.vx,combat.player.body.vy))}</span>
    <span>{combat.lastLost?'Lost module: '+modules[combat.lastLost].label:combat.impact??'WASD / arrows · F or Space to pulse'}</span>
    <button onClick={returnToBuild}>Return to build</button>
  </div>;
  return <AetherGameStage title="Velocity Modular Lab" className="tc-velocity-lab" onEscape={running?returnToBuild:undefined}
    scene={running?<div className="tc-velocity-lab-field">
      {session==='arena'?<div ref={arenaView} className="tc-velocity-lab-arena-3d" aria-hidden="true"/>:null}
      <canvas ref={canvas} aria-label="Modular craft test arena" tabIndex={0} width={labBounds.w} height={labBounds.h}
      onKeyDown={event=>{const key=event.key.toLowerCase();if(controls.includes(key)){event.preventDefault();keys.current.add(key);}}}
      onKeyUp={event=>keys.current.delete(event.key.toLowerCase())}/></div>:undefined}
    hud={session==='arena'?arenaHud:session==='drill'?<div className="tc-velocity-lab-hud"><strong>{view.next}/{labMarkers.length} markers</strong><span>{Math.ceil(view.seconds)} s</span>
      <span>{view.next===labMarkers.length?'Course complete':view.seconds<=0?'Time up':view.bumped?'Barrier contact':'WASD or arrows'}</span><button onClick={returnToBuild}>Return to build</button></div>:undefined}
    screen={!running?<main className="tc-velocity-lab-build" onKeyDown={event=>{
      const key=event.key.toLowerCase();
      if((event.ctrlKey||event.metaKey)&&key==='z'&&!event.shiftKey){event.preventDefault();if(!event.repeat)undo();return;}
      if(event.ctrlKey||event.metaKey||event.altKey||event.repeat)return;
      if(key==='m'){event.preventDefault();setMirror(value=>!value);return;}
      if(/^[1-5]$/.test(key)){event.preventDefault();setTool(quickTools[Number(key)-1]!);}
    }}>
      <header><p>EXPERIMENTAL · LOCAL ONLY · KEYBOARD REQUIRED</p><h1>Velocity Modular Lab</h1><p>Connect modules to the core. Wheels grip. Hover pods carry more drift and need more power.</p></header>
      <div className="tc-velocity-lab-workshop"><div className="tc-velocity-lab-instruments">
      <div role="group" aria-label="Module palette">{palette.map(kind=><button key={kind} aria-pressed={tool===kind} onClick={()=>setTool(kind)}>{modules[kind].label}</button>)}
        <button aria-pressed={tool==='remove'} onClick={()=>setTool('remove')}>Remove</button></div>
      <div><button aria-pressed={mirror} onClick={()=>setMirror(value=>!value)}>Mirror placement</button>
        <button disabled={!history.length} onClick={undo}>Undo</button></div>
      <p className="tc-velocity-lab-shortcuts">Arrows: focus grid · Enter: place · 1–5: choose module · M: mirror · Ctrl/⌘ Z: undo</p>
      <div role="group" aria-label="Assembly grid" className="tc-velocity-lab-grid">{grid.map((kind,index)=><button type="button" key={index}
        ref={element=>{cells.current[index]=element;}} tabIndex={index===cursor&&kind!=='core'?0:-1}
        disabled={kind==='core'} aria-label={'Cell '+(index+1)+': '+(kind?modules[kind].label:'empty')} style={{background:kind?modules[kind].color:undefined}}
        onFocus={()=>setCursor(index)}
        onKeyDown={event=>{
          const key=event.key.toLowerCase();
          if(key!=='arrowup'&&key!=='arrowdown'&&key!=='arrowleft'&&key!=='arrowright')return;
          event.preventDefault();cells.current[moveBuildCursor(index,key)]?.focus();
        }}
        onClick={()=>place(index)}>
        {kind?modules[kind].label[0]:''}</button>)}</div>
      <p>{saved?'Blueprint saved on this browser.':'Blueprint is not saved across reloads.'}</p>
      <p>Mass {info.mass} · power {info.draw}/{info.power} · {info.wheels} wheels · {info.hover} hover pods</p>
      <p role="status">{note||(!info.ready?'Fit at least two motion modules and enough energy cells.':'Craft ready for testing.')}</p>
      <div><button disabled={!info.ready} onClick={()=>begin('arena')}>Enter bot arena</button><button disabled={!info.ready} onClick={()=>begin('drill')}>Handling drill</button><button onClick={onExit}>Exit lab</button></div>
      </div><VelocityBuilderGarage build={grid}/></div>
    </main>:undefined}/>
}
