import { expect, it } from 'vitest';
import { fire, newRound, step } from '../../src/features/activities/relayEngine';

it('runs Free exploration without targets or a deadline, preserving movement and cover',()=>{
  const state=newRound('foundry-local',true,'explore');
  expect(state.targets).toHaveLength(0);
  state.state='playing';
  const origin=state.player.x;
  for(let i=0;i<78;i++)step(state,.08,1,0,0);
  expect(state.player.x).toBeGreaterThan(origin+20);
  expect(state.player.y).toBeGreaterThan(2.2);
  for(let i=0;i<1500;i++)step(state,.08,0,0,0);
  expect(state.state).toBe('playing');
  expect(state.practice?.elapsed).toBeGreaterThan(120);
});

it('counts actual hits and shots locally and resets range targets without ending the session',()=>{
  const state=newRound('foundry-local',true,'range');
  state.state='playing';
  for(let shot=0;shot<3;shot++){
    expect(fire(state)).toBe(true);
    expect(fire(state)).toBe(false);
    for(let i=0;i<35;i++)step(state,.02,0,0,0);
  }
  expect(state.targets[0]?.hit).toBe(true);
  expect(state.practice).toMatchObject({hits:3,tags:1});
  expect(state.nextBoltId).toBe(3);
  for(let i=0;i<90;i++)step(state,.02,0,0,0);
  expect(state.targets[0]).toMatchObject({hit:false,integrity:100});
  expect(state.practice).toMatchObject({hits:3,tags:1});
  expect(state.state).toBe('playing');
});

it('leaves the original Practice target trial timed by default',()=>{
  const trial=newRound('ember-yard',true);
  expect(trial.practice).toBeUndefined();
  expect(trial.remaining).toBe(45);
  trial.state='playing';
  for(let i=0;i<570;i++)step(trial,.08,0,0,0);
  expect(trial.state).toBe('ended');
});
