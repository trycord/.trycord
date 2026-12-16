import { describe, expect, it } from 'vitest';
import { makeAndromedaGalaxyAtmosphere } from '../../src/features/activities/andromedaGalaxyAtmosphere';

describe('dimensioned Andromeda galaxy context',()=>{
  it('uses only seeded visual input, produces real thickness, and stays bounded',()=>{
    const first=makeAndromedaGalaxyAtmosphere('spiral',5000,'test',1000);
    expect(makeAndromedaGalaxyAtmosphere('spiral',5000,'test',1000)).toEqual(first);
    expect(makeAndromedaGalaxyAtmosphere('ring',5000,'test',1000).positions).not.toEqual(first.positions);
    expect(first.positions.length).toBe(3000);
    let above=0, below=0;
    for(let i=0;i<first.positions.length;i+=3){
      const x=first.positions[i]!,y=first.positions[i+1]!,z=first.positions[i+2]!;
      if(y>30)above++;if(y<-30)below++;
      expect(Math.hypot(x,y,z)).toBeLessThan(6000);
    }
    expect(above).toBeGreaterThan(150);
    expect(below).toBeGreaterThan(150);
    expect(first.colors.every(x=>Number.isFinite(x)&&x>=0&&x<=1)).toBe(true);
    expect(()=>makeAndromedaGalaxyAtmosphere('spiral',5000,'test',4801)).toThrow(RangeError);
  });
});
