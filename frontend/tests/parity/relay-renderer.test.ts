import { expect, it } from 'vitest';
import { arenaScene, newRound, outsideRelayView } from '../../src/features/activities/relayEngine';
import { graphicsProfile, renderSize, type RelayQuality } from '../../src/features/activities/RelayGraphics';

it('culls only polygons entirely beyond a common frustum plane',()=>{
  const v=(x:number,y:number,z:number)=>({x,y,z});
  expect(outsideRelayView([v(3,0,2),v(4,1,2),v(5,-1,2)],1,1,1)).toBe(true);
  expect(outsideRelayView([v(-5,0,2),v(5,1,2),v(1,-1,2)],1,1,1)).toBe(false);
  expect(outsideRelayView([v(0,0,.03),v(1,1,2),v(0,-1,2)],1,1,1)).toBe(false);
  expect(outsideRelayView([v(0,3,2),v(1,5,3),v(0,8,4)],1,1,1)).toBe(true);
});

it('all five real graphics tiers scale resolution and cosmetic detail only',()=>{
  const tiers:RelayQuality[]=['potato','performance','balanced','high','ultra'];
  const round=newRound('signal-ring');
  const before=arenaScene(round.arena!);
  for(const [index,tier] of tiers.entries()){
    if(index)expect(renderSize(tier).width).toBeGreaterThan(renderSize(tiers[index-1]!).width);
    round.quality=tier;
    expect(graphicsProfile(tier).details).toBe(index);
    expect(arenaScene(round.arena!)).toEqual(before);
  }
});
