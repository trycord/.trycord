import {openScraplineWorkshopScene} from '../../src/features/activities/scraplineWorkshopScene';
import {SCRAPLINE_CELL_METRES as CELL,type ScraplineBody} from '../../src/features/activities/scraplineSimulation';
import {createScraplineLocalMatch,stepScraplineLocalMatch,SCRAPLINE_MATCH_HALF_EXTENT,SCRAPLINE_TRAINING_BOT} from '../../src/features/activities/scraplineLocalMatch';
import type {AetherThreeProfile} from '../../src/features/activities/clientThreeProfiler';

const result=document.querySelector<HTMLPreElement>('#result')!;
const stage=document.querySelector<HTMLDivElement>('#stage')!;
const mode=new URLSearchParams(location.search).get('mode')==='hdr'?'hdr':'direct';
const pose=({x,y,z,yaw,pitch,roll}:ScraplineBody)=>({x:x/CELL,y:y/CELL,z:z/CELL,yaw,pitch,roll});
const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
async function run(){
  if(!import.meta.env.DEV)throw Error('The benchmark is only available to local development builds');
  const scene=await openScraplineWorkshopScene(stage,{
    skirmish:true,driveTerrain:'red-basin',driveArenaExtent:SCRAPLINE_MATCH_HALF_EXTENT/CELL,
    benchmark:{mode},
  });
  const errors:string[]=[];
  let last:AetherThreeProfile|null=null; const particleStates=new Set<string>();
  let removed=0;
  try{
    const match=createScraplineLocalMatch(SCRAPLINE_TRAINING_BOT);
    scene.setBlueprint(match.player.blueprint);
    scene.setOpponent(match.bot.blueprint,pose(match.bot.body));
    scene.setDrivePose(pose(match.player.body));
    let markupFrames=0;
    for(let i=0;i<180;i++){
      await frame();
      if(stage.dataset.pulseModel==='pip-2')break;
      if(i===179)throw Error('Authored turret did not load');
    }
    // Same deterministic match input and same browser viewport for the A/B.
    // The test drives fixed ticks, not an FPS-dependent player input sequence.
    let a=match.player.blueprint,b=match.bot.blueprint;
    for(let i=0;i<108;i++){
      stepScraplineLocalMatch(match,{throttle:i<25?1:0,steer:0,pulse:i>=26},2);
      if(a!==match.player.blueprint){a=match.player.blueprint;scene.setBlueprint(a);}
      if(b!==match.bot.blueprint){b=match.bot.blueprint;scene.setOpponent(b,pose(match.bot.body));}
      scene.setDrivePose(pose(match.player.body));
      scene.setOpponentPose(pose(match.bot.body));
      scene.setSkirmish(match,1/60);
      await frame();
      if(i>20){last=scene.benchmarkSnapshot();markupFrames++;}
      if(stage.dataset.pulseParticles)particleStates.add(stage.dataset.pulseParticles);
    }
    if(!last||last.renderCallWallTime.samples<55||last.backend!=='webgl2')throw Error('Missing enough valid Aether render samples');
    if(!particleStates.has('active'))throw Error('PIP-2 effect never became active during the benchmark');
    removed=match.playerScore;
    result.textContent='PASS '+JSON.stringify({mode,profile:last,bloom:scene.benchmarkBloomStatus(),shadows:scene.benchmarkShadowStatus(),
      particleStates:[...particleStates],workload:{inputSteps:108,profiledAfterWarmup:markupFrames,playerModulesBroken:removed},errors});
  }finally{scene.dispose();}
}
void run().catch(error=>{result.textContent='FAIL '+String(error?.stack??error);});
