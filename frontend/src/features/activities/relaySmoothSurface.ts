import type { ScenePoint as P } from './clientSceneTypes';

// A continuous vertex normal within each explicitly authored smooth shell.
// Rims, inset panes, and equipment faces stay intentionally hard.
export function relayLoopNormals(rings:readonly P[][]):P[][] {
  return rings.map((ring,i)=>ring.map((_,j)=>{
    const a=ring[(j+ring.length-1)%ring.length]!,b=ring[(j+1)%ring.length]!;
    const p=rings[Math.max(0,i-1)]![j]!,q=rings[Math.min(rings.length-1,i+1)]![j]!;
    const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=q.x-p.x,vy=q.y-p.y,vz=q.z-p.z;
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
    const mag=Math.hypot(x,y,z)||1;
    return {x:x/mag,y:y/mag,z:z/mag};
  }));
}
