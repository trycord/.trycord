import { expect, it } from 'vitest';
import { relayBoltMuzzle, relayBoltScreenAnchor } from '../../../backend/src/services/voice/relay-projectiles.mjs';
import { detailedOperative, drawTagger, operative, type Tagger } from '../../src/features/activities/relayModels';
import { fire, newRound, step } from '../../src/features/activities/relayEngine';
import { relayBoltFaces } from '../../src/features/activities/relayBoltFaces';

it('keeps the first-person model’s projected lens on the physical anchor across layouts and sway',()=>{
  const canvas={beginPath(){},closePath(){},moveTo(){},lineTo(){},fill(){}} as unknown as CanvasRenderingContext2D;
  for(const id of ['carbine','sidearm','compact','bullpup','scout'] as Tagger[]){
    for(const [w,h] of [[640,360],[844,390],[720,480]] as const){
      const anchor=relayBoltScreenAnchor(w,h);
      const lens=drawTagger(canvas,w,h,id,.15,false,{timeMs:130,move:.7,strafe:1,turn:-1},true);
      expect(lens.x).toBeCloseTo(anchor.x);
      expect(lens.y).toBeCloseTo(anchor.y);
    }
  }
});

it('centers both remote robot detail levels’ emitter faces on the authoritative world point',()=>{
  const x=1.5,y=.7,z=3.5,yaw=2.3,pitch=.39,scale=.025;
  const tip=relayBoltMuzzle({x:x/scale,y:z/scale,z:y/scale+62},Math.PI/2-yaw,pitch);
  for(const robot of [operative,detailedOperative]){
    const face=robot(x,y,z,yaw,false,undefined,pitch).at(-1)!;
    expect(face.emissive).toBe(true);
    expect(face.points.reduce((sum,v)=>sum+v.x,0)/face.points.length).toBeCloseTo(tip.x*scale);
    expect(face.points.reduce((sum,v)=>sum+v.y,0)/face.points.length).toBeCloseTo(tip.z*scale);
    expect(face.points.reduce((sum,v)=>sum+v.z,0)/face.points.length).toBeCloseTo(tip.y*scale);
  }
});

it('starts from the mounted Practice lens and never stretches the newborn trail behind it',()=>{
  const round=newRound();
  round.state='playing';
  fire(round);
  const original=round.bolts![0]!;
  expect(original.origin).toEqual({x:86,y:round.player.z/.025-9,z:53});
  expect(relayBoltFaces([original],.025)).toEqual([]);
  step(round,.003,0,0,0);
  const active=round.bolts![0]!;
  const speed=Math.hypot(active.vx,active.vy,active.vz);
  const minAlong=Math.min(...relayBoltFaces([active],.025).flatMap(f=>f.points.map(v=>
    ((v.x/.025-original.origin!.x)*active.vx+(v.z/.025-original.origin!.y)*active.vy+
      (v.y/.025-original.origin!.z)*active.vz)/speed)));
  expect(minAlong).toBeGreaterThanOrEqual(-1e-8);
});

it('draws a finite tapered bolt with a bright tip and a team-coloured tail',()=>{
  const round=newRound();
  round.state='playing';
  fire(round);
  const shot=round.bolts![0]!;
  // Put the rendered snapshot well away from its origin, along its own flight axis.
  const length=Math.hypot(shot.vx,shot.vy,shot.vz);
  const bolt={...shot,x:shot.x+90*shot.vx/length,y:shot.y+90*shot.vy/length,z:shot.z+90*shot.vz/length};
  const faces=relayBoltFaces([bolt],.025);
  const frost=relayBoltFaces([{...bolt,team:1}],.025);
  const depth=(reduced:boolean)=>Math.max(...relayBoltFaces([bolt],.025,reduced).flatMap(f=>f.points.map(v=>
    ((bolt.x*.025-v.x)*shot.vx+(bolt.y*.025-v.z)*shot.vy+(bolt.z*.025-v.y)*shot.vz)/length)));
  expect(depth(false)).toBeCloseTo(1.55);
  expect(depth(true)).toBeCloseTo(.78);
  expect(new Set(faces.map(face=>face.color)).size).toBe(4);
  expect(frost.map(face=>face.points)).toEqual(faces.map(face=>face.points));
  expect(frost[0]!.color).not.toBe(faces[0]!.color);
  expect(faces.every(face=>face.emissive)).toBe(true);
});

it('keeps every close third-person Foundry prop on the same simulated emitter point',()=>{
  const x=1.5,y=.7,z=3.5,yaw=2.3,pitch=.39,scale=.025;
  const tip=relayBoltMuzzle({x:x/scale,y:z/scale,z:y/scale+62},Math.PI/2-yaw,pitch);
  for(const id of ['carbine','sidearm','compact','bullpup','scout'] as const){
    const geometry=detailedOperative(x,y,z,yaw,false,undefined,pitch,id);
    const face=geometry.at(-1)!;
    expect(face.emissive).toBe(true);
    expect(face.points.reduce((sum,v)=>sum+v.x,0)/face.points.length).toBeCloseTo(tip.x*scale);
    expect(face.points.reduce((sum,v)=>sum+v.y,0)/face.points.length).toBeCloseTo(tip.z*scale);
    expect(face.points.reduce((sum,v)=>sum+v.z,0)/face.points.length).toBeCloseTo(tip.y*scale);
    expect(geometry.reduce((n,f)=>n+f.points.length-2,0)).toBeLessThan(6300);
  }
});
