import { describe, expect, it } from 'vitest';
import { fire, newRound, step } from '../../src/features/activities/relayEngine';

describe('browser-only Relay Practice', () => {
  it('only scores during play, checks cooldown, and clears on restart', () => {
    const round=newRound();
    expect(fire(round)).toBe(false);
    round.state='playing';
    expect(fire(round)).toBe(true);
    expect(fire(round)).toBe(false);
    expect(round.targets.filter(t=>t.hit)).toHaveLength(1);
    expect(newRound().targets.every(t=>!t.hit)).toBe(true);
  });

  it('does not score through station geometry', () => {
    const round=newRound();
    round.state='playing';
    round.targets=[{x:11,y:1.55,z:5.4,hit:false}];
    expect(fire(round)).toBe(false);
    expect(round.targets[0]?.hit).toBe(false);
  });

  it('keeps the player inside the station and ends on the last hit or timeout', () => {
    const round=newRound();
    round.state='playing';
    for(let i=0;i<100;i++) step(round,.06,-1,0,0);
    expect(round.player.z).toBeGreaterThan(0);
    round.targets=round.targets.slice(0,1);
    expect(fire(round)).toBe(true);
    expect(round.state).toBe('ended');
    const timed=newRound();
    timed.state='playing'; timed.remaining=.05;
    step(timed,.06,0,0,0);
    expect(timed.remaining).toBe(0);
    expect(timed.state).toBe('ended');
  });
});

it.each(['ember-yard','switchback','signal-ring'])('loads and plays %s with solid map bounds', id => {
  const round=newRound(id);
  expect(round.arena?.id).toBe(id);
  round.state='playing';
  expect(fire(round)).toBe(true);
  for(let i=0;i<100;i++) step(round,.06,-1,0,0);
  expect(round.player.x).toBeGreaterThanOrEqual(.29);
});

it('raises and lands the camera only in enhanced mode; pitch changes where tags go',()=>{
  const round=newRound(undefined,true);
  round.state='playing';
  step(round,0,0,0,0,-.8);
  expect(fire(round)).toBe(false);
  step(round,.06,0,0,0,.8,true);
  expect(round.player.y).toBeGreaterThan(1.55);
  for(let i=0;i<16;i++)step(round,.06,0,0,0);
  expect(round.player.y).toBeCloseTo(1.55);
  expect(fire(round)).toBe(true);
  const flat=newRound();
  flat.state='playing';
  step(flat,.06,0,0,0,-.8,true);
  expect(flat.player.y).toBe(1.55);
});
