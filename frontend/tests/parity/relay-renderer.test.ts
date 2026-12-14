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

it('touch/tap detection rejects long holds and aim drags',async()=>{
  const {isRelayTap}=await import('../../src/features/activities/RelayTouch');
  expect(isRelayTap(3,120)).toBe(true);
  expect(isRelayTap(10,110)).toBe(false);
  expect(isRelayTap(2,450)).toBe(false);
});

it('practice aim friction only affects nearby visible drones',async()=>{
  const { relayTouchAimSpeed }=await import('../../src/features/activities/relayEngine');
  const round=newRound();
  expect(relayTouchAimSpeed(round)).toBeLessThan(1);
  round.targets=[{x:11,y:1.55,z:5.4,hit:false}];
  expect(relayTouchAimSpeed(round)).toBe(1);
  round.targets=[{x:1.5,y:1.55,z:7,hit:false}];
  expect(relayTouchAimSpeed(round)).toBe(1);
});
