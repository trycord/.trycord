import {expect,it} from 'vitest';
import {ASTEROIDS,bridgeMission,HARBOR,POD,tickBridge,type BridgeInput,type BridgeState} from '../../src/features/activities/bridgeSimulation';

const baseline:BridgeInput={x:0,y:0,recover:false,power:'drive',stations:{helm:'pilot',systems:'engineer'}};
function run(state:BridgeState,input:BridgeInput,ticks:number){
  for(let i=0;i<ticks;i++)state=tickBridge(state,input,1/30);
  return state;
}
it('crew pilots and engineers an actual deterministic rescue and docks',()=>{
  const ai:BridgeInput={...baseline,stations:{helm:'crew',systems:'crew'}};
  const outbound=run(bridgeMission(),ai,120);
  expect(outbound.stage).toBe('outbound');
  expect(outbound.pos.x).toBeGreaterThan(HARBOR.x+150);
  const completed=run(outbound,ai,1500);
  expect(completed).toEqual(run(bridgeMission(),ai,1620));
  expect(completed.stage).toBe('won');
  expect(completed.hull).toBeGreaterThan(50);
  expect(Math.hypot(completed.pos.x-HARBOR.x,completed.pos.y-HARBOR.y)).toBeLessThan(30);
  expect(tickBridge(completed,ai,.05)).toBe(completed);
});
it('manual recovery requires a stationary held action and returns to a separate destination',()=>{
  const waiting={...bridgeMission(),pos:POD};
  expect(run(waiting,baseline,75).recovery).toBe(0);
  const partial=run(waiting,{...baseline,recover:true},27);
  expect(partial.recovery).toBeGreaterThan(.8);
  expect(tickBridge(partial,baseline,.03).recovery).toBe(0);
  const recovered=run(waiting,{...baseline,recover:true},70);
  expect(recovered.stage).toBe('return');
  expect(tickBridge({...recovered,pos:HARBOR},baseline,.03).stage).toBe('won');
});
it('engineering trades speed for protection and cooling, with real failure states',()=>{
  const nearPod={...bridgeMission(),pos:{x:650,y:145},heat:63};
  const drive=run(nearPod,{...baseline,x:1},29);
  const shields=run(nearPod,{...baseline,x:1,power:'shields'},29);
  const cooling=run(nearPod,{...baseline,x:1,power:'cooling'},29);
  expect(drive.pos.x).toBeGreaterThan(shields.pos.x);
  expect(shields.hull).toBeGreaterThan(drive.hull);
  expect(cooling.heat).toBeLessThan(shields.heat);
  const rock=ASTEROIDS[0]!;
  const crashed=tickBridge({...nearPod,pos:{x:rock.x-rock.r-13,y:rock.y},velocity:{x:90,y:0},hull:1},baseline,.04);
  expect(crashed.stage).toBe('lost');
  expect(run(bridgeMission(),baseline,2702).stage).toBe('lost');
});
