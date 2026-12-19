import {expect,it} from 'vitest';
import type {ScraplineBlueprint,ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import {
  createScraplineSimulation, damageScraplinePart, repairScraplineSimulation, scraplineDriveStats,
  stepScraplineSimulation, SCRAPLINE_TICKS_PER_SECOND,
} from '../../src/features/activities/scraplineSimulation';

const part=(kind:ScraplinePart['kind'],x=0,y=0,z=0,rotation=0):ScraplinePart=>({kind,x,y,z,rotation,paint:0});
const core=part('core'),battery=part('battery',0,1);
const wheelBuild:ScraplineBlueprint=[core,part('wheel',-1),part('wheel',1)];
const hoverBuild:ScraplineBlueprint=[core,part('hover',-1),part('hover',1),battery];
const drive={throttle:1,steer:0};
const idle={throttle:0,steer:0};

it('ticks deterministically across frame grouping and canonicalizes incoming blueprint order',()=>{
  const groundHeight=(x:number,z:number)=>Math.sin(x*.15+z*.2)*.12;
  const a=createScraplineSimulation(hoverBuild,{groundHeight});
  const b=createScraplineSimulation([...hoverBuild].reverse(),{groundHeight});
  stepScraplineSimulation(a,{throttle:.75,steer:.25},240);
  for(let i=0;i<24;i++)stepScraplineSimulation(b,{throttle:.75,steer:.25},10);
  expect(a.tick).toBe(4*SCRAPLINE_TICKS_PER_SECOND);
  expect(a.body).toEqual(b.body);
  expect(a.energy).toBe(b.energy);
  expect(a.blueprint).toEqual(b.blueprint);
});

it('derives mass and inertia from the complete build and wheel traction from axle rotation/contact',()=>{
  const lightweight=createScraplineSimulation(wheelBuild);
  const loaded=createScraplineSimulation([...wheelBuild,part('armor',0,1),part('armor',0,2)]);
  const crossed=createScraplineSimulation([core,part('wheel',-1,0,0,1),part('wheel',1,0,0,1)]);
  const buried=createScraplineSimulation([core,part('wheel',-1),part('wheel',1),part('cube',-1,-1),part('cube',1,-1)]);
  expect(scraplineDriveStats(loaded).mass).toBeGreaterThan(scraplineDriveStats(lightweight).mass);
  expect(scraplineDriveStats(loaded).inertia).toBeGreaterThan(scraplineDriveStats(lightweight).inertia);
  expect(scraplineDriveStats(crossed).wheels).toBe(2);
  expect(scraplineDriveStats(crossed).driveWheels).toBe(0);
  expect(scraplineDriveStats(buried).wheels).toBe(0);
  for(const rig of [lightweight,loaded,crossed,buried])stepScraplineSimulation(rig,drive,90);
  expect(lightweight.body.z).toBeGreaterThan(loaded.body.z);
  expect(loaded.body.z).toBeGreaterThan(1);
  expect(crossed.body.speed).toBe(0);
  expect(buried.body.speed).toBe(0);
});

it('hovers higher and turns from rest while a wheeled chassis needs forward travel',()=>{
  const wheeled=createScraplineSimulation(wheelBuild),hover=createScraplineSimulation(hoverBuild);
  for(const rig of [wheeled,hover])stepScraplineSimulation(rig,{throttle:0,steer:1},60);
  expect(wheeled.body.yaw).toBeCloseTo(0);
  expect(hover.body.yaw).toBeGreaterThan(.25);
  expect(hover.body.y).toBeGreaterThan(wheeled.body.y+.1);
  expect(hover.body.speed).toBe(0); // No flying or thrust without throttle.
});

it('tracks battery removal and spends/replenishes charge within bounds',()=>{
  const build=[...hoverBuild,part('hover',0,0,1),part('hover',0,0,-1)];
  const sim=createScraplineSimulation(build,{arenaHalfExtent:120});
  const ready=scraplineDriveStats(sim);
  stepScraplineSimulation(sim,drive,360);
  expect(sim.energy).toBeLessThan(ready.charge);
  expect(sim.energy).toBeGreaterThanOrEqual(0);
  const result=damageScraplinePart(sim,battery,500);
  expect(result?.broken.map(p=>p.kind)).toEqual(['battery']);
  const reduced=scraplineDriveStats(sim);
  expect(reduced.capacity).toBeLessThan(ready.capacity);
  expect(reduced.thrust).toBeLessThan(ready.thrust);
  stepScraplineSimulation(sim,idle,360);
  expect(sim.energy).toBeLessThanOrEqual(reduced.capacity);
});

it('detaches an isolated group, reduces mobility, and repairs without mutating draft',()=>{
  const leftBeam=part('beam',-1),left=part('wheel',-2),right=part('wheel',1);
  const sim=createScraplineSimulation([core,leftBeam,left,right]);
  const comparable=createScraplineSimulation([core,leftBeam,left,right]);
  const capped=scraplineDriveStats(sim).topSpeed;
  const result=damageScraplinePart(sim,leftBeam,100);
  expect(result?.broken).toEqual([leftBeam]);
  expect(result?.islands).toEqual([[left]]);
  expect(scraplineDriveStats(sim).driveWheels).toBe(1);
  expect(scraplineDriveStats(sim).topSpeed).toBeLessThan(capped);
  stepScraplineSimulation(sim,drive,120);stepScraplineSimulation(comparable,drive,120);
  expect(sim.body.speed).toBeGreaterThan(0);
  expect(sim.body.speed).toBeLessThan(comparable.body.speed);
  expect(sim.original).toHaveLength(4);
  expect(damageScraplinePart(sim,core,1000)?.coreDestroyed).toBe(true);
  expect(scraplineDriveStats(sim).thrust).toBe(0);
  stepScraplineSimulation(sim,drive,180);
  expect(sim.body.speed).toBeLessThan(.001);
  repairScraplineSimulation(sim);
  expect(sim.body).toEqual(createScraplineSimulation(sim.original).body);
  expect(sim.blueprint).toEqual(sim.original);
  expect(sim.tick).toBe(0);
  expect(scraplineDriveStats(sim).driveWheels).toBe(2);
});

it('rejects disconnected drafts and keeps resulting state finite with invalid input',()=>{
  expect(()=>createScraplineSimulation([core,part('wheel',10)])).toThrow(/connected/);
  const sim=createScraplineSimulation(wheelBuild,{arenaHalfExtent:4});
  stepScraplineSimulation(sim,{throttle:Infinity,steer:NaN},NaN);
  expect(sim.tick).toBe(0);
  stepScraplineSimulation(sim,drive,100000);
  expect(sim.tick).toBe(600);
  expect(Math.abs(sim.body.z)).toBeLessThanOrEqual(4);
  expect(Object.values(sim.body).every(Number.isFinite)).toBe(true);
});
