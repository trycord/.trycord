import {aetherWheelDistancePerCycle,createAetherMotionPhase} from './clientMotion';
import {shortestAetherArc} from './clientAngleTransition';

type Pose=Readonly<{x:number;z:number;yaw:number}>;
export function scraplineDriveTravel(before:Pose,after:Pose){
  const tx=after.x-before.x,tz=after.z-before.z;
  const heading=shortestAetherArc(after.yaw-before.yaw);
  if(![tx,tz,heading].every(Number.isFinite)||Math.hypot(tx,tz)>4||Math.abs(heading)>1.25)return null;
  const mid=before.yaw+heading*.5;
  return {advance:tx*Math.sin(mid)+tz*Math.cos(mid),heading};
}

/** The mesh approximation of a tread loop is parameterized by arc length. */
const nodes=[[.31,-.31],[.31,.31],[.17,.45],[-.20,.45],[-.385,.30],[-.385,-.30],[-.20,-.45],[.17,-.45]] as const;
const runs=nodes.map(([y,z],i)=>{
  const [nextY,nextZ]=nodes[(i+1)%nodes.length]!;
  const dy=nextY-y,dz=nextZ-z;
  return {y,z,dy,dz,length:Math.hypot(dy,dz)};
});
export const SCRAPLINE_TREAD_CYCLE=runs.reduce((a,b)=>a+b.length,0);
export function scraplineTreadAt(cyclePhase:number){
  let t=((cyclePhase%1+1)%1)*SCRAPLINE_TREAD_CYCLE;
  for(const s of runs){
    if(t>s.length){t-=s.length;continue;}
    const fraction=t/s.length;
    return {
      y:-.045+(s.y+s.dy*fraction)*.87+s.dz/s.length*.024,
      z:(s.z+s.dz*fraction)*.96-s.dy/s.length*.024,
      turn:Math.atan2(-s.dy*.87,s.dz*.96),
    };
  }
  return {y:.25,z:-.31,turn:0};
}

export function createScraplineDriveMotion(kind:'wheel'|'track'){
  const wheel=createAetherMotionPhase({distancePerCycle:aetherWheelDistancePerCycle(kind==='wheel'?.47:.18),frames:48});
  const tread=kind==='track'?createAetherMotionPhase({distancePerCycle:SCRAPLINE_TREAD_CYCLE,frames:48}):null;
  return {
    advance(distance:number){
      return {wheel:wheel.advance(distance).phase,tread:tread?.advance(distance).phase??0};
    },
    read(){return {wheel:wheel.sample().phase,tread:tread?.sample().phase??0};},
  };
}
