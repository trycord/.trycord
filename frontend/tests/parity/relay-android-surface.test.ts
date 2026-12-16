import { expect, it } from 'vitest';
import { relayAndroidSurface } from '../../src/features/activities/relayAndroidSurface';
import { neutralRelayPose } from '../../src/features/activities/relayLocomotion';

const identity=(x:number,y:number,z:number)=>({x,y,z});
const surface=(pose=neutralRelayPose)=>relayAndroidSurface(pose,false,identity);

it('keeps animated surface topology stable while the raised foot changes vertex height',()=>{
  const base=surface();
  const stride=surface({ ...neutralRelayPose, left:{x:-.04,z:.21,lift:.1} });
  expect(stride).toHaveLength(base.length);
  expect(stride.map(f=>f.points.length)).toEqual(base.map(f=>f.points.length));
  expect(stride.flatMap(f=>f.points).every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z))).toBe(true);
  expect(stride.some((f,i)=>f.points.some((p,j)=>p.y-base[i]!.points[j]!.y>.09))).toBe(true);
});
