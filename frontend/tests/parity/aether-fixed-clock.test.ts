import {expect,it} from 'vitest';
import {createAetherFixedClock} from '../../src/features/activities/clientFixedClock';

it('starts at zero, keeps sub-tick time, and yields six ticks over 100ms at 60Hz',()=>{
  const clock=createAetherFixedClock();
  expect(clock.advance(0)).toBe(0);
  expect(clock.advance(8)).toBe(0);
  expect(clock.advance(16)).toBe(0);
  expect(clock.advance(17)).toBe(1);
  expect(clock.advance(33)).toBe(0);
  expect(clock.advance(50)).toBe(2);
  expect(clock.advance(100)).toBe(3);
  expect(clock.advance(100)).toBe(0);
});

it('bounds both elapsed time and work independently and never pays back missed frames',()=>{
  const elapsed=createAetherFixedClock({maxSteps:30});
  elapsed.advance(250);
  expect(elapsed.advance(1250)).toBe(6);
  expect(elapsed.advance(1250)).toBe(0);
  const work=createAetherFixedClock({hz:100,maxElapsedMs:95,maxSteps:3});
  work.advance(0);
  expect(work.advance(1000)).toBe(3); // Nine complete ticks; keep half a tick only.
  expect(work.advance(1000)).toBe(0);
  expect(work.advance(1004)).toBe(0);
  expect(work.advance(1005)).toBe(1);
});

it('drops pause, hidden and non-monotonic gaps, including old fractional time',()=>{
  const clock=createAetherFixedClock();
  clock.advance(10);
  expect(clock.advance(24)).toBe(0);
  expect(clock.advance(10_000,false)).toBe(0);
  expect(clock.advance(99_000)).toBe(0);
  expect(clock.advance(99_005)).toBe(0);
  clock.reset();
  expect(clock.advance(160)).toBe(0);
  expect(clock.advance(176)).toBe(0);
  expect(clock.advance(8)).toBe(0);
  expect(clock.advance(25)).toBe(1);
  expect(clock.advance(NaN)).toBe(0);
  expect(clock.advance(10_000)).toBe(0);
  expect(clock.advance(10_017)).toBe(1);
});

it('keeps deterministic tick counts for equivalent non-clamped elapsed time',()=>{
  const count=(deltas:number[])=>{
    const clock=createAetherFixedClock();
    let time=0,total=clock.advance(time);
    for(const delta of deltas){time+=delta;total+=clock.advance(time);}
    return total;
  };
  expect(count(Array.from({length:600},()=>1000/60))).toBe(600);
  expect(count(Array.from({length:100},()=>100))).toBe(600);
  expect(count(Array.from({length:200},()=>[13,37]).flat())).toBe(600);
});

it('rejects invalid budgets instead of allowing an unbounded update loop',()=>{
  expect(()=>createAetherFixedClock({hz:Infinity})).toThrow(RangeError);
  expect(()=>createAetherFixedClock({maxElapsedMs:0})).toThrow(RangeError);
  expect(()=>createAetherFixedClock({maxSteps:1.9})).toThrow(RangeError);
  expect(()=>createAetherFixedClock({maxSteps:121})).toThrow(RangeError);
});
