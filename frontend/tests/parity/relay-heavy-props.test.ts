import { describe, expect, it } from 'vitest';
import { relayHeavyGlow, relayHeavyProps, type XY } from '../../src/features/activities/relayHeavyProps';

const cross=(a:XY,b:XY,c:XY)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function strictCross(a:XY,b:XY,c:XY,d:XY) {
  return cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0;
}
const extents=(value:number[])=>Math.max(...value)-Math.min(...value);
describe('Relay original heavyweight game prop outlines',()=>{
  it('uses simple finite contours and bounded silhouettes in arbitrary art space',()=>{
    for(const parts of Object.values(relayHeavyProps)){
      expect(parts.length).toBeLessThan(42);
      for(const [,offset,depth,p] of parts){
        expect(Math.abs(offset)+depth).toBeLessThan(.45);
        expect(depth).toBeGreaterThan(0);
        const area=p.reduce((sum,[x,y],i)=>{const [u,v]=p[(i+1)%p.length]!;return sum+x*v-y*u;},0);
        expect(Math.abs(area)).toBeGreaterThan(.001);
        for(let i=0;i<p.length;i++){
          for(let j=i+2;j<p.length;j++){
            if(!i&&j===p.length-1)continue;
            expect(strictCross(p[i]!,p[(i+1)%p.length]!,p[j]!,p[(j+1)%p.length]!)).toBe(false);
          }
        }
      }
    }
  });
  it('distinguishes Coils forward reach and Forges shroud mass',()=>{
    const coil=relayHeavyProps['coil-lmg'], forge=relayHeavyProps['forge-hmg'];
    expect(relayHeavyGlow['coil-lmg'][0]).toBeGreaterThan(relayHeavyGlow['forge-hmg'][0]);
    expect(Math.max(...forge.map(([,z,d])=>Math.abs(z)+d))).toBeGreaterThan(
      Math.max(...coil.map(([,z,d])=>Math.abs(z)+d))+.08);
    expect(extents(forge.flatMap(x=>x[3].map(p=>p[1])))).toBeGreaterThan(extents(coil.flatMap(x=>x[3].map(p=>p[1]))));
  });
});
