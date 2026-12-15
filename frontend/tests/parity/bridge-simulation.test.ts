import {expect,it} from 'vitest';
import {availablePower,bridgeAction,bridgeField,bridgeMission,defaults,rescueDuration,tickBridge,usedPower,type Assignment,type Ship} from '../../src/features/activities/bridgeSimulation';

const allCrew:Assignment={...defaults,captain:'crew'};
const allPlayer:Assignment={captain:'player',navigation:'player',engineering:'player',tactical:'player',science:'player',comms:'player'};
function run(s:Ship,a:Assignment,seconds:number){
  for(let i=0;i<seconds*20;i++)s=tickBridge(s,a,.05);
  return s;
}
it('cross-checks captain orders against powered comms and an actual tactical scan',()=>{
  let s=bridgeMission();
  expect(bridgeAction(s,{type:'order',value:'intercept'})).toBe(s);
  expect(bridgeAction(s,{type:'authenticate'})).toBe(s);
  s=bridgeAction(s,{type:'power',bus:'comms',delta:1});
  s=bridgeAction(s,{type:'authenticate'});
  expect(bridgeAction(s,{type:'order',value:'intercept'})).toBe(s);
  s=bridgeAction(s,{type:'scan'});
  s=bridgeAction(s,{type:'order',value:'intercept'});
  expect(s.phase).toBe('outbound');
  expect(run(s,allPlayer,4).leg).toBe(0);
  s=bridgeAction(bridgeAction(s,{type:'course',value:'direct'}),{type:'throttle',value:1});
  expect(run(s,allPlayer,4).leg).toBeGreaterThan(.3);
});
it('balances real power, heat and hull loss, and stops on failure',()=>{
  const flight:Ship={...bridgeMission(),phase:'outbound',order:'intercept',course:'direct',throttle:1,velocity:1,leg:.3};
  let protectedShip=bridgeAction(flight,{type:'power',bus:'shield',delta:1});
  protectedShip=bridgeAction(protectedShip,{type:'shield'});
  protectedShip=bridgeAction(protectedShip,{type:'power',bus:'cooling',delta:1});
  protectedShip=bridgeAction(protectedShip,{type:'power',bus:'cooling',delta:1});
  expect(usedPower(protectedShip)).toBe(availablePower);
  expect(bridgeAction(protectedShip,{type:'power',bus:'drive',delta:1})).toBe(protectedShip);
  const exposed=run(flight,allPlayer,3),shielded=run(protectedShip,allPlayer,3);
  expect(shielded.hull).toBeGreaterThan(exposed.hull);
  expect(shielded.heat).toBeLessThan(exposed.heat);
  const destroyed=run({...flight,hull:2},allPlayer,2);
  expect(destroyed.phase).toBe('lost');
  expect(run(destroyed,allCrew,5)).toBe(destroyed);
});
it('executes shared rescue orders to completion with crew and respects docking clearance',()=>{
  expect(run(bridgeMission(),defaults,3).phase).toBe('signal');
  const end=run(bridgeMission(),allCrew,100);
  expect(end.phase).toBe('won');
  expect(end.recovered).toBe(rescueDuration);
  expect(end.clearance).toBe(true);
  expect(end).toEqual(run(bridgeMission(),allCrew,100));
  const noComms:Assignment={...allCrew,comms:'player'};
  expect(run(bridgeMission(),noComms,111).phase).toBe('lost');
});

it('separates Tactical route mapping from Science radiation identification',()=>{
  let s=bridgeAction(bridgeMission(),{type:'scan'});
  expect(s.scanned).toBe(true);
  expect(bridgeAction(s,{type:'course',value:'sheltered'})).toBe(s);
  expect(bridgeAction(s,{type:'analyze'})).toBe(s);
  s=bridgeAction(s,{type:'power',bus:'comms',delta:1});
  const damaged={...s,sensorIntegrity:22};
  expect(bridgeAction(damaged,{type:'analyze'})).toBe(damaged);
  s=bridgeAction(s,{type:'analyze'});
  expect(s.identified).toBe(true);
  expect(bridgeAction(s,{type:'course',value:'sheltered'}).course).toBe('sheltered');
  const absentScience=run(bridgeMission(),{...allCrew,science:'player'},9);
  expect(absentScience.phase).toBe('outbound');
  expect(absentScience.leg).toBe(0);
});

it('carries real equipment damage and spends a repair kit only at safe speed and power',()=>{
  const flight:Ship={...bridgeMission(),phase:'outbound',order:'intercept',course:'direct',throttle:.4,velocity:.4,leg:.3};
  const exposed=run(flight,allPlayer,3);
  expect(exposed.sensorIntegrity).toBeLessThan(95);
  expect(bridgeAction(exposed,{type:'repair'})).toBe(exposed);
  const stopped={...exposed,velocity:0,shieldIntegrity:13};
  expect(bridgeAction(stopped,{type:'shield'})).toBe(stopped);
  const insufficientCooling={...stopped,power:{...stopped.power,cooling:1}};
  expect(bridgeAction(insufficientCooling,{type:'repair'})).toBe(insufficientCooling);
  const fixed=bridgeAction(stopped,{type:'repair'});
  expect(fixed.repairKits).toBe(stopped.repairKits-1);
  expect(fixed.sensorIntegrity).toBe(100);
  expect(fixed.shieldIntegrity).toBe(55);
  expect(bridgeAction(fixed,{type:'shield'}).shield).toBe(true);
});

it('forecasts radiation windows only with working sensors and applies extra surge damage on the same transit',()=>{
  const flight:Ship={...bridgeMission(),phase:'outbound',order:'intercept',course:'direct',
    throttle:.4,velocity:.4,leg:.35,identified:true,time:4};
  const surge={...flight,time:10};
  expect(bridgeField(flight)).toEqual({field:true,surging:false,seconds:5,observed:true});
  expect(bridgeField(surge)).toEqual({field:true,surging:true,seconds:2,observed:true});
  expect(bridgeField({...surge,sensorIntegrity:34}).observed).toBe(false);
  expect(bridgeField({...surge,power:{...surge.power,comms:0}}).observed).toBe(false);
  const baseline=tickBridge(flight,allPlayer,.05),worse=tickBridge(surge,allPlayer,.05);
  expect(worse.hull).toBeLessThan(baseline.hull);
  expect(worse.heat).toBeGreaterThan(baseline.heat);
  expect(worse.sensorIntegrity).toBeLessThan(baseline.sensorIntegrity);
  const approach={...surge,leg:.16,velocity:.1};
  const autopilot:Assignment={...allPlayer,navigation:'crew'};
  expect(tickBridge(approach,autopilot,.05).throttle).toBe(0);
  expect(tickBridge({...approach,time:4},autopilot,.05).throttle).toBe(.9);
});
