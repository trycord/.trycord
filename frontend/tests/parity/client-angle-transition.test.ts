import { expect,test } from 'vitest';
import { createClientAngleTransition } from '../../src/features/activities/clientAngleTransition';

test('eases through the short yaw arc and finishes at the exact destination', () => {
  const turn=createClientAngleTransition({yaw:Math.PI-.1,pitch:0},{yaw:-Math.PI+.1,pitch:.2},200);
  expect(turn.step(null)).toEqual({angles:{yaw:Math.PI-.1,pitch:0},complete:false});
  const mid=turn.step(100);
  expect(mid.angles.yaw).toBeGreaterThan(Math.PI);
  expect(mid.angles.pitch).toBeCloseTo(.175);
  expect(turn.step(100)).toEqual({angles:{yaw:-Math.PI+.1,pitch:.2},complete:true});
});

test('motion-free and unchanged poses finish immediately; invalid spacing cannot poison a transition', () => {
  const from={yaw:0,pitch:0},target={yaw:1,pitch:.3};
  expect(createClientAngleTransition(from,target,0).step(null)).toEqual({angles:target,complete:true});
  expect(createClientAngleTransition(from,from,200).step(null).complete).toBe(true);
  const turn=createClientAngleTransition(from,target,100);
  expect(turn.step(NaN).angles).toEqual(from);
  expect(turn.step(-20).angles).toEqual(from);
  expect(turn.step(100).angles).toEqual(target);
});

test('a fresh transition can begin from the currently displayed pose after interruption', () => {
  const from={yaw:0,pitch:0};
  const first=createClientAngleTransition(from,{yaw:1,pitch:1},100).step(40).angles;
  const second=createClientAngleTransition(first,{yaw:-1,pitch:0},100);
  expect(second.step(null).angles).toEqual(first);
  expect(second.step(100).angles).toEqual({yaw:-1,pitch:0});
});
