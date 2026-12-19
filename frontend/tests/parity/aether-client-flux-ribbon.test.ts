import { expect,it } from 'vitest';
import { BufferGeometry,Mesh,Scene } from 'three';
import { createAetherFluxRibbonPath,type AetherFluxRibbonPoint } from '../../src/features/activities/clientFluxRibbonCore';
import { mountAetherFluxRibbon } from '../../src/features/activities/clientFluxRibbonThree';
type Path=ReturnType<typeof createAetherFluxRibbonPath>;
const sample=(path:Path,x:number,y=0,z=0)=>path.sample({x,y,z});
const points=(path:Path)=>{const all:AetherFluxRibbonPoint[]=[];path.visit(s=>all.push({...s}));return all;};

it('resamples the same world distance regardless of how inputs are split',()=>{
  const smooth=createAetherFluxRibbonPath({minDistance:.1,maxSegment:1});
  const sparse=createAetherFluxRibbonPath({minDistance:.1,maxSegment:1});
  for(let i=0;i<9;i++)sample(smooth,i*.0625);
  sample(sparse,0);sample(sparse,.5);
  const a=points(smooth),b=points(sparse);
  expect(a).toHaveLength(6);expect(b).toHaveLength(6);
  for(let i=0;i<a.length;i++)expect(a[i]!.x).toBeCloseTo(b[i]!.x,8);
  expect(sample(smooth,.5001)).toBe(false);
  expect(sample(smooth,Infinity)).toBe(false);
});

it('carries unconsumed distance through a corner instead of placing duplicative vertices',()=>{
  const trail=createAetherFluxRibbonPath({minDistance:.1});
  sample(trail,0);expect(sample(trail,.06)).toBe(false);
  expect(sample(trail,.06,.06)).toBe(true);
  const p=points(trail);
  expect(p).toHaveLength(2);expect(p[1]!.x).toBeCloseTo(.06,8);expect(p[1]!.y).toBeCloseTo(.04,8);
});

it('creates separate sections for teleports and explicit breaks',()=>{
  const trail=createAetherFluxRibbonPath({minDistance:.1,maxSegment:.3});
  sample(trail,0);sample(trail,.2);sample(trail,2);sample(trail,2.1);
  trail.breakTrail();sample(trail,2.12);sample(trail,2.23);
  expect(points(trail).map(s=>s.section)).toEqual([1,1,1,2,2,3,3]);
});

it('bounds storage, fades width and opacity, and handles invalid or stale frame deltas',()=>{
  const trail=createAetherFluxRibbonPath({minDistance:.1,maxSamples:8,duration:.12,width:.3});
  sample(trail,0);
  for(let i=1;i<=21;i++)sample(trail,i*.1);
  expect(trail.count).toBe(8);expect(points(trail)[0]!.x).toBeCloseTo(1.4);
  const fresh=points(trail)[0]!;
  trail.advance(200);trail.advance(-5);trail.advance(NaN);
  const aged=points(trail)[0]!;
  expect(aged.opacity).toBeLessThan(fresh.opacity);expect(aged.width).toBeLessThan(fresh.width);
  trail.advance(.03);expect(trail.count).toBe(0);
  sample(trail,10);expect(points(trail)[0]!.x).toBe(10);
  trail.clear();expect(trail.count).toBe(0);
});

it('uses smaller, shorter and less dense ribbons for reduced motion',()=>{
  const regular=createAetherFluxRibbonPath({minDistance:.1,maxSamples:72,duration:.2});
  const reduced=createAetherFluxRibbonPath({minDistance:.1,maxSamples:72,duration:.2,reducedMotion:true});
  for(const trail of [regular,reduced]){sample(trail,0);sample(trail,.35);}
  expect(reduced.capacity).toBe(28);expect(reduced.count).toBeLessThan(regular.count);
  expect(points(reduced)[0]!.width).toBeLessThan(points(regular)[0]!.width);
  expect(points(reduced)[0]!.opacity).toBeLessThan(points(regular)[0]!.opacity);
  for(const trail of [regular,reduced]){trail.advance(.09);trail.advance(.05);}
  expect(reduced.count).toBe(0);expect(regular.count).toBeGreaterThan(0);
});

it('builds one indexed mesh, never bridges discontinuities and releases safely',()=>{
  const scene=new Scene(),ribbon=mountAetherFluxRibbon(scene,{minDistance:.1,maxSegment:1});
  ribbon.sample({x:0,y:0,z:0});ribbon.sample({x:.3,y:0,z:0});
  ribbon.breakTrail();ribbon.sample({x:3,y:0,z:0});ribbon.sample({x:3.1,y:0,z:0});
  ribbon.advance(0);
  const mesh=scene.children[0] as Mesh<BufferGeometry>;
  expect(scene.children).toHaveLength(1);
  expect(mesh.geometry.drawRange.count).toBe(24);
  const index=mesh.geometry.index!.array;
  for(let i=0;i<24;i+=3){
    const tri=[index[i]!,index[i+1]!,index[i+2]!];
    expect(tri.every(n=>n<8)||tri.every(n=>n>=8)).toBe(true);
  }
  ribbon.clear();
  expect(mesh.visible).toBe(false);
  ribbon.dispose();ribbon.dispose();
  expect(scene.children).toHaveLength(0);
  expect(ribbon.sample({x:1,y:0,z:0})).toBe(false);
});
