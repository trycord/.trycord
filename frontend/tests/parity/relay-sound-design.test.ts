import { expect, it } from 'vitest';
import { makeRelayEffect } from '../../src/features/activities/relaySoundDesign';

it('generates distinct bounded effects with click-free endpoints',()=>{
  const energies=[];
  for(const name of ['tag','impact','flyby','step','landing'] as const){
    const sample=makeRelayEffect(name,0);
    expect(Math.abs(sample[0]!)).toBe(0);
    expect(Math.abs(sample.at(-1)!)).toBe(0);
    expect(sample.every(v=>Number.isFinite(v)&&Math.abs(v)<1)).toBe(true);
    energies.push(sample.reduce((a,v)=>a+v*v,0));
    expect(sample).not.toEqual(makeRelayEffect(name,1));
  }
  expect(energies.every(x=>x>1)).toBe(true);
  expect(new Set(energies).size).toBe(5);
});
