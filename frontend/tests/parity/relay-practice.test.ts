import { describe, expect, it } from 'vitest';
import { fire, newRound, step } from '../../src/features/activities/relayEngine';

const tick=(round:ReturnType<typeof newRound>,n=6)=>{
  for(let i=0;i<n;i++)step(round,.06,0,0,0);
};

describe('browser-only Relay Practice', () => {
  it('only launches during play, checks cooldown, and scores after travel', () => {
    const round=newRound();
    expect(fire(round)).toBe(false);
    round.state='playing';
    expect(fire(round)).toBe(true);
    expect(fire(round)).toBe(false);
    expect(round.bolts).toHaveLength(1);
    expect(round.targets.every(t=>!t.hit)).toBe(true);
    tick(round);
    expect(round.targets.find(t=>t.integrity===66)).toBeDefined();
    expect(round.targets.every(t=>!t.hit)).toBe(true);
    for(let i=0;i<2;i++){
      tick(round,10); expect(fire(round)).toBe(true);tick(round);
    }
    expect(round.targets.filter(t=>t.hit)).toHaveLength(1);
    expect(newRound().targets.every(t=>!t.hit)).toBe(true);
  });

  it('stops travelling bolts at solid station geometry', () => {
    const round=newRound();
    round.state='playing';
    round.player={x:4.6,y:1.55,z:2.5};
    round.targets=[{x:6.25,y:1.55,z:2.5,hit:false}];
    expect(fire(round)).toBe(true);
    tick(round);
    expect(round.bolts).toHaveLength(0);
    expect(round.targets[0]?.hit).toBe(false);
  });

  it('keeps the player inside the station and ends on the last hit or timeout', () => {
    const round=newRound();
    round.state='playing';
    for(let i=0;i<100;i++) step(round,.06,-1,0,0);
    expect(round.player.x).toBeGreaterThanOrEqual(.29);
    round.player.x=54*.025;
    round.targets=round.targets.slice(0,1).map(target=>({...target,integrity:1}));
    expect(fire(round)).toBe(true);
    expect(round.state).toBe('playing');
    tick(round);
    expect(round.state).toBe('ended');
    const timed=newRound();
    timed.state='playing'; timed.remaining=.05;
    step(timed,.06,0,0,0);
    expect(timed.remaining).toBe(0);
    expect(timed.state).toBe('ended');
  });
});

it.each(['ember-yard','switchback','signal-ring','meridian-array'])('loads and plays %s with solid map bounds', id => {
  const round=newRound(id);
  expect(round.arena?.id).toBe(id);
  round.state='playing';
  expect(fire(round)).toBe(true);
  tick(round);
  expect(round.targets.some(t=>t.integrity===66&&!t.hit)).toBe(true);
  for(let i=0;i<100;i++) step(round,.06,-1,0,0);
  expect(round.player.x).toBeGreaterThanOrEqual(.29);
});

it('raises and lands the camera only in enhanced mode; pitch changes where tags go',()=>{
  const round=newRound(undefined,true);
  round.state='playing';
  step(round,0,0,0,0,-.8);
  expect(fire(round)).toBe(true);
  step(round,.06,0,0,0,.8,true);
  expect(round.player.y).toBeGreaterThan(1.55);
  tick(round,16);
  expect(round.player.y).toBeCloseTo(1.55);
  expect(round.targets.every(t=>!t.hit)).toBe(true);
  expect(fire(round)).toBe(true);
  tick(round);
  expect(round.targets.some(t=>t.integrity===66&&!t.hit)).toBe(true);
  const flat=newRound();
  flat.state='playing';
  step(flat,.06,0,0,0,-.8,true);
  expect(flat.player.y).toBe(1.55);
});

it('different loadouts have real practice range and cooldown, without a switch reset',()=>{
  const round=newRound();
  round.state='playing';
  round.targets=[{x:3.75,y:1.55,z:round.player.z,hit:false}];
  round.tagger='sidearm';
  expect(fire(round)).toBe(true);
  round.tagger='scout';
  expect(fire(round)).toBe(false);
  tick(round,8);
  expect(round.targets.every(t=>!t.hit&&t.integrity===undefined)).toBe(true);
  expect(fire(round)).toBe(true);
  expect(round.cooldown).toBe(.88);
  tick(round);
  expect(round.targets.some(t=>t.integrity===48&&!t.hit)).toBe(true);
});
