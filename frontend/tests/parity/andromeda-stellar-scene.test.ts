import { describe, expect, it } from 'vitest';
import { createAndromedaStellarScene } from '../../src/features/activities/andromedaStellarScene';

describe('Andromeda stellar scene catalogue',()=>{
  it('is deterministic with different systems and campaign seeds visibly distinct',()=>{
    const first=createAndromedaStellarScene(54,'1860,-3920');
    expect(createAndromedaStellarScene(54,'1860,-3920')).toEqual(first);
    expect(createAndromedaStellarScene(55,'1860,-3920')).not.toEqual(first);
    expect(createAndromedaStellarScene(54,'1859,-3920')).not.toEqual(first);
  });
  it('has a bounded coherent 3D hierarchy with readable silhouettes',()=>{
    for(let id=0;id<384;id++){
      const scene=createAndromedaStellarScene(id,'sweep');
      const [star,...orbiting]=scene.bodies;
      expect(star).toMatchObject({kind:'star',at:{x:0,y:0,z:0}});
      expect(new Set(scene.bodies.map(body=>body.id)).size).toBe(scene.bodies.length);
      expect(scene.bodies.length).toBeLessThanOrEqual(24);
      expect(scene.extent).toBeLessThan(160);
      expect(orbiting.some(body=>Math.abs(body.at.y)>.03)).toBe(true);
      expect(orbiting.some(body=>body.kind==='terrestrial')).toBe(true);
      expect(orbiting.some(body=>body.kind==='gas-giant'&&body.ring)).toBe(true);
      expect(orbiting.some(body=>body.kind==='ice-giant')).toBe(true);
      expect(scene.belts[0]).toMatchObject({count:96});
      for(const body of orbiting){
        const {x,y,z}=body.orbitCenter!;
        expect(Math.hypot(body.at.x-x,body.at.y-y,body.at.z-z)).toBeCloseTo(body.orbitRadius!,4);
        const incline=body.orbitInclination!;
        expect((body.at.y-y)*Math.cos(incline)-(body.at.z-z)*Math.sin(incline)).toBeCloseTo(0,4);
        expect(Math.hypot(body.at.x,body.at.y,body.at.z)+(body.ring?.outer??body.radius)).toBeLessThan(scene.extent);
        expect(body.color.every(component=>component>=0&&component<=1)).toBe(true);
        if(body.ring)expect(body.ring.outer).toBeGreaterThan(body.ring.inner);
        if(body.kind==='moon')expect(orbiting.some(host=>host.kind!=='moon'&&host.at===body.orbitCenter)).toBe(true);
      }
    }
  });
  it('rejects invalid object ids instead of deriving an invalid scene',()=>{
    for(const id of [-1,2.4,Infinity,NaN])expect(()=>createAndromedaStellarScene(id)).toThrow(RangeError);
  });
});
