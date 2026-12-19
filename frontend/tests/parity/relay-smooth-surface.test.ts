import { expect, it } from 'vitest';
import { relayLoopNormals } from '../../src/features/activities/relaySmoothSurface';
import { detailedOperative, operative } from '../../src/features/activities/relayModels';
import { relayViewModelRig } from '../../src/features/activities/relayViewModelRigs';

it('builds continuous outward normals around a shell with no extra vertices',()=>{
  const shell=[0,1,2].map(y=>Array.from({length:16},(_,i)=>({x:Math.sin(i*Math.PI/8),y,z:Math.cos(i*Math.PI/8)})));
  const normals=relayLoopNormals(shell);
  expect(normals[1]![0]!.z).toBeCloseTo(1);
  expect(normals[1]![4]!.x).toBeCloseTo(1);
  expect(normals[1]![8]!.z).toBeCloseTo(-1);
  expect(normals[1]![12]!.x).toBeCloseTo(-1);
  for(const vector of normals.flat())expect(Math.hypot(vector.x,vector.y,vector.z)).toBeCloseTo(1);
});

it('limits authored smooth anatomy to detailed operatives and the fitted gloves',()=>{
  expect(operative(0,0,0,0,false).some(f=>f.vertexNormals)).toBe(false);
  for(const team of [false,true]){
    const faces=detailedOperative(0,0,0,0,team);
    expect(faces.filter(f=>f.vertexNormals).length).toBeGreaterThan(220);
    expect(faces.reduce((n,f)=>n+f.points.length-2,0)).toBeLessThan(5500);
    const gauntlet=relayViewModelRig('compact',team).mesh.filter(f=>f.vertexNormals);
    expect(gauntlet.length).toBeGreaterThan(20);
    for(const f of gauntlet) {
      expect(f.vertexNormals!.length).toEqual(f.points.length);
      expect(f.vertexNormals!.every(v=>Math.abs(Math.hypot(v.x,v.y,v.z)-1)<1e-8)).toBe(true);
    }
  }
});
