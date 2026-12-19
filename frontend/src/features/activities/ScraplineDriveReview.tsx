import {useEffect,useRef,useState} from 'react';
import { AetherGameStage } from './AetherGameStage';
import {createAetherFixedClock} from './clientFixedClock';
import { ScraplineCombatHud } from './ScraplineCombatHud';
import { openScraplineWorkshopScene, type ScraplineWorkshopScene } from './scraplineWorkshopScene';
import {
  sampleScraplineProvingGround,SCRAPLINE_PROVING_GROUND_HALF_EXTENT_METRES,SCRAPLINE_PROVING_GROUND_SPAWN,
} from './scraplineProvingGround';
import type { ResearchAward } from './scraplineResearch';
import type { ScraplineBlueprint } from './scraplineAssembly';
import {createScraplineLocalMatch,stepScraplineLocalMatch,SCRAPLINE_PULSE_COOLDOWN_TICKS,SCRAPLINE_MATCH_HALF_EXTENT,scraplinePulsePart,type ScraplineLocalMatch} from './scraplineLocalMatch';
import {
  createScraplineSimulation,damageScraplinePart,repairScraplineSimulation,
  scraplineDriveStats,stepScraplineSimulation,SCRAPLINE_CELL_METRES,type ScraplineBody,
} from './scraplineSimulation';

const bindings=new Set(['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright',' ','q','e']);

