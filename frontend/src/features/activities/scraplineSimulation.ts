import {readScraplineAirframe,scraplineAirForces,type ScraplineAirframe} from './scraplineFlight';
import {
  damageScraplineAssembly, inspectScraplineBlueprint, normalizeScraplineBlueprint,
  type ScraplineBlueprint, type ScraplineDamage, type ScraplineHealth, type ScraplinePart,
} from './scraplineAssembly';

/** Local, render-independent handling prototype. Units are game metres and seconds. */
export const SCRAPLINE_TICKS_PER_SECOND=60;
const DT=1/SCRAPLINE_TICKS_PER_SECOND;
export const SCRAPLINE_CELL_METRES=.65;
const CELL=SCRAPLINE_CELL_METRES;
const GRAVITY=12.4;
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const finite=(value:number|undefined,fallback=0)=>Number.isFinite(value)?value!:fallback;
const angle=(value:number)=>Math.atan2(Math.sin(value),Math.cos(value));

export type ScraplineInput = Readonly<{throttle:number;steer:number;brake?:boolean;pitch?:number}>;
type Point=Readonly<{x:number;y:number;z:number}>;
export type ScraplineBody={x:number;y:number;z:number;yaw:number;pitch:number;roll:number;speed:number;vx:number;vy:number;vz:number;omega:number};
export type ScraplineDriveStats=Readonly<{
  mass:number;
  inertia:number;
  centerOfMass:Point;
  wheels:number;
  driveWheels:number;
  hover:number;
  tracks:number;
  driveTracks:number;
  trackPairs:number;
  canPivot:boolean;
  wings:number;
  thrusters:number;
  altitude:number;
  airborne:boolean;
  charge:number;
  capacity:number;
  thrust:number;
  topSpeed:number;
  lowPower:boolean;
  coreDestroyed:boolean;
}>;
export type ScraplineSimulationOptions=Readonly<{
  spawn?:Readonly<{x:number;z:number;yaw?:number}>;
  arenaHalfExtent?:number;
  /** A pure deterministic height sampler. Null/NaN is treated as flat ground. */
  groundHeight?:(x:number,z:number)=>number;
}>;
type Module={x:number;y:number;z:number;kind:ScraplinePart['kind'];drive:boolean};
type Chassis={
  mass:number;inertia:number;centerOfMass:Point;capacity:number;generation:number;
  wheels:number;driveWheels:number;hover:number;tracks:number;driveTracks:number;trackPairs:number;
  airframe:ScraplineAirframe;bottom:number;powerRatio:number;modules:readonly Module[];
};
export type ScraplineSimulation={
  readonly original:ScraplineBlueprint;
  readonly options:ScraplineSimulationOptions;
  blueprint:ScraplineBlueprint;
  health:ScraplineHealth;
  body:ScraplineBody;
  energy:number;
  tick:number;
  coreDestroyed:boolean;
  airborne:boolean;
  chassis:Chassis;
};
const snapshot=(parts:ScraplineBlueprint):ScraplineBlueprint=>Object.freeze(parts.map(part=>Object.freeze({...part})));
const sampleGround=(opts:ScraplineSimulationOptions,x:number,z:number)=>finite(opts.groundHeight?.(x,z));
function makeChassis(parts:ScraplineBlueprint):Chassis {
  if(!parts.length)return {mass:1,inertia:1,centerOfMass:{x:0,y:0,z:0},capacity:0,generation:0,wheels:0,driveWheels:0,hover:0,tracks:0,driveTracks:0,trackPairs:0,airframe:{wings:[],thrusters:[]},bottom:CELL/2,powerRatio:0,modules:[]};
  const info=inspectScraplineBlueprint(parts);
  const core=parts.find(part=>part.kind==='core')!;
  const modules=parts.map(part=>({
    x:(part.x-core.x)*CELL,y:(part.y-core.y)*CELL,z:(part.z-core.z)*CELL,kind:part.kind,
    // Flat IDs 0/2 orient the ground drive axis parallel to the default
    // chassis forward vector. Sideways or tumbling modules are passive.
    drive:(part.kind==='wheel'||part.kind==='track')&&part.rotation<4&&part.rotation%2===0,
  }));
  const bottom=Math.max(CELL/2,...modules.map(part=>CELL/2-part.y));
  // Ground movers buried inside the same column have no contact; replacing
  // a lower cube with a wheel therefore matters even with identical counts.
  const lowest=new Map<string,number>();
  for(const part of modules){
    const key=part.x+':'+part.z;
    lowest.set(key,Math.min(part.y,lowest.get(key)??Infinity));
  }
  const contacts=modules.filter(part=>(part.kind==='wheel'||part.kind==='hover'||part.kind==='track')&&
    part.y===lowest.get(part.x+':'+part.z)&&part.y+bottom<=CELL*.86);
  const tracks=contacts.filter(part=>part.kind==='track');
  const drivenTracks=tracks.filter(part=>part.drive);
  const trackPairs=Math.min(drivenTracks.filter(part=>part.x<0).length,
    drivenTracks.filter(part=>part.x>0).length);
  const batteries=parts.filter(part=>part.kind==='battery').length;
  return {mass:Math.max(1,info.mass),inertia:Math.max(1,info.inertia.y*CELL*CELL),
    centerOfMass:{x:(info.centerOfMass.x-core.x)*CELL,y:(info.centerOfMass.y-core.y)*CELL,z:(info.centerOfMass.z-core.z)*CELL},
    airframe:readScraplineAirframe(parts,{x:info.centerOfMass.x*CELL,y:info.centerOfMass.y*CELL,z:info.centerOfMass.z*CELL},CELL),
    capacity:34+25*batteries,generation:info.powerSupply*2,powerRatio:Math.min(1,info.powerSupply/Math.max(1,info.powerDraw)),
    wheels:contacts.filter(part=>part.kind==='wheel').length,
    driveWheels:contacts.filter(part=>part.kind==='wheel'&&part.drive).length,
    hover:contacts.filter(part=>part.kind==='hover').length,tracks:tracks.length,driveTracks:drivenTracks.length,trackPairs,bottom,modules:contacts};
}

