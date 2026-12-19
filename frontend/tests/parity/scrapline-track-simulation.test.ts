import {expect,it} from 'vitest';
import type {ScraplineBlueprint,ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import {createScraplineLocalMatch,stepScraplineLocalMatch} from '../../src/features/activities/scraplineLocalMatch';
import {
  createScraplineSimulation,damageScraplinePart,repairScraplineSimulation,scraplineDriveStats,stepScraplineSimulation,
} from '../../src/features/activities/scraplineSimulation';

const part=(kind:ScraplinePart['kind'],x=0,y=0,z=0,rotation=0):ScraplinePart=>({x,y,z,kind,rotation,paint:0});
const trackPair=[part('core'),part('track',-1),part('track',1),part('battery',0,1)] as const;
const coast={throttle:0,steer:0};

it('opposed upright tracks pivot from rest in both directions without translating',()=>{
  const left=createScraplineSimulation(trackPair),right=createScraplineSimulation(trackPair);
  expect(scraplineDriveStats(left)).toMatchObject({tracks:2,driveTracks:2,trackPairs:1,canPivot:true,wheels:0,hover:0});
  stepScraplineSimulation(left,{throttle:0,steer:-1},36);
  stepScraplineSimulation(right,{throttle:0,steer:1},36);
  expect(right.body.yaw).toBeGreaterThan(.50);
  expect(left.body.yaw).toBeCloseTo(-right.body.yaw,9);
  expect(right.body.speed).toBe(0);
  expect(right.body.x).toBe(0);
  expect(right.body.z).toBe(0);
});

it('a track can be hit and detached; damage removes pivot, changes thrust, and induces mirror yaw drift',()=>{
  const both=createScraplineSimulation(trackPair),oneLeft=createScraplineSimulation(trackPair),oneRight=createScraplineSimulation(trackPair);
  const before=scraplineDriveStats(both);
  const hit=damageScraplinePart(oneLeft,{x:1,y:0,z:0},76);
  expect(hit?.broken.map(value=>value.kind)).toEqual(['track']);
  damageScraplinePart(oneRight,{x:-1,y:0,z:0},76);
  expect(oneLeft.original).toHaveLength(4);
  expect(scraplineDriveStats(oneLeft)).toMatchObject({tracks:1,driveTracks:1,trackPairs:0,canPivot:false});
  expect(scraplineDriveStats(oneLeft).thrust).toBeLessThan(before.thrust);
  stepScraplineSimulation(oneLeft,{throttle:0,steer:1},36);
  expect(oneLeft.body.yaw).toBe(0);
  stepScraplineSimulation(oneLeft,{throttle:1,steer:0},80);
  stepScraplineSimulation(oneRight,{throttle:1,steer:0},80);
  stepScraplineSimulation(both,{throttle:1,steer:0},80);
  expect(both.body.yaw).toBeCloseTo(0,8);
  expect(oneLeft.body.yaw).toBeGreaterThan(.20);
  expect(oneRight.body.yaw).toBeCloseTo(-oneLeft.body.yaw,8);
  expect(oneLeft.body.speed).toBeLessThan(both.body.speed);
  repairScraplineSimulation(oneLeft);
  expect(scraplineDriveStats(oneLeft)).toEqual(before);
  expect(oneLeft.tick).toBe(0);
});

it('does not count misaligned, same-side, or buried tracks as an opposing driven pair',()=>{
  const builds:ScraplineBlueprint[]=[
    [part('core'),part('track',-1,0,0,1),part('track',1),part('battery',0,1)],
    [part('core'),part('track',-1),part('track',-2),part('battery',0,1)],
    [part('core'),part('track',-1),part('track',1),part('armor',-1,-1),part('battery',0,1)],
    [part('core'),part('track',-1,0,0,8),part('track',1),part('battery',0,1)],
  ];
  for(const build of builds){
    const sim=createScraplineSimulation(build);
    expect(scraplineDriveStats(sim).canPivot).toBe(false);
    stepScraplineSimulation(sim,{throttle:0,steer:1},60);
    expect(sim.body.yaw).toBeCloseTo(0,8);
  }
  expect(scraplineDriveStats(createScraplineSimulation(builds[1]!)).driveTracks).toBe(2);
});

it('batteries and remaining charge affect track thrust/pivot and input scheduling is deterministic',()=>{
  const full=createScraplineSimulation(trackPair),limited=createScraplineSimulation(trackPair.slice(0,3));
  expect(scraplineDriveStats(full).capacity).toBeGreaterThan(scraplineDriveStats(limited).capacity);
  expect(scraplineDriveStats(full).thrust).toBeGreaterThan(scraplineDriveStats(limited).thrust);
  limited.energy=0;
  expect(scraplineDriveStats(limited).canPivot).toBe(false);
  stepScraplineSimulation(limited,{throttle:0,steer:1},1);
  expect(limited.body.omega).toBe(0);
  stepScraplineSimulation(limited,coast,60);
  expect(limited.energy).toBeGreaterThan(0);
  const many=createScraplineSimulation(trackPair),stepwise=createScraplineSimulation(trackPair);
  const motion={throttle:.67,steer:.42};
  stepScraplineSimulation(many,motion,160);
  for(let i=0;i<160;i++)stepScraplineSimulation(stepwise,motion);
  expect(many.body).toEqual(stepwise.body);
  expect(many.energy).toBe(stepwise.energy);
});

it('uses the same tracked blueprint and tick behavior through the local skirmish entry',()=>{
  const match=createScraplineLocalMatch(trackPair);
  const position=[match.player.body.x,match.player.body.z];
  stepScraplineLocalMatch(match,{throttle:0,steer:1},36);
  expect(match.player.body.yaw).toBeGreaterThan(.50);
  expect([match.player.body.x,match.player.body.z]).toEqual(position);
  expect(match.player.blueprint.filter(piece=>piece.kind==='track')).toHaveLength(2);
  expect(match.player.tick).toBe(36);
  expect(match.outcome).toBeNull();
});
