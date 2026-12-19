import { expect,it } from 'vitest';
import { Scene,Mesh,InstancedBufferGeometry } from 'three';
import { createAetherParticlePool,type AetherParticle } from '../../src/features/activities/clientParticleCore';
import { mountAetherParticles } from '../../src/features/activities/clientParticleThree';

const origin={x:7,y:3,z:-2};
const samples=(pool:ReturnType<typeof createAetherParticlePool>)=>{
  const result:AetherParticle[]=[];
  pool.visit(entry=>result.push({...entry}));
  return result;
};

it('uses deterministic burst variation for a supplied seed',()=>{
  const a=createAetherParticlePool(),b=createAetherParticlePool();
  const request={origin,kind:'spark',count:6,size:.19,speed:5,color:0xdb6254,seed:42} as const;
  expect(a.burst(request)).toBe(6);b.burst(request);
  a.advance(.05);b.advance(.05);
  expect(samples(a)).toEqual(samples(b));
  expect(new Set(samples(a).map(s=>s.phase)).size).toBe(6);
  expect(samples(a).some(s=>s.x!==origin.x)).toBe(true);
});

it('handles directed motion, bounded hitches, expiry, and invalid input',()=>{
  const pool=createAetherParticlePool();
  const request={kind:'trail',origin,direction:{x:1,y:0,z:0},count:1,lifetime:.24,spread:0,speed:2,seed:45} as const;
  expect(pool.burst({...request,origin:{...origin,x:NaN}})).toBe(0);
  expect(pool.burst({...request,count:0})).toBe(0);
  expect(pool.burst(request)).toBe(1);
  pool.advance(60);pool.advance(-1);pool.advance(NaN);
  const p=samples(pool)[0]!;
  expect(p.x).toBeGreaterThan(origin.x);
  expect(p.x-origin.x).toBeLessThan(.2);
  expect(p.z).toBe(origin.z);
  expect(p.alpha).toBeGreaterThan(0);
  pool.advance(.1);pool.advance(.1);
  expect(pool.count).toBe(0);
});

it('limits emission by quality and live slots instead of growing during frame hitches',()=>{
  const pool=createAetherParticlePool({profile:'low'});
  const request={kind:'spark',origin,count:500,lifetime:.07} as const;
  expect(pool.burst(request)).toBe(14);
  for(let n=0;n<100;n++)pool.burst(request);
  expect(pool.count).toBe(96);
  expect(pool.burst(request)).toBe(0);
  pool.advance(.1);
  expect(pool.count).toBe(0);
  pool.burst(request);pool.clear();expect(pool.count).toBe(0);
});

it('uses no smoke and reduces the number, width, opacity and life for reduced motion',()=>{
  const request={kind:'spark',origin,count:30,lifetime:.5,size:.4,speed:4,seed:12} as const;
  const full=createAetherParticlePool(),reduced=createAetherParticlePool({reducedMotion:true});
  expect(reduced.burst({kind:'smoke',origin,count:10})).toBe(0);
  const count=full.burst(request);
  expect(reduced.burst(request)).toBeLessThan(count);
  const a=samples(full)[0]!,b=samples(reduced)[0]!;
  expect(b.size).toBeLessThan(a.size);
  expect(b.alpha).toBeLessThan(a.alpha);
  expect(Math.hypot(b.vx,b.vy,b.vz)).toBeLessThan(Math.hypot(a.vx,a.vy,a.vz));
});

it('uploads instances in two draw groups, then releases and hides them cleanly',()=>{
  const scene=new Scene(),mounted=mountAetherParticles(scene,{profile:'medium'});
  mounted.burst({kind:'glow',origin,size:2});mounted.burst({kind:'smoke',origin,count:4});
  mounted.advance(0);
  const [smoke,light]=scene.children[0]!.children as Mesh<InstancedBufferGeometry>[];
  expect(light!.geometry.instanceCount).toBe(1);
  expect(smoke!.geometry.instanceCount).toBe(2);
  expect(light!.geometry.getAttribute('pOffset').array.slice(0,3)).toEqual(Float32Array.from([7,3,-2]));
  expect(light!.material).toMatchObject({transparent:true,depthWrite:false,depthTest:true});
  mounted.clear();
  expect(light!.visible).toBe(false);expect(smoke!.visible).toBe(false);
  mounted.dispose();mounted.dispose();
  expect(scene.children).toHaveLength(0);
  expect(mounted.burst({kind:'spark',origin})).toBe(0);
});
