import { describe, expect, it } from 'vitest';
import { createAndromedaStellarScene } from '../../src/features/activities/andromedaStellarScene';
import { makeAndromedaPlanetSurface } from '../../src/features/activities/andromedaPlanetSurface';

describe('procedural Andromeda planetary albedo',()=>{
  const planets=createAndromedaStellarScene(29,'survey');
  it('has a continuous seam and poles for all represented material families',()=>{
    for(const kind of ['rocky','terrestrial','gas-giant','ice-giant','moon'] as const){
      const body=planets.bodies.find(body=>body.kind===kind)!;
      const {width,height,rgba}=makeAndromedaPlanetSurface(body,64);
      expect(rgba.byteLength).toBe(width*height*4);
      const pixel=(x:number,y:number)=>[...rgba.subarray((y*width+x)*4,(y*width+x)*4+4)];
      for(let y=0;y<height;y++)expect(pixel(0,y)).toEqual(pixel(width-1,y));
      for(const row of [0,height-1])for(let x=0;x<width;x++)expect(pixel(x,row)).toEqual(pixel(0,row));
      expect(new Set(rgba).size).toBeGreaterThan(35);
    }
  });
  it('renders seeded bytes deterministically and changes them across bodies',()=>{
    const world=planets.bodies.find(body=>body.kind==='terrestrial')!;
    const terrain=makeAndromedaPlanetSurface(world,64);
    expect(makeAndromedaPlanetSurface(world,64).rgba).toEqual(terrain.rgba);
    expect(makeAndromedaPlanetSurface({...world,at:{...world.at,x:world.at.x+1}},64).rgba).not.toEqual(terrain.rgba);
    expect(()=>makeAndromedaPlanetSurface(planets.bodies[0]!)).toThrow('emissive material');
  });
});
