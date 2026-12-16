const assert=require('node:assert/strict');
const {test}=require('node:test');
const deps=Promise.all([
 import('../../src/services/activities/physics/vehicle.mjs'),
 import('../../src/services/activities/velocity/chameleon.mjs'),
 import('../../src/services/activities/velocity/race.mjs'),
]);
test('reference AWD setup approaches the fictional straight-line targets from wheel force',async()=>{
 const [{createVehicleState,stepVehicle,engineTorque,VEHICLE_HZ,vehicleSurfaces},{CHAMELEON:v}]=await deps;
 assert.equal(v.gearRatios.length,8);
 assert.equal(engineTorque(v,3200),240);
 function run(surface,mode,seconds){
   let s=createVehicleState(v,0,mode),t60,t100;
   for(let i=1;i<=seconds*VEHICLE_HZ;i++){
      s=stepVehicle(s,v,{throttle:1},surface);
      const k=Math.hypot(s.velocityX,s.velocityZ)*3.6;
      if(k>=60&&!t60)t60=i/VEHICLE_HZ;
      if(k>=100&&!t100)t100=i/VEHICLE_HZ;
   }
   return {t60,t100,kph:Math.hypot(s.velocityX,s.velocityZ)*3.6};
 }
 const dry=run(vehicleSurfaces.dry,'sport',150);
 const wet=run(vehicleSurfaces.wet,'sport',12);
 const comfort=run(vehicleSurfaces.dry,'comfort',12);
 const eco=run(vehicleSurfaces.dry,'eco',9);
 const grass=run(vehicleSurfaces.grass,'sport',12);
 assert.ok(dry.t60>=3&&dry.t60<=3.55,dry.t60);
 assert.ok(dry.t100>=7&&dry.t100<=8,dry.t100);
 assert.ok(dry.kph>=222&&dry.kph<=228,dry.kph);
 assert.ok(wet.t100>=dry.t100&&wet.t100<8);
 assert.ok(eco.t60>comfort.t60&&comfort.t60>dry.t60);
 assert.ok(grass.t60>wet.t60+1);
});
test('loads transfer rearward under power and to outer wheels while cornering',async()=>{
 const [{createVehicleState,stepVehicle},{CHAMELEON:v}]=await deps;
 const rest=createVehicleState(v,0,'sport');
 let s=rest;
 for(let i=0;i<420;i++)s=stepVehicle(s,v,{throttle:1});
 assert.ok(s.wheels[0].load<rest.wheels[0].load);
 assert.ok(s.wheels[2].load>rest.wheels[2].load);
 const before=s.heading;
 for(let i=0;i<85;i++)s=stepVehicle(s,v,{steer:.38,throttle:.34});
 assert.ok(s.heading>before+.04);
 assert.ok(s.wheels[0].load>s.wheels[1].load);
 assert.ok(s.wheels[2].load>s.wheels[3].load);
 assert.ok(s.wheels.every(w=>Number.isFinite(w.load)&&Math.abs(w.deflection)<=v.travel));
 for(let i=0;i<900;i++)s=stepVehicle(s,v,{brake:1});
 assert.ok(Math.hypot(s.velocityX,s.velocityZ)<.01);
 assert.deepEqual(rest.wheels.map(w=>w.deflection),[0,0,0,0]);
});
test('split surface produces independent grip and asymmetric yaw',async()=>{
 const [{createVehicleState,stepVehicle,vehicleSurfaces:surfaces},{CHAMELEON:v}]=await deps;
 let s=createVehicleState(v,0,'sport');
 for(let i=0;i<126;i++)s=stepVehicle(s,v,{throttle:1},[surfaces.grass,surfaces.dry,surfaces.grass,surfaces.dry]);
 assert.ok(Math.abs(s.yawRate)>.005);
 assert.notEqual(s.wheels[0].longitudinalUtilization,s.wheels[1].longitudinalUtilization);
});
for(const track of ['meridian-loop','breakwater-run'])test('reference car passes every race gate without recovery on '+track,async()=>{
 const [,,{createRace,projectRace,advanceRace}]=await deps;
 let s=createRace({car:'chameleon',driveMode:'sport',track,laps:1,rivals:3});
 for(let i=0;i<2000&&s.cars[0].finishTick===null;i++){
   const v=projectRace(s),car=v.standings.find(d=>!d.ai),g=v.track.gates[car.nextGate], after=v.track.gates[(car.nextGate+1)%v.track.gates.length];
   const dist=Math.hypot(g.x-car.x,g.z-car.z),bias=dist<10000?.12:0;
   const targetHeading=Math.atan2(g.z-car.z+(after.z-g.z)*bias,g.x-car.x+(after.x-g.x)*bias);
   const delta=targetHeading-car.vehicle.heading;
   const diff=Math.atan2(Math.sin(delta),Math.cos(delta)),target=dist<16000?8000:dist<24500?14000:21000;
   const r=advanceRace(s,{throttle:car.speedMmPerSecond<target?100:6,brake:car.speedMmPerSecond>target+1200?74:0,steer:Math.round(Math.max(-100,Math.min(100,diff*290)))});
   assert.equal(r.ok,true);
   s=r.state;
 }
 assert.equal(s.cars[0].laps,1);assert.equal(s.cars[0].recoveries,0);
 const standing=projectRace(s).standings.find(d=>!d.ai);
 standing.vehicle.wheels[0].deflection=82;
 assert.notEqual(s.cars[0].vehicle.wheels[0].deflection,82);
});
