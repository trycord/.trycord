import type { ScenePoint } from './clientSceneTypes';
import type { RelayPose } from './relayLocomotion';
import type { Tagger } from './relayModels';

export type RelayMatchOperative = {
  key: string; x: number; y: number; z: number; yaw: number; frost: boolean;
  pose?: RelayPose; pitch?: number; tagger?: Tagger;
};

export const relayWorldDepthSlope=1.00146;
export const relayWorldDepthOffset=.28020;
export const relayWorldFocal=1.32;
export const relayWorldPrincipalY=.08;

// Arena space has positive Z forward at zero yaw; Three's camera looks down
// negative Z. Reflect once at the boundary, and share the arena depth range.
export function relayOperativeProjection(width:number,height:number){
  return [relayWorldFocal,0,0,0,
    0,relayWorldFocal*width/height,0,0,
    0,-relayWorldPrincipalY,-relayWorldDepthSlope,-1,
    0,0,-relayWorldDepthOffset,0] as const;
}

export function relayOperativeCandidates<T extends {distanceSquared:number;key:string}>(actors:readonly T[],detail:number){
  const max=detail>=4?2:detail===3?1:0;
  if(!max)return [];
  const near=detail>=4?10:7.5;
  return actors.filter(a=>a.distanceSquared>=.35**2&&a.distanceSquared<=near**2)
    .sort((a,b)=>a.distanceSquared-b.distanceSquared||(a.key<b.key?-1:a.key>b.key?1:0)).slice(0,max);
}

// Select an unambiguous lateral bend for a two-bone limb. Reach and the pole
// are clamped so an off-axis or very close target cannot flip the knee/elbow.
export function relayLimbBend(origin:ScenePoint,wanted:ScenePoint,pole:ScenePoint,upper:number,lower:number){
  const x=wanted.x-origin.x,y=wanted.y-origin.y,z=wanted.z-origin.z;
  const length=Math.hypot(x,y,z);
  if(!Number.isFinite(length)||length<1e-5||upper<.01||lower<.01)return null;
  const dx=x/length,dy=y/length,dz=z/length;
  const distance=Math.max(Math.abs(upper-lower)+.002,Math.min(upper+lower-.002,length));
  const projection=pole.x*dx+pole.y*dy+pole.z*dz;
  const px=pole.x-projection*dx,py=pole.y-projection*dy,pz=pole.z-projection*dz;
  const pLen=Math.hypot(px,py,pz);
  if(pLen<1e-5)return null;
  const a=(upper*upper-lower*lower+distance*distance)/(2*distance);
  const height=Math.sqrt(Math.max(0,upper*upper-a*a))/pLen;
  return {
    bend:{x:origin.x+dx*a+px*height,y:origin.y+dy*a+py*height,z:origin.z+dz*a+pz*height},
    end:{x:origin.x+dx*distance,y:origin.y+dy*distance,z:origin.z+dz*distance},
  };
}
