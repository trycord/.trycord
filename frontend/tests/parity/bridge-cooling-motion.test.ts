import { expect,it } from 'vitest';
import { advanceBridgeCoolingPose,initialBridgeCoolingPose } from '../../src/features/activities/bridgeCoolingMotion';
import { bridgeActors } from '../../src/features/activities/bridgeGeometry';
import { bridgeAction,bridgeMission,defaults } from '../../src/features/activities/bridgeSimulation';

it('responds to real engineering actions and rate differences without creating a ship mutation',()=>{
  const base=bridgeMission();
  const boosted=bridgeAction(base,{type:'power',bus:'cooling',delta:1});
  expect(base.power.cooling).toBe(2);
  expect(boosted.power.cooling).toBe(3);
  const a=initialBridgeCoolingPose(base), b=initialBridgeCoolingPose(boosted);
  const first=advanceBridgeCoolingPose(a,{...base,elapsed:.2},true);
  const high=advanceBridgeCoolingPose(b,{...boosted,elapsed:.2},true);
  expect(high.rotation).toBeGreaterThan(first.rotation);
  expect(bridgeActors(base,defaults,1,a)).not.toEqual(bridgeActors(base,defaults,1,first));
  expect(bridgeActors(base,defaults,1,a)).toEqual(bridgeActors(base,defaults,1,a));
});

it('shuts and coasts to stopped after real power removal, without catch-up after a skipped second',()=>{
  const base=bridgeMission(),start=initialBridgeCoolingPose(base);
  const reduce=(ship:ReturnType<typeof bridgeMission>)=>bridgeAction(ship,{type:'power',bus:'cooling',delta:-1});
  const zero=reduce(reduce(base));
  expect(zero.power.cooling).toBe(0);
  let pose=advanceBridgeCoolingPose(start,{...zero,elapsed:.05},true);
  expect(pose.opening).toBeLessThan(1);
  expect(pose.speed).toBeGreaterThan(0);
  for(let i=2;i<=38;i++)pose=advanceBridgeCoolingPose(pose,{...zero,elapsed:i*.07},true);
  expect(pose.opening).toBe(0);
  expect(pose.speed).toBe(0);
  expect(advanceBridgeCoolingPose(pose,{...zero,elapsed:90},true).rotation).toBe(pose.rotation);
  expect(advanceBridgeCoolingPose(start,{...base,elapsed:1.9},true).rotation)
    .toBeCloseTo(advanceBridgeCoolingPose(start,{...base,elapsed:.25},true).rotation,10);
});

it('freezes motion when paused or reduced, but reflects real allotment and resets on replay',()=>{
  const base=bridgeMission(), start=initialBridgeCoolingPose(base);
  const spin=advanceBridgeCoolingPose(start,{...base,elapsed:.20},true);
  const disabled={...base,elapsed:.40,power:{...base.power,cooling:0}};
  const paused=advanceBridgeCoolingPose(spin,disabled,false);
  expect(paused.rotation).toBe(spin.rotation);
  expect(paused.opening).toBe(0);
  expect(advanceBridgeCoolingPose(paused,base,true)).toEqual(start);
  expect(advanceBridgeCoolingPose(spin,{...base,elapsed:3,phase:'won'},true).rotation).toBe(spin.rotation);
});