const liftFor=(model:Chassis)=> clamp(model.hover*4.5*model.powerRatio/model.mass,0,1.15)*.64;
const thrustFor=(model:Chassis)=>(model.driveWheels*37+model.hover*31+model.driveTracks*46)*model.powerRatio;
function capFor(model:Chassis){
  return clamp(Math.sqrt(thrustFor(model)/model.mass)*7,0,23);
}
function initialBody(opts:ScraplineSimulationOptions,chassis:Chassis):ScraplineBody {
  const x=finite(opts.spawn?.x),z=finite(opts.spawn?.z);
  return {x,z,y:sampleGround(opts,x,z)+chassis.bottom+liftFor(chassis),yaw:angle(finite(opts.spawn?.yaw)),
    pitch:0,roll:0,speed:0,vx:0,vy:0,vz:0,omega:0};
}

export function createScraplineSimulation(blueprint:ScraplineBlueprint,options:ScraplineSimulationOptions={}):ScraplineSimulation {
  const validated=normalizeScraplineBlueprint(blueprint);
  if(!validated){
    throw new Error('Scrapline requires one core and a connected blueprint');
  }
  const original=snapshot(validated);
  const setup={...options,spawn:options.spawn?{...options.spawn}:undefined};
  const chassis=makeChassis(original);
  return {original,blueprint:original,options:setup,chassis,health:{},body:initialBody(setup,chassis),
    energy:chassis.capacity,tick:0,coreDestroyed:false,airborne:false};
}

