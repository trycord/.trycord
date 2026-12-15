import {expect,it} from 'vitest';
import {availablePower,bridgeAction,bridgeMission,defaults,rescueDuration,tickBridge,usedPower,type Assignment,type Ship} from '../../src/features/activities/bridgeSimulation';

const allCrew:Assignment={...defaults,captain:'crew'};
const allPlayer:Assignment={captain:'player',navigation:'player',engineering:'player',tactical:'player',comms:'player'};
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
