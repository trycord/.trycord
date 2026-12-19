import {scraplineBasis,type ScraplineVector} from './scraplineOrientation';
import type {ScraplineBlueprint} from './scraplineAssembly';

type FlightPart=Readonly<{x:number;y:number;z:number;axis:ScraplineVector;forward:ScraplineVector}>;
export type ScraplineAirframe=Readonly<{wings:readonly FlightPart[];thrusters:readonly FlightPart[]}>;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));

export function readScraplineAirframe(parts:ScraplineBlueprint,center:ScraplineVector,cell:number):ScraplineAirframe {
  const wings:FlightPart[]=[],thrusters:FlightPart[]=[];
  for(const part of parts){
    if(part.kind!=='wing'&&part.kind!=='thruster')continue;
    const [,up,forward]=scraplineBasis(part.rotation);
    (part.kind==='wing'?wings:thrusters).push({
      x:part.x*cell-center.x,y:part.y*cell-center.y,z:part.z*cell-center.z,
      axis:part.kind==='wing'?up:forward,forward,
    });
  }
  return {wings,thrusters};
}

/** Bounded arcade lift rather than a full fluid simulation. Wing chord,
 * angle of attack, forward airspeed and moment arms come from the build. */
export function scraplineAirForces(frame:ScraplineAirframe,forward:number,side:number,vertical:number,
  pitch:number,roll:number,throttle:number,power:number) {
  let x=0,y=0,z=0,rollMoment=0,pitchMoment=0,control=0;
  const cp=Math.cos(pitch),sp=Math.sin(pitch),cb=Math.cos(roll),sb=Math.sin(roll);
  function add(part:FlightPart,force:number){
    const ax=part.axis.x*cb-part.axis.y*sb,ay=part.axis.x*sb+part.axis.y*cb,az=part.axis.z;
    x+=ax*force;y+=(ay*cp-az*sp)*force;z+=(ay*sp+az*cp)*force;
    rollMoment+=(part.x*part.axis.y-part.y*part.axis.x)*force;
    pitchMoment+=(part.y*part.axis.z-part.z*part.axis.y)*force;
  }
  for(const wing of frame.wings){
    const speed=Math.max(0,wing.forward.z*forward+wing.forward.x*side+wing.forward.y*vertical);
    const attack=-pitch-Math.atan2(vertical,Math.max(3,forward));
    const stall=1-clamp((Math.abs(attack)-.27)/.6,0,.92);
    const lift=clamp(speed*speed*1.35,0,290)*clamp(.71+attack*1.4,.15,1.22)*stall;
    add(wing,lift);
    control+=Math.abs(wing.axis.y)*clamp(speed/10,0,1.2);
  }
  for(const motor of frame.thrusters)add(motor,Math.max(0,throttle)*power*275);
  return {x,y,z,rollMoment,pitchMoment,control};
}