const provingGroundExtent=SCRAPLINE_PROVING_GROUND_HALF_EXTENT_METRES;
function scenePose({x,y,z,yaw,pitch,roll}:ScraplineBody){
  return {x:x/SCRAPLINE_CELL_METRES,y:y/SCRAPLINE_CELL_METRES,z:z/SCRAPLINE_CELL_METRES,yaw,pitch,roll};
}
export default function ScraplineDriveReview({blueprint,onExit,combat=false,onResearchAward}:{
  blueprint:ScraplineBlueprint;onExit:()=>void;combat?:boolean;onResearchAward?:(event:ResearchAward)=>boolean;
}){
  const sceneNode=useRef<HTMLDivElement>(null),viewport=useRef<HTMLDivElement>(null);
  const scene=useRef<ScraplineWorkshopScene|undefined>(undefined),inputs=useRef(new Set<string>());
  const [match,resetMatch]=useState(()=>combat?createScraplineLocalMatch(blueprint):null);
  const [practice]=useState(()=>createScraplineSimulation(blueprint,{arenaHalfExtent:provingGroundExtent,groundHeight:sampleScraplineProvingGround,spawn:SCRAPLINE_PROVING_GROUND_SPAWN}));
  const sim=match?.player??practice;
  const [view,setView]=useState(()=>({x:sim.body.x,y:sim.body.y,z:sim.body.z,yaw:sim.body.yaw,speed:Math.abs(sim.body.speed),...scraplineDriveStats(sim)}));
  const [score,setScore]=useState({player:0,bot:0,time:45,outcome:null as string|null,signal:'No pulses yet',roundParts:sim.blueprint.length,botParts:0,ready:1,pulseOnline:!!scraplinePulsePart(sim.blueprint),rival:null as {x:number;z:number}|null});
  const flightRig=!combat&&practice.original.some(part=>part.kind==='wing'||part.kind==='thruster');
  const [notice,setNotice]=useState(combat?'WASD to drive · F to charge and fire':flightRig?'W throttle · A/D bank · Q/E pitch · Space brakes on the ground':'WASD or arrows to steer · Space brakes');
  const reportedMatch=useRef<ScraplineLocalMatch|null>(null);
  const certifications=useRef(new Set<ResearchAward>());
  const [renderer,setRenderer]=useState<'loading'|'ready'|'fallback'>('loading');
  useEffect(()=>{
    viewport.current?.focus();
    const host=sceneNode.current;if(!host)return;
    const controller=new AbortController();
    void openScraplineWorkshopScene(host,{
      skirmish:combat,driveTerrain:combat?'red-basin':'proving-ground',
      driveArenaExtent:(combat?SCRAPLINE_MATCH_HALF_EXTENT:provingGroundExtent)/SCRAPLINE_CELL_METRES,
      signal:controller.signal,onError:()=>{if(!controller.signal.aborted)setRenderer('fallback');},
    }).then(next=>{
      if(controller.signal.aborted){next.dispose();return;}
      scene.current=next;next.setBlueprint(sim.blueprint);
      if(match)next.setOpponent(match.bot.blueprint,scenePose(match.bot.body));
      setRenderer('ready');
    }).catch(()=>{if(!controller.signal.aborted)setRenderer('fallback');});
    return ()=>{controller.abort();scene.current?.dispose();scene.current=undefined;};
  },[sim,match,combat]);
  useEffect(()=>{
    let frame=0,reported=0,lastDraw:number|undefined,shown=sim.blueprint,opponent=match?.bot.blueprint;

    const clock=createAetherFixedClock();
    const clear=()=>{inputs.current.clear();clock.reset();lastDraw=undefined;};
    const draw=(at:number)=>{
      const visible=document.visibilityState!=='hidden';
      const dtSeconds=visible&&lastDraw!=null?Math.min(.075,Math.max(0,(at-lastDraw)/1000)):0;
      lastDraw=visible?at:undefined;
      const count=clock.advance(at,visible);
      if(count){
        const held=(a:string,b:string)=>inputs.current.has(a)||inputs.current.has(b);
        const input={
          throttle:Number(held('w','arrowup'))-Number(held('s','arrowdown')),
          steer:Number(held('d','arrowright'))-Number(held('a','arrowleft')),
          pitch:Number(inputs.current.has('q'))-Number(inputs.current.has('e')),
          brake:inputs.current.has(' '),pulse:inputs.current.has('f'),
        };
        if(match){
          stepScraplineLocalMatch(match,input,count);
          if(match.outcome&&reportedMatch.current!==match){
            reportedMatch.current=match;
            onResearchAward?.(match.outcome==='player'?'victory':'round');
          }
        }else{
          stepScraplineSimulation(sim,input,count);
          if(onResearchAward&&input.throttle>0){
            const award=(id:ResearchAward,message:string)=>{
              if(certifications.current.has(id))return;
              certifications.current.add(id);
              if(onResearchAward(id))setNotice(message);
            };
            const stats=scraplineDriveStats(sim);
            if(stats.altitude>=1&&stats.wings>0)award('flight-test','Flight certification earned · +2 RP');
            if(!stats.airborne&&!stats.wings&&!stats.thrusters&&Math.abs(sim.body.speed)>=15/3.6)award('road-test','Road certification earned · +2 RP');
          }
        }
      }
      if(shown!==sim.blueprint){shown=sim.blueprint;scene.current?.setBlueprint(shown);}
      const {x,y,z,yaw,speed}=sim.body;
      scene.current?.setDrivePose(scenePose(sim.body));
      if(match){
        if(opponent!==match.bot.blueprint){opponent=match.bot.blueprint;scene.current?.setOpponent(opponent,scenePose(match.bot.body));}
        scene.current?.setOpponentPose(opponent?.length?scenePose(match.bot.body):null);
        scene.current?.setSkirmish(match,dtSeconds);
      }
      if(at-reported>115){
        reported=at;setView({x,y,z,yaw,speed:Math.abs(speed),...scraplineDriveStats(sim)});
        if(match){
          const signal=match.lastPulse;
          setScore({player:match.playerScore,bot:match.botScore,time:Math.ceil(match.remainingTicks/60),outcome:match.outcome,
            signal:signal?(signal.source==='player'?'You: ':'Bot: ')+signal.kind+(signal.target?' · '+signal.target:''):'No pulses yet',
            roundParts:sim.blueprint.length,botParts:match.bot.blueprint.length,
            pulseOnline:!!scraplinePulsePart(sim.blueprint),
            ready:1-Math.max(0,match.playerReadyTick-match.tick)/SCRAPLINE_PULSE_COOLDOWN_TICKS,
            rival:match.bot.coreDestroyed?null:{x:match.bot.body.x,z:match.bot.body.z}});
        }
      }
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    window.addEventListener('blur',clear);document.addEventListener('visibilitychange',clear);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('blur',clear);document.removeEventListener('visibilitychange',clear);clear();};
  },[sim,match,onResearchAward]);
  function simulateFault(){
    const part=sim.blueprint.find(p=>p.kind==='wing')??sim.blueprint.find(p=>p.kind==='thruster')??sim.blueprint.find(p=>p.kind==='wheel'||p.kind==='hover'||p.kind==='track');
    if(!part){setNotice('No powered movement module remains.');return;}
    const hit=damageScraplinePart(sim,part,1000);
    setNotice(hit?'Removed '+part.kind+' · '+hit.islands.flat().length+' detached module(s). The saved blueprint is untouched.':'No module damage applied.');
    viewport.current?.focus();
  }
  return <AetherGameStage title={combat?"Scrapline skirmish":"Scrapline proving ground"} className="sc-drive" onEscape={onExit}
    scene={<div ref={viewport} tabIndex={0} aria-label="Drive field" className="sc-drive-field" onBlur={()=>inputs.current.clear()}
      onKeyDown={event=>{const key=event.key.toLowerCase();if(bindings.has(key)||(combat&&key==='f')){event.preventDefault();inputs.current.add(key);}}}
      onKeyUp={event=>inputs.current.delete(event.key.toLowerCase())}>
      <div ref={sceneNode} className="sc-drive-render" data-renderer={renderer==='ready'?'webgl2':renderer}/>
      {renderer==='fallback'?<div className="sc-drive-fallback" role="status">WebGL2 is unavailable. Keyboard driving and diagnostics still work.</div>:null}
    </div>}
    hud={<ScraplineCombatHud view={view} score={score} rival={score.rival}
      extent={combat?SCRAPLINE_MATCH_HALF_EXTENT:provingGroundExtent} combat={combat} flightRig={flightRig} notice={notice}
      onExit={onExit} onFault={simulateFault}
      onRestart={()=>{inputs.current.clear();resetMatch(createScraplineLocalMatch(blueprint));viewport.current?.focus();}}
      onRepair={()=>{repairScraplineSimulation(sim);setNotice('Original build repaired.');viewport.current?.focus();}}/>}/>;
}
