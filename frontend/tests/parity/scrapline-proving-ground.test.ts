import { expect,it } from 'vitest';
import {
  buildScraplineProvingGroundMesh,sampleScraplineProvingGround as ground,
  SCRAPLINE_PROVING_GROUND_HALF_EXTENT_METRES as extent,
} from '../../src/features/activities/scraplineProvingGround';
import type {ScraplineBlueprint,ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import { createScraplineSimulation,stepScraplineSimulation } from '../../src/features/activities/scraplineSimulation';

it('keeps spawn, acceleration lane and apron flat, with deterministic separate raised surfaces',()=>{
  for(let z=-26;z<26;z+=.17)for(const x of [-3.5,0,3.5])expect(ground(x,z)).toBe(0);
  expect(ground(-12,6.5)).toBeCloseTo(1.72,6);
  expect(ground(-12,-16)).toBe(0);
  expect(ground(12,-5)).toBeGreaterThan(.03);
  expect(ground(12,-5)).not.toBe(ground(12,-4));
  for (const [x,z] of [[Infinity,0],[0,NaN],[24,4],[-12,-24],[-60,0]] as const)expect(ground(x,z)).toBe(0);
});

it('matches centroids of rendered triangles, not a separately interpolated terrain',()=>{
  const {positions:p,indices:i}=buildScraplineProvingGroundMesh();
  expect(p.length/3).toBe(9409);
  expect(i.length/3).toBe(18432);
  for(let index=0;index<i.length;index+=39){
    const triangle=[i[index]!,i[index+1]!,i[index+2]!];
    const axis=(channel:number)=>triangle.reduce((sum,n)=>sum+p[n*3+channel]!,0)/3;
    expect(ground(axis(0),axis(2))).toBeCloseTo(axis(1),5);
    const [a,b,c]=triangle;
    expect((p[b!*3+2]!-p[a!*3+2]!)*(p[c!*3]!-p[a!*3]!) -
      (p[b!*3]!-p[a!*3]!)*(p[c!*3+2]!-p[a!*3+2]!)).toBeGreaterThan(0);
  }
});

it('drives the existing simulation up and down the same grade while the flat lane never rises',()=>{
  const part=(kind:ScraplinePart['kind'],x=0,y=0,z=0):ScraplinePart=>({kind,x,y,z,rotation:0,paint:0});
  const build:ScraplineBlueprint=[part('core'),part('battery',0,1),part('wheel',-1),part('wheel',1)];
  const set=(x:number)=>createScraplineSimulation(build,{
    arenaHalfExtent:extent,spawn:{x,z:-11},groundHeight:ground,
  });
  const a=set(-12),b=set(0);
  let peak=0,flat=0;
  for(let i=0;i<80;i++){
    stepScraplineSimulation(a,{throttle:1,steer:0},10);
    stepScraplineSimulation(b,{throttle:1,steer:0},10);
    peak=Math.max(peak,a.body.y);flat=Math.max(flat,b.body.y);
  }
  expect(peak-flat).toBeGreaterThan(1.45);
  expect(a.body.z).toBeGreaterThan(17);
  expect(a.body.y).toBeLessThan(peak-1.10);
  expect(b.body.y).toBeLessThan(.40);
});