/** Local practice reset: no mutation to the original workshop build. */
export function repairScraplineSimulation(sim:ScraplineSimulation){
  sim.blueprint=sim.original;
  sim.health={};sim.chassis=makeChassis(sim.original);sim.body=initialBody(sim.options,sim.chassis);
  sim.energy=sim.chassis.capacity;sim.tick=0;sim.coreDestroyed=false;sim.airborne=false;
  return sim;
}

/** Applies synthetic contact damage to one assembly cell, never to the draft blueprint. */
export function damageScraplinePart(sim:ScraplineSimulation,cell:Point,amount:number):ScraplineDamage|null {
  if(sim.coreDestroyed||!Number.isFinite(amount)||amount<=0)return null;
  const result=damageScraplineAssembly(sim.blueprint,[{...cell,damage:amount}],sim.health);
  if(!result)return null;
  sim.blueprint=snapshot(result.blueprint);sim.health=Object.freeze(result.health);sim.coreDestroyed=result.coreDestroyed;
  if(result.broken.length||sim.coreDestroyed){
    sim.chassis=makeChassis(sim.blueprint);
    sim.energy=Math.min(sim.energy,sim.chassis.capacity);
  }
  return result;
}

export function scraplineDriveStats(sim:ScraplineSimulation):ScraplineDriveStats {
  const c=sim.chassis;
  return {mass:c.mass,inertia:c.inertia,centerOfMass:c.centerOfMass,wheels:c.wheels,
    driveWheels:c.driveWheels,hover:c.hover,tracks:c.tracks,driveTracks:c.driveTracks,
    wings:c.airframe.wings.length,thrusters:c.airframe.thrusters.length,altitude:Math.max(0,sim.body.y-sampleGround(sim.options,sim.body.x,sim.body.z)-c.bottom),airborne:sim.airborne,
    trackPairs:c.trackPairs,canPivot:c.trackPairs>0&&c.powerRatio>0&&sim.energy>0,charge:sim.energy,capacity:c.capacity,
    thrust:thrustFor(c),topSpeed:capFor(c),lowPower:c.capacity>0&&sim.energy<c.capacity*.2,coreDestroyed:sim.coreDestroyed};
}

/** Assisted local flight. Ground support remains real: rotating an engine
 * changes its force, tilted wings bank the force, and cut-off parts vanish
 * from both lift and control without swapping the vehicle. */
function stepScraplineAirframe(sim:ScraplineSimulation,throttle:number,steer:number,
  pitchInput:number,brake:boolean,limit:number) {
  const b=sim.body,c=sim.chassis,frame=c.airframe;
  const sx=Math.sin(b.yaw),cz=Math.cos(b.yaw);
  const forward=b.vx*sx+b.vz*cz,side=b.vx*cz-b.vz*sx;
  const floor=sampleGround(sim.options,b.x,b.z)+c.bottom;
  const grounded=b.y<=floor+.045&&b.vy<.12;
  const power=c.capacity>0?clamp(sim.energy/Math.max(1,c.capacity*.16),0,1)*c.powerRatio:0;
  sim.energy=clamp(sim.energy+(c.generation-Math.max(0,throttle)*frame.thrusters.length*3.1*power)*DT,0,c.capacity);
  const thrust=clamp(throttle,0,1)*(1-clamp(Math.abs(forward)/30,0,.92));
  const forces=scraplineAirForces(frame,forward,side,b.vy,b.pitch,b.roll,thrust,power);
  const drive=c.driveWheels*37+c.driveTracks*46+c.hover*31;
  const groundPower=grounded?throttle*drive*power:0;
  const sin=Math.sin(b.yaw),cos=Math.cos(b.yaw);
  const drag=grounded?(brake?4.7:.68):.29;
  const yawAuthority=clamp(forces.control*.62+(grounded?.36:.07),0,1.9);
  b.omega+=(steer*yawAuthority-b.omega)*DT*3.6;
  b.yaw=angle(b.yaw+b.omega*DT);
  b.vx+=((forces.x*cos+(forces.z+groundPower)*sin)/c.mass-b.vx*drag)*DT;
  b.vz+=(((forces.z+groundPower)*cos-forces.x*sin)/c.mass-b.vz*drag)*DT;
  const pitchMoment=clamp(forces.pitchMoment/c.mass*.024,-.23,.23);
  const rollMoment=clamp(forces.rollMoment/c.mass*.047,-.62,.62);
  const pitchTarget=clamp(-pitchInput*.22*clamp(forces.control,0,1.2)+pitchMoment,-.35,.35);
  const rollTarget=clamp(-steer*forces.control*.20+rollMoment,-.74,.74);
  const onGroundTrim=grounded&&forces.y<c.mass*GRAVITY?.35:1;
  b.pitch+=(pitchTarget*onGroundTrim-b.pitch)*DT*4;
  b.roll+=(rollTarget*onGroundTrim-b.roll)*DT*4;
  b.vy+=(forces.y/c.mass-GRAVITY-b.vy*.5)*DT;
  b.y+=b.vy*DT;
  const x=b.x+b.vx*DT,z=b.z+b.vz*DT;
  if(Math.abs(x)>limit)b.vx*= -.25;
  if(Math.abs(z)>limit)b.vz*= -.25;
  b.x=clamp(x,-limit,limit);b.z=clamp(z,-limit,limit);
  const groundNow=sampleGround(sim.options,b.x,b.z)+c.bottom;
  if(b.y<groundNow){b.y=groundNow;b.vy=Math.max(0,b.vy);}
  if(b.y>44){b.y=44;b.vy=Math.min(b.vy,0);}
  b.speed=Math.hypot(b.vx,b.vz);
  sim.airborne=b.y>groundNow+.19||b.vy>.55;
}

