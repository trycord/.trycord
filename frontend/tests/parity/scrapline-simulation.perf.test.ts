import {expect,it} from 'vitest';
import type {ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import {createScraplineSimulation,damageScraplinePart,scraplineDriveStats,stepScraplineSimulation} from '../../src/features/activities/scraplineSimulation';

const part=(kind:ScraplinePart['kind'],x:number,y:number,z:number):ScraplinePart=>({kind,x,y,z,rotation:0,paint:0});
const small=[part('core',0,0,0),part('wheel',-1,0,0),part('wheel',1,0,0),part('hover',0,0,-1),part('battery',0,1,0)];
const dense=[part('core',0,0,0)];
for(let x=-6;x<=6;x++)for(let z=-6;z<=6;z++){
  if(x||z)dense.push(part((x+z)%2===0?'hover':'beam',x,0,z));
  if((x-z)%2===0)dense.push(part('battery',x,1,z));
}
const groundHeight=(x:number,z:number)=>Math.sin(x*.15+z*.2)*.12;
// From frontend: SCRAPLINE_SIM_BENCH=1 npm run test:parity -- tests/parity/scrapline-simulation.perf.test.ts
// Timing is a sample from the current host, never an assertion or renderer benchmark.
it.runIf(process.env.SCRAPLINE_SIM_BENCH==='1')('samples fixed-tick throughput on two synthetic builds',()=>{
  const results=[];
  for(const [name,parts] of [['compact',small],['dense',dense]] as const){
    const sim=createScraplineSimulation(parts,{groundHeight,arenaHalfExtent:120});
    const body={...sim.body},charge=sim.energy,samples:number[]=[];
    for(let i=0;i<64;i++){
      Object.assign(sim.body,body);sim.tick=0;sim.energy=charge;
      const start=performance.now();
      stepScraplineSimulation(sim,{throttle:.75,steer:.25},600);
      const elapsed=performance.now()-start;
      if(i>=16)samples.push(elapsed);
    }
    const sorted=samples.sort((a,b)=>a-b);
    results.push({name,parts:parts.length,ticks:600,samples:sorted.length,
      medianMs:Number(sorted[Math.floor(sorted.length*.5)]!.toFixed(3)),
      p95Ms:Number(sorted[Math.floor(sorted.length*.95)]!.toFixed(3))});
    expect(sim.tick).toBe(600);
  }
  console.info('SCRAPLINE CPU-ONLY measured fixed-step cost:',JSON.stringify(results));
});

it.runIf(process.env.SCRAPLINE_SIM_BENCH==='1')('reports measured loss of handling in flat arena fixtures',()=>{
  for(const kind of ['wheel','hover'] as const){
    const weak=part(kind,-1,0,0);
    const build=[part('core',0,0,0),weak,part(kind,1,0,0),part('battery',0,1,0)];
    const intact=createScraplineSimulation(build),damaged=createScraplineSimulation(build);
    damageScraplinePart(damaged,weak,100);
    for(const sim of [intact,damaged])stepScraplineSimulation(sim,{throttle:1,steer:0},120);
    const measured=(sim:typeof intact)=>({speed:Number(sim.body.speed.toFixed(2)),
      travelled:Number(sim.body.z.toFixed(2)),height:Number(sim.body.y.toFixed(2)),thrust:scraplineDriveStats(sim).thrust});
    console.info('SCRAPLINE 2s full-throttle flat fixture:',JSON.stringify({kind,intact:measured(intact),damaged:measured(damaged)}));
    expect(damaged.body.speed).toBeGreaterThan(0);
    expect(damaged.body.speed).toBeLessThan(intact.body.speed);
  }
});
