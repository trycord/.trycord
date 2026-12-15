import {expect,it} from 'vitest';
import {newSignalRound,step,arenaScale} from '../../src/features/activities/relayEngine';
import {armSignal,SIGNAL_OBJECTIVES,signalDistance} from '../../src/features/activities/relaySignalMission';

function run(){
  const round=newSignalRound();
  round.state='playing';
  return round;
}
function drive(round:ReturnType<typeof run>,gridX:number,gridZ:number){
  const x=gridX*arenaScale,z=gridZ*arenaScale;
  for(let i=0;i<230&&Math.hypot(round.player.x-x,round.player.z-z)>.14;i++){
    const dx=x-round.player.x,dz=z-round.player.z, d=Math.hypot(dx,dz);
    step(round,.035,dx/d,-dz/d,0);
  }
  expect(Math.hypot(round.player.x-x,round.player.z-z)).toBeLessThan(.16);
}
function tick(round:ReturnType<typeof run>,seconds:number){
  for(let i=0;i<seconds/.04;i++)step(round,.04,0,0,0);
}

it('uses actual movement, locking, hold progress and extraction through the shared Relay engine',()=>{
  const round=run(),m=round.mission!;
  expect(armSignal(m,round.player)).toBe(false);
  drive(round,166,115);
  expect(armSignal(m,round.player)).toBe(true);
  tick(round,.6);
  expect(m.stage).toBe(0);
  drive(round,155,50);
  expect(m.progress).toBe(0);
  expect(m.charging).toBe(false);
  drive(round,166,115);
  expect(armSignal(m,round.player)).toBe(true);
  tick(round,1.8);
  expect(m.stage).toBe(1);
  drive(round,166,25);
  drive(round,470,25);
  drive(round,470,110);
  drive(round,421,110);
  expect(armSignal(m,round.player)).toBe(true);
  tick(round,2);
  expect(m.stage).toBe(2);
  drive(round,624,113);
  drive(round,637,171);
  expect(armSignal(m,round.player)).toBe(true);
  expect(round.state).toBe('playing');
  tick(round,1.5);
  expect(m.outcome).toBe('recovered');
  expect(m.stage).toBe(SIGNAL_OBJECTIVES.length);
  expect(round.state).toBe('ended');
  expect(m.integrity).toBeGreaterThan(0);
});

it('does not win by removing every hazard or approaching extraction early',()=>{
  const round=run(),m=round.mission!;
  round.targets.forEach(target=>{target.hit=true;});
  round.player={x:639*.025,y:1.55,z:177*.025};
  expect(signalDistance(m,round.player)).toBeGreaterThan(3);
  expect(armSignal(m,round.player)).toBe(false);
  tick(round,2);
  expect(round.state).toBe('playing');
  expect(m.stage).toBe(0);
});

it('stops interference behind real cover and reports independent clock/integrity failures',()=>{
  const round=run(),m=round.mission!;
  round.player={x:195*.025,y:1.55,z:130*.025};
  round.targets=[{x:251*.025,y:1.55,z:130*.025,hit:false}];
  tick(round,2);
  expect(m.integrity).toBe(100);
  expect(m.exposed).toBe(false);
  round.targets[0]!.x=192*.025;
  tick(round,11);
  expect(m.outcome).toBe('interference');
  expect(round.state).toBe('ended');
  const retry=run();
  expect(retry.mission?.outcome).toBeNull();
  expect(retry.mission?.integrity).toBe(100);
  retry.remaining=.08;
  tick(retry,.16);
  expect(retry.mission?.outcome).toBe('timeout');
  expect(retry.state).toBe('ended');
});