/** Advances a fixed, bounded number of simulation ticks. Use a render-loop accumulator. */
export function stepScraplineSimulation(sim:ScraplineSimulation,input:ScraplineInput,ticks=1):ScraplineBody {
  const count=clamp(Math.trunc(finite(ticks)),0,600),c=sim.chassis,b=sim.body;
  const throttle=sim.coreDestroyed?0:clamp(finite(input.throttle),-1,1);
  const steer=sim.coreDestroyed?0:clamp(finite(input.steer),-1,1);
  const brake=!!input.brake;
  const pitch=sim.coreDestroyed?0:clamp(finite(input.pitch),-1,1);
  const limit=clamp(finite(sim.options.arenaHalfExtent,24),2,200);
  const mobility=c.driveWheels+c.hover+c.driveTracks;
  const speedCap=capFor(c);
  const hoverLift=liftFor(c);
  for(let i=0;i<count;i++){
    if(sim.airborne||c.airframe.wings.length||c.airframe.thrusters.length){
      stepScraplineAirframe(sim,throttle,steer,pitch,brake,limit);
      continue;
    }
    const sx=Math.sin(b.yaw),cz=Math.cos(b.yaw);
    const forward=b.vx*sx+b.vz*cz,side=b.vx*cz-b.vz*sx;
    const floor=sampleGround(sim.options,b.x,b.z)+c.bottom;
    let contact=0,trackContact=0,left=0,right=0,heightSum=0,lateral=0,longitudinal=0;
    for(const part of c.modules){
      const x=b.x+part.x*cz+part.z*sx,z=b.z+part.z*cz-part.x*sx;
      const height=sampleGround(sim.options,x,z);
      heightSum+=height;
      const delta=height+c.bottom+.045-b.y;
      if(part.drive&&delta>=-hoverLift*.22){
        if(part.kind==='track'){
          trackContact++;
          if(part.x<0)left++;else if(part.x>0)right++;
        }else contact++;
      }
      lateral+=(height-floor+c.bottom)*(part.x-c.centerOfMass.x);
      longitudinal+=(height-floor+c.bottom)*(part.z-c.centerOfMass.z);
    }
    const contactGround=c.modules.length?heightSum/c.modules.length+c.bottom:floor;
    const hPower=c.capacity>0?clamp(sim.energy/Math.max(1,c.capacity*.16),0,1):0;
    const opposed=Math.min(left,right);
    const canDrive=contact*37+c.hover*31+trackContact*46;
    const regen=c.generation;
    const drain=(Math.abs(throttle)*(contact*2.7+c.hover*4.2+trackContact*4.6)+c.hover*1.35+
      Math.abs(steer)*(c.hover*.55+opposed*5.4))*hPower;
    sim.energy=clamp(sim.energy+(regen-drain)*DT,0,c.capacity);
    const effectiveForce=canDrive*hPower*c.powerRatio;
    const response=throttle<0?.65:1;
    const power=throttle*response*effectiveForce/c.mass*(1-clamp(Math.abs(forward)/Math.max(1,speedCap)*.88,0,.98));
    const grip=1.65+contact*1.35+c.hover*.34+trackContact*2.1;
    const drag=(brake?7.2:.64)+(mobility===0?2.45:0)+(c.hover>0?.13:0)+trackContact*.085;
    const fwd=forward+(power-forward*drag)*DT, lateralSpeed=side*(1-clamp(grip*DT,0,.9));
    const movingYaw=Math.min(1,Math.abs(forward)*.46)*Math.sign(forward||1);
    const yawDrive=(contact*.85*movingYaw+c.hover*.6)*hPower*c.powerRatio;
    // Opposed tracks can counter-rotate at low speed. One-sided contact has
    // no stationary pivot, less commanded turning, and an imbalance under
    // longitudinal drive. This is a fixed-step handling model, not track physics.
    const pivotYaw=opposed*1.18*(1-Math.min(.56,Math.abs(forward)*.055));
    const singleYaw=(trackContact-opposed*2)*.24*movingYaw;
    const asymmetricYaw=trackContact?(left-right)/trackContact*throttle*.39:0;
    const trackYaw=(steer*(pivotYaw+singleYaw)+asymmetricYaw)*hPower*c.powerRatio;
    const targetYaw=clamp((steer*yawDrive+trackYaw)*2.15/Math.sqrt(c.inertia/9+1),-2.6,2.6);
    b.omega+=(targetYaw-b.omega)*DT*(3.6+contact*.4+trackContact*.22);
    b.yaw=angle(b.yaw+b.omega*DT);
    b.vx=fwd*Math.sin(b.yaw)+lateralSpeed*Math.cos(b.yaw);
    b.vz=fwd*Math.cos(b.yaw)-lateralSpeed*Math.sin(b.yaw);
    let nextX=b.x+b.vx*DT,nextZ=b.z+b.vz*DT;
    if(Math.abs(nextX)>limit){nextX=clamp(nextX,-limit,limit);b.vx*= -.25;}
    if(Math.abs(nextZ)>limit){nextZ=clamp(nextZ,-limit,limit);b.vz*= -.25;}
    b.x=nextX;b.z=nextZ;
    const groundNow=sampleGround(sim.options,b.x,b.z)+c.bottom;
    const ride=Math.max(groundNow,contactGround)+hoverLift*hPower;
    const supported=b.y<ride+.36;
    const force=(ride-b.y)*(c.hover?56:90)+(supported?GRAVITY:0);
    b.vy+=(force-GRAVITY-b.vy*7.9)*DT;
    b.y+=b.vy*DT;
    if(b.y<groundNow-.065){b.y=groundNow-.065;b.vy=Math.max(0,b.vy);}
    b.roll+=(clamp(-lateral*.10-b.omega*side*.035-c.centerOfMass.x*.035,-.24,.24)-b.roll)*DT*7;
    b.pitch+=(clamp(-longitudinal*.10-power*.023+c.centerOfMass.z*.016,-.24,.24)-b.pitch)*DT*6;
    b.speed=Math.hypot(b.vx,b.vz);
  }
  sim.tick+=count;
  return b;
}
