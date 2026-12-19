import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { relayLimbBend,relayOperativeProjection,relayOperativeCandidates,relayWorldDepthOffset,relayWorldDepthSlope } from '../../src/features/activities/relayOperativeProjection';

it('matches arena pixel coordinates and hardware depth at varied aspect, yaw and pitch',()=>{
  const eye={x:8.1,y:1.55,z:7.8};
  for(const [w,h] of [[1440,900],[900,1440],[1100,480]] as const)for(const yaw of [-1.6,0,.8])for(const pitch of [-.3,0,.4]){
    const camera=new PerspectiveCamera();
    camera.rotation.set(pitch,-yaw,0,'YXZ');
    camera.projectionMatrix=new Matrix4().fromArray(relayOperativeProjection(w,h));
    camera.position.set(eye.x,eye.y,-eye.z);
    camera.updateMatrixWorld();
    for(const [forward,right,up] of [[1.5,-.4,.1],[4,.3,-.25],[9,-1.7,.3]]){
      const x=right!*Math.cos(yaw)+forward!*Math.sin(yaw);
      const z=forward!*Math.cos(yaw)-right!*Math.sin(yaw);
      const y=up!;
      const depth=forward!*Math.cos(pitch)+y*Math.sin(pitch);
      const cy=y*Math.cos(pitch)-forward!*Math.sin(pitch);
      const result=new Vector3(eye.x+x,eye.y+y,-eye.z-z).project(camera);
      expect(result.x).toBeCloseTo(right!*1.32/depth,10);
      expect(result.y).toBeCloseTo(cy*1.32*w/h/depth+.08,10);
      expect(result.z).toBeCloseTo(relayWorldDepthSlope-relayWorldDepthOffset/depth,10);
    }
  }
});

it('bounds all desktop skinning and leaves Medium and lower untouched',()=>{
  const actors=[{key:'a',distanceSquared:3},{key:'b',distanceSquared:2},{key:'c',distanceSquared:101},{key:'0',distanceSquared:.01}];
  expect(relayOperativeCandidates(actors,2)).toEqual([]);
  expect(relayOperativeCandidates(actors,3).map(a=>a.key)).toEqual(['b']);
  expect(relayOperativeCandidates(actors,4).map(a=>a.key)).toEqual(['b','a']);
});

it('holds upper and lower bone lengths with an unreachable goal and a stable pole',()=>{
  const a={x:0,y:0,z:0};
  const solved=relayLimbBend(a,{x:4,y:0,z:0},{x:0,y:1,z:0},.32,.29)!;
  expect(solved.end.x).toBeLessThan(.61);
  expect(solved.bend.y).toBeGreaterThan(0);
  expect(Math.hypot(solved.bend.x,solved.bend.y,solved.bend.z)).toBeCloseTo(.32);
  expect(Math.hypot(solved.end.x-solved.bend.x,solved.end.y-solved.bend.y,solved.end.z-solved.bend.z)).toBeCloseTo(.29);
  expect(relayLimbBend(a,a,{x:0,y:1,z:0},.32,.29)).toBeNull();
});
