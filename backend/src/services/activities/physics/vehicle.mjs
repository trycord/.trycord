/** Aether ground-vehicle solver. SI units, fixed 120 Hz, no renderer or I/O.
 * Tyres act at four independent contact points on a planar body. Suspension
 * deflection is simulated at each corner around its static ride height.
 */
export const VEHICLE_HZ=120;
const DT=1/VEHICLE_HZ,G=9.81,ENGINE_WATTS_PER_HP=745.7;
const clamp=(a,b,c)=>Math.min(c,Math.max(a,b));
const number=(value,fallback)=>Number.isFinite(value)?value:fallback;
const toward=(a,b,by)=>a+clamp(b-a,-by,by);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const vehicleSurfaces=Object.freeze({
  dry:Object.freeze({grip:1.04,rolling:.014}),
  wet:Object.freeze({grip:.70,rolling:.017}),
  gravel:Object.freeze({grip:.56,rolling:.034}),
  grass:Object.freeze({grip:.43,rolling:.072}),
});
export function createVehicleState(spec,heading=0,mode='comfort'){
  const front=spec.frontWeight*spec.massKg*G*.5,rear=(1-spec.frontWeight)*spec.massKg*G*.5;
  return {x:0,z:0,velocityX:0,velocityZ:0,heading,angle:0,yawRate:0,rpm:spec.idleRpm,throttle:0,boost:0,
    ax:0,ay:0,distance:0,brake:0,gear:1,shift:0,mode,wheels:[front,front,rear,rear].map(load=>({deflection:0,springVelocity:0,load,slipAngle:0,longitudinalUtilization:0}))};
}
export function engineTorque(spec,rpm,boost=1) {
  const x=clamp(rpm,spec.idleRpm,spec.redline);
  let lower=spec.curve[0],value=lower[1];
  for(let i=1;i<spec.curve.length;i++){
    const current=spec.curve[i];
    if(x<=current[0]){value=lower[1]+(current[1]-lower[1])*(x-lower[0])/(current[0]-lower[0]);break;}
    lower=current;value=current[1];
  }
  const cap=spec.powerHp*ENGINE_WATTS_PER_HP/(x*Math.PI/30);
  return Math.min(cap,value)*(.72+.28*clamp(boost,0,1));
}
function surfaceAt(surfaces,i){
  return (Array.isArray(surfaces)?surfaces[i]:surfaces)||vehicleSurfaces.dry;
}
export function stepVehicle(s,spec,input={},surfaces=vehicleSurfaces.dry) {
  const modeName=Object.hasOwn(spec.modes,input.mode)?input.mode:s.mode;
  const mode=spec.modes[modeName]??spec.modes.comfort;
  const throttle=toward(s.throttle,clamp(number(input.throttle,0),0,1)*mode.throttleLimit,mode.throttleRate*DT);
  const pedal=clamp(number(input.brake,0),0,1);
  const handbrake=clamp(number(input.handbrake,0),0,1);
  const modeShift=mode.shiftUpRpm;
  const c=Math.cos(s.heading),n=Math.sin(s.heading);
  const forward=s.velocityX*c+s.velocityZ*n, side=-s.velocityX*n+s.velocityZ*c;
  const speed=Math.hypot(forward,side);
  const steering=clamp(number(input.steer,0),-1,1);
  const angle=toward(s.angle,steering*spec.steerAngle/(1+(speed/spec.steerFade)**1.45),spec.steerSpeed*DT);
  const wheelRpm=Math.abs(forward)*60/(Math.PI*2*spec.wheelRadius);
  let gear=s.gear,shift=Math.max(0,s.shift-DT);
  const ratioAt=g=>spec.gearRatios[g-1]*spec.finalDrive;
  const coupled=wheelRpm*ratioAt(gear);
  const db=mode.downshiftRpm+(throttle>.8?mode.kickdownRpm:0);
  if(!shift){
    let target=gear;
    if(input.transmission==='manual'){
      if(input.shift===1&&gear<spec.gearRatios.length)target++;
      if(input.shift===-1&&gear>1&&wheelRpm*ratioAt(gear-1)<spec.redline)target--;
    }else if(coupled>modeShift&&gear<spec.gearRatios.length)target++;
    else if(gear>1&&coupled<db&&wheelRpm*ratioAt(gear-1)<modeShift-350)target--;
    if(target!==gear){shift=mode.shiftSeconds;gear=target;}
  }
  const ratio=ratioAt(gear);
  const stall=spec.idleRpm+Math.max(0,mode.stallRpm-spec.idleRpm)*throttle;
  const engaged=wheelRpm*ratio;
  const rpm=toward(s.rpm,clamp(Math.max(stall,engaged),spec.idleRpm,spec.redline),spec.rpmRate*DT);
  const requestedBoost=clamp((rpm-1150)/1800,0,1)*throttle;
  const boost=toward(s.boost,requestedBoost,(requestedBoost>s.boost?spec.boostRise:spec.boostFall)*DT);
  const limiter=1-clamp((engaged-spec.redline+100)/180,0,1);
  const shiftMultiplier=shift>0?.30:1;
  let drive=engineTorque(spec,rpm,boost)*throttle*ratio*spec.drivetrainEfficiency/spec.wheelRadius*shiftMultiplier*limiter;
  // Limit converter launch torque as it couples. This is a traction/comfort
  // request, not a velocity target or a substitute for the engine torque.
  if(gear===1)drive=Math.min(drive,spec.massKg*mode.launchForcePerKg);
  const engineBrake=(1-throttle)*spec.engineBrakeNm*ratio/spec.wheelRadius*clamp(Math.abs(forward)/6,0,1)*shiftMultiplier;
  const rear=spec.drivetrain==='rwd'?1:spec.drivetrain==='fwd'?0:clamp(mode.rearBias+.12*throttle*clamp(s.ax/G,0,.7),.15,.85);
  const weight=spec.massKg*G, wb=spec.wheelbase;
  const transfer=spec.massKg*clamp(s.ax,-G,G)*spec.cgHeight/wb;
  const latTransfer=spec.massKg*clamp(s.ay,-G,G)*spec.cgHeight/spec.trackWidth;
  const xFront=(1-spec.frontWeight)*wb;
  let fx=0,fy=0,moment=0,rolling=0;
  const wheels=s.wheels.map((wheel,i)=>{
    const front=i<2, right=i%2===1, x=front?xFront:xFront-wb, y=spec.trackWidth*(right?.5:-.5);
    const portion=front?spec.frontWeight:1-spec.frontWeight;
    const staticLoad=weight*portion*.5, spring=front?spec.frontSpring:spec.rearSpring, damp=front?spec.frontDamping:spec.rearDamping;
    const target=clamp(staticLoad+(front?-transfer:transfer)*.5+(right?-1:1)*latTransfer*portion,0,weight*.86);
    const springVelocity=wheel.springVelocity+(target-staticLoad-spring*wheel.deflection-damp*wheel.springVelocity)/(staticLoad/G)*DT;
    const deflection=clamp(wheel.deflection+springVelocity*DT,-spec.travel,spec.travel);
    const limited=deflection!==wheel.deflection+springVelocity*DT;
    const load=clamp(staticLoad+deflection*spring+(limited?0:springVelocity*damp),0,weight*.88);
    const surface=surfaceAt(surfaces,i);
    const mu=surface.grip*spec.tyreGrip*(1-.12*clamp(load/staticLoad-1,0,1));
    const maxForce=load*mu;
    rolling+=surface.rolling*load;
    const a=front?angle:0, cos=Math.cos(a), sin=Math.sin(a);
    const px=forward-s.yawRate*y, py=side+s.yawRate*x;
    const vx=px*cos+py*sin,vy=-px*sin+py*cos;
    const slipAngle=Math.atan2(vy,Math.max(2.2,Math.abs(vx)));
    const lateralAsk=-slipAngle*load*(front?spec.frontCornering:spec.rearCornering);
    const axleDrive=(front?1-rear:rear)*.5;
    const brakeShare=(front?spec.frontBrakeBias:1-spec.frontBrakeBias)*.5;
    const frictionTorque=spec.brakeForce*pedal*brakeShare+(!front?spec.handbrakeForce*.5*handbrake:0)+engineBrake*axleDrive;
    const stopping=Math.abs(vx)<.35?Math.max(0,vx)*spec.massKg*.25/DT:frictionTorque;
    const brakeAsk=Math.sign(vx)*Math.min(frictionTorque,stopping);
    let longitudinalAsk=drive*axleDrive-brakeAsk;
    const combined=Math.hypot(longitudinalAsk,lateralAsk);
    // Keep an under-tyre reserve with ABS / traction control, avoiding
    // locked-wheel lateral grip loss while preserving surface limitations.
    const brakeSlip=pedal>.05&&input.abs===false, driveSlip=throttle>.3&&input.traction===false;
    if(pedal>.05&&input.abs!==false)longitudinalAsk=clamp(longitudinalAsk,-maxForce*.92,maxForce);
    if(throttle>.3&&input.traction!==false)longitudinalAsk=Math.min(longitudinalAsk,maxForce*.96);
    const lateralGrip=(handbrake>.02&&!front?1-.69*handbrake:1)
      *(brakeSlip||driveSlip?1-.34*clamp(combined/Math.max(1,maxForce)-1,0,1):1);
    const fyTyre=lateralAsk*lateralGrip;
    const utilization=Math.hypot(longitudinalAsk,fyTyre/Math.max(.15,lateralGrip))/Math.max(1,maxForce);
    const grip=1/Math.max(1,utilization);
    const tx=longitudinalAsk*grip,ty=fyTyre*grip;
    const localX=tx*cos-ty*sin,localY=tx*sin+ty*cos;
    fx+=localX;fy+=localY;moment+=x*localY-y*localX;
    return {deflection,springVelocity:limited?0:springVelocity,load,slipAngle,longitudinalUtilization:Math.abs(longitudinalAsk)/Math.max(1,maxForce)};
  });
  const drag=.5*spec.airDensity*spec.dragArea*speed*speed;
  if(speed>.001){const resistance=Math.min((drag+rolling)*DT/spec.massKg,speed)*spec.massKg/DT;fx-=resistance*forward/speed;fy-=resistance*side/speed;}
  const ax=fx/spec.massKg,ay=fy/spec.massKg;
  let velocityX=s.velocityX+(ax*c-ay*n)*DT,velocityZ=s.velocityZ+(ax*n+ay*c)*DT;
  if(throttle<.015&&Math.hypot(velocityX,velocityZ)<.095){velocityX=0;velocityZ=0;}
  const yawRate=clamp(s.yawRate+(moment/spec.yawInertia-.48*s.yawRate)*DT,-2.8,2.8);
  const heading=wrap(s.heading+yawRate*DT);
  return {x:s.x+velocityX*DT,z:s.z+velocityZ*DT, velocityX,velocityZ,heading,angle,yawRate,rpm,throttle,boost,ax,ay,gear,shift,mode:modeName,wheels,distance:s.distance+Math.hypot(velocityX,velocityZ)*DT,brake:pedal};
}
