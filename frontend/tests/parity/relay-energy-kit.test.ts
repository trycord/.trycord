import {expect,it} from 'vitest';
import {fire,newRound,step,type State} from '../../src/features/activities/relayEngine';
import {loadoutProfile,type RelayLoadoutId} from '../../src/features/activities/relayLoadouts';

function equip(state:State,id:RelayLoadoutId){
  // The merged client selection extends Tagger with these catalogue IDs.
  state.tagger=id as State['tagger'];
}

it('uses the same four projectile speeds and range balances in the local client',()=>{
  const ids=['arc-pistol','ion-pistol','coil-lmg','forge-hmg'] as const;
  const speeds=[];
  for(const id of ids){
    const game=newRound();
    game.state='playing';
    equip(game,id);
    expect(fire(game)).toBe(true);
    const shot=game.bolts?.[0],profile=loadoutProfile(id);
    expect(shot).toBeDefined();
    speeds.push(Math.hypot(shot!.vx,shot!.vy,shot!.vz));
    expect(speeds.at(-1)).toBeCloseTo(profile.boltSpeed!);
    expect(shot?.damage).toBe(profile.damage);
    expect(game.cooldownCycleMs).toBe(profile.cycleMs);
    expect(game.targets.every(target=>target.integrity===100)).toBe(true);
  }
  expect(new Set(speeds.map(speed=>Math.round(speed))).size).toBe(4);
});

it('applies immediate single-target blade contact, keeps range scoring and blocks a swap until recharge finishes',()=>{
  const game=newRound(undefined,false,'range');
  game.state='playing';
  game.targets=[
    {x:game.player.x+1.15,y:game.player.y,z:game.player.z,hit:false,integrity:100},
    {x:game.player.x+1.30,y:game.player.y,z:game.player.z+.11,hit:false,integrity:100},
  ];
  equip(game,'arc-blade');
  expect(fire(game)).toBe(true);
  expect(game.bolts??[]).toHaveLength(0);
  expect(game.targets[0]?.integrity).toBe(44);
  expect(game.targets[1]?.integrity).toBe(100);
  expect(game.pendingLaunchImpact?.kind).toBe('target');
  expect(game.practice?.hits).toBe(1);
  equip(game,'arc-pistol');
  expect(fire(game)).toBe(false);
  expect(game.cooldownCycleMs).toBe(680);
  for(let i=0;i<35;i++)step(game,.02,0,0,0);
  equip(game,'arc-blade');
  expect(fire(game)).toBe(true);
  expect(game.targets[0]?.hit).toBe(true);
  expect(game.practice?.tags).toBe(1);
  expect(game.practice?.resetAt[0]).toBeGreaterThan(game.practice!.elapsed);
});

it('does not contact targets behind cover or outside blade reach',()=>{
  const game=newRound();
  game.state='playing';
  game.targets=[
    {x:game.player.x+1.2,y:game.player.y,z:game.player.z,hit:false,integrity:100},
    {x:game.player.x+1.6,y:game.player.y,z:game.player.z+.1,hit:false,integrity:100},
  ];
  const wall={x:(game.player.x+.65)/.025,y:(game.player.z-.3)/.025,w:8,h:24};
  game.arena={...game.arena!,walls:[wall]};
  equip(game,'arc-blade');
  expect(fire(game)).toBe(true);
  expect(game.bolts??[]).toHaveLength(0);
  expect(game.targets.map(target=>target.integrity)).toEqual([100,100]);
  expect(game.pendingLaunchImpact).toBeUndefined();
});
