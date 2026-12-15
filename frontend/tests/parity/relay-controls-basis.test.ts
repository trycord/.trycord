import { describe, expect, it } from 'vitest';
import { relayWorldMovement, relayLookDelta } from '../../src/features/activities/relayLook';
import { relayRangeLabel } from '../../src/features/activities/relayLoadouts';

describe('Relay directional input',()=>{
  it('D moves right and A left on screen for all team headings',()=>{
    for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2,.67]){
      const projectRight=({x,y}:{x:number;y:number})=>x*Math.sin(yaw)-y*Math.cos(yaw);
      expect(projectRight(relayWorldMovement(yaw,0,1))).toBeCloseTo(1);
      expect(projectRight(relayWorldMovement(yaw,0,-1))).toBeCloseTo(-1);
      expect(projectRight(relayWorldMovement(yaw,1,0))).toBeCloseTo(0);
      const diagonal=relayWorldMovement(yaw,1,1);
      expect(Math.hypot(diagonal.x,diagonal.y)).toBeCloseTo(1);
    }
    expect(relayLookDelta(30,-20,.006,'server').yaw).toBeLessThan(0);
  });
  it('displays the actual default and equipped range',()=>{
    expect(relayRangeLabel(undefined)).toBe(relayRangeLabel('carbine'));
    expect(parseFloat(relayRangeLabel('scout'))).toBeGreaterThan(parseFloat(relayRangeLabel('compact')));
  });
});
