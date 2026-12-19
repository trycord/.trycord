import {expect,it} from 'vitest';
import {
  aetherWheelDistancePerCycle,createAetherDistanceMotion,createAetherMotionPhase,smoothAetherAngle,
} from '../../src/features/activities/clientMotion';
import {shortestAetherArc} from '../../src/features/activities/clientAngleTransition';

it('indexes a signed distance cycle with interpolated wrap in either direction',()=>{
  const phase=createAetherMotionPhase({distancePerCycle:2,frames:8});
  expect(phase.sample()).toEqual({phase:0,frame:0,nextFrame:1,blend:0});
  expect(phase.advance(1.875)).toEqual({phase:.9375,frame:7,nextFrame:0,blend:.5});
  expect(phase.advance(.25)).toEqual({phase:.0625,frame:0,nextFrame:1,blend:.5});
  expect(phase.advance(-.25)).toEqual({phase:.9375,frame:7,nextFrame:0,blend:.5});
  expect(phase.advance(200,true)).toEqual(phase.sample());
  expect(phase.advance(0)).toEqual({phase:.9375,frame:7,nextFrame:0,blend:.5});
});

it('freezes during idle/offscreen samples and suppresses resume, invalid source, and teleport jumps',()=>{
  const motion=createAetherDistanceMotion({distancePerCycle:2,frames:4,initialPhase:.25,maxDelta:1});
  expect(motion.advance(30).phase).toBe(.25);
  expect(motion.advance(30.5).phase).toBe(.5);
  expect(motion.advance(30.5).phase).toBe(.5);
  expect(motion.advance(999,false).phase).toBe(.5);
  expect(motion.advance(1000).phase).toBe(.5);
  expect(motion.advance(1004).phase).toBe(.5);
  expect(motion.advance(1004.5).phase).toBe(.75);
  motion.pause();
  expect(motion.advance(-30).phase).toBe(.75);
  expect(motion.advance(-30.5).phase).toBe(.5);
  expect(motion.advance(NaN).phase).toBe(.5);
  expect(motion.advance(120).phase).toBe(.5);
  expect(motion.reset().phase).toBe(.25);
  expect(motion.advance(75).phase).toBe(.25);
});

it('uses the same travel phase at different render cadences and expresses a rolling radius',()=>{
  const distancePerCycle=aetherWheelDistancePerCycle(.24);
  const options={distancePerCycle,frames:14};
  const once=createAetherMotionPhase(options),split=createAetherMotionPhase(options);
  const distance=2.78;
  once.advance(distance);
  for(let i=0;i<60;i++)split.advance(distance/60);
  expect(once.sample().phase).toBeCloseTo(split.sample().phase,12);
  expect(once.sample().frame).toBe(split.sample().frame);
  expect(distancePerCycle).toBeCloseTo(1.50796447);
  expect(()=>aetherWheelDistancePerCycle(-1)).toThrow(RangeError);
  expect(()=>createAetherMotionPhase({distancePerCycle:0,frames:2})).toThrow(RangeError);
  expect(()=>createAetherMotionPhase({distancePerCycle:2,frames:2.5})).toThrow(RangeError);
});

it('smooths the shortest angle near both sides of the wrap and caps stale frame time',()=>{
  const near=Math.PI-.10,target=-Math.PI+.10;
  const half=smoothAetherAngle(near,target,.10,.10);
  expect(Math.abs(half)).toBeCloseTo(Math.PI,12);
  expect(smoothAetherAngle(near,target,20,.10)).toBe(half);
  expect(smoothAetherAngle(near,target,0,.10)).toBeCloseTo(near,12);
  expect(smoothAetherAngle(near,NaN,.1,.10)).toBeCloseTo(near,12);
  expect(smoothAetherAngle(near,target,.1,0)).toBeCloseTo(near,12);
  let split=near;
  for(let i=0;i<10;i++)split=smoothAetherAngle(split,target,.01,.10);
  expect(shortestAetherArc(split-half)).toBeCloseTo(0,12);
});

it('preserves the visible frame when an inactive delta is supplied directly',()=>{
  const motion=createAetherMotionPhase({distancePerCycle:1,frames:1,initialPhase:-.25});
  expect(motion.advance(.5,false)).toEqual({phase:.75,frame:0,nextFrame:0,blend:.75});
  expect(motion.advance(Infinity).phase).toBe(.75);
  expect(motion.reset(2.125).phase).toBe(.125);
});
