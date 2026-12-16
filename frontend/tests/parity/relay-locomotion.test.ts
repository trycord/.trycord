import { expect, it } from 'vitest';
import { advanceRelayGait, initialRelayGait, neutralRelayPose, relayArmSwing } from '../../src/features/activities/relayLocomotion';
import { detailedOperative, operative } from '../../src/features/activities/relayModels';

const frame=1/60;

it('alternates planted feet, drives strafing in the direction of travel, and emits discrete steps',()=>{
  let gait=initialRelayGait, plants=0;
  let leftSwing=false, rightSwing=false;
  for(let i=0;i<60;i++){
    const result=advanceRelayGait(gait,.04,0,0,frame,false);
    gait=result.gait;
    plants+=Number(result.planted);
    const { left,right }=result.pose;
    expect(left.z).toBe(0);
    expect(Math.abs(right.z)).toBe(0);
    expect(Math.abs(left.x)+Math.abs(right.x)).toBeLessThanOrEqual(.51);
    expect(Math.min(left.lift,right.lift)).toBe(0);
    leftSwing ||= left.lift>.08;
    rightSwing ||= right.lift>.08;
  }
  expect(leftSwing&&rightSwing).toBe(true);
  expect(plants).toBeGreaterThanOrEqual(2);
  expect(plants).toBeLessThanOrEqual(3);
  for(let i=0;i<60;i++){
    const result=advanceRelayGait(gait,0,0,0,frame,false);
    expect(result.planted).toBe(false);
    gait=result.gait;
  }
  expect(gait.blend).toBeLessThan(.0001);
});

it('tucks the legs in the air, compresses once on landing, and snaps to rest after respawn',()=>{
  let gait=initialRelayGait, pose=neutralRelayPose;
  for(let i=0;i<24;i++){
    const result=advanceRelayGait(gait,0,.03,0,frame,true);
    ({gait,pose}=result);
    expect(result.planted||result.landed).toBe(false);
  }
  expect(pose.left.lift).toBeGreaterThan(.1);
  expect(pose.right.lift).toBeGreaterThan(.04);
  const land=advanceRelayGait(gait,0,0,0,frame,false);
  expect(land.landed).toBe(true);
  expect(land.pose.crouch).toBeGreaterThan(.05);
  const recovering=advanceRelayGait(land.gait,0,0,0,frame,false);
  expect(recovering.landed).toBe(false);
  expect(recovering.pose.crouch).toBeLessThan(land.pose.crouch);
  expect(advanceRelayGait(recovering.gait,10,10,0,frame,false,true).pose).toEqual(neutralRelayPose);
});

it('moves the actual foot polygons in both render tiers without altering the mesh budget',()=>{
  const pose={left:{x:.16,z:.12,lift:.1},right:{x:-.16,z:-.12,lift:0},crouch:.06};
  for(const model of [operative,detailedOperative]){
    const neutral=model(0,0,0,0,false), stride=model(0,0,0,0,false,pose);
    expect(stride).toHaveLength(neutral.length);
    expect(stride[0]!.points).not.toEqual(neutral[0]!.points);
    expect(stride.flatMap(face=>face.points).every(point=>point.y>=0&&Number.isFinite(point.x))).toBe(true);
  }
});

it('drives the left and right elbow in counterphase with opposite-foot travel',()=>{
  let gait=initialRelayGait, crossed=false, reversed=false;
  for(let i=0;i<60;i++){
    const step=advanceRelayGait(gait,0,.043,0,frame,false);gait=step.gait;
    const left=relayArmSwing(step.pose,-1),right=relayArmSwing(step.pose,1);
    crossed ||= left.elbow>.02&&right.elbow<-.07;
    reversed ||= left.elbow<-.10&&right.elbow>0;
    expect(Math.abs(right.hand-.176)).toBeLessThan(.16);
  }
  expect(crossed&&reversed).toBe(true);
});
