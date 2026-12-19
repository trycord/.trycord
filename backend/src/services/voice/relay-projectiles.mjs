import { sight, terrainHeight } from './relay-motion.mjs';

export const RELAY_BOLT_SPEED = 480;
const WALL_HEIGHT = 102; // 2.55 world units at the shared 0.025 display scale.
const EPSILON = 1e-8;

export function relayBoltRadius(coneDegrees=36) {
  return Math.max(1, Math.min(6, 1.5 + (coneDegrees - 20) * .13));
}

export function createRelayBolt({ id, team, x, y, z, look, range, radius, damage, boltSpeed }) {
  const validSpeed=Number.isFinite(boltSpeed)&&boltSpeed>=100&&boltSpeed<=1200;
  const speed=validSpeed?boltSpeed:RELAY_BOLT_SPEED;
  const scale=speed/Math.hypot(...look);
  return { id, team, x, y, z, vx:look[0]*scale, vy:look[1]*scale, vz:look[2]*scale,
    remaining:range, radius:radius??relayBoltRadius(), ...(validSpeed?{speed}:{}), ...(Number.isFinite(damage)?{damage}:{}) };
}

// The intervals use the same normalized time for all collision candidates.
function slab(start, delta, min, max, interval) {
  if(Math.abs(delta)<EPSILON)return start>=min&&start<=max;
  const a=(min-start)/delta,b=(max-start)/delta;
  interval[0]=Math.max(interval[0],Math.min(a,b));
  interval[1]=Math.min(interval[1],Math.max(a,b));
  return interval[0]<=interval[1];
}

function floorContact(a,dx,dy,dz,relief,radius) {
  let first=a.z<=radius?0:dz<0?(radius-a.z)/dz:Infinity;
  if(!relief)return first;
  const {x,y,w,h,run}=relief;
  const interval=[0,1];
  if(!slab(a.x,dx,x,x+w,interval)||!slab(a.y,dy,y,y+h,interval))return first;
  const [lo,hi]=interval;
  const cuts=[lo,hi];
  if(Math.abs(dx)>=EPSILON)for(const edge of [x+run,x+w-run]){
    const f=(edge-a.x)/dx;
    if(f>lo&&f<hi)cuts.push(f);
  }
  cuts.sort((p,q)=>p-q);
  const height=f=>terrainHeight(relief,Math.max(x,Math.min(x+w,a.x+dx*f)),
    Math.max(y,Math.min(y+h,a.y+dy*f)));
  const gap=f=>a.z+dz*f-radius-height(f);
  for(let i=0;i<cuts.length-1;i++){
    const l=cuts[i],h=cuts[i+1],before=gap(l),after=gap(h);
    if(before<=0){first=Math.min(first,l);break;}
    if(after<=0){first=Math.min(first,l+(h-l)*before/(before-after));break;}
  }
  return first;
}

function sphereInterval(px,py,pz,dx,dy,dz,radius,interval) {
  const A=dx*dx+dy*dy+dz*dz;
  const B=px*dx+py*dy+pz*dz;
  const C=px*px+py*py+pz*pz-radius*radius;
  if(A<EPSILON)return C<=0;
  const det=B*B-A*C;
  if(det<0)return false;
  const root=Math.sqrt(det);
  interval[0]=Math.max(interval[0],(-B-root)/A);
  interval[1]=Math.min(interval[1],(-B+root)/A);
  return interval[0]<=interval[1];
}

function targetContact(a,dx,dy,dz,stepFraction,target,radius) {
  const start=target.from??target;
  const rx=dx-(target.x-start.x)*stepFraction,ry=dy-(target.y-start.y)*stepFraction,
    rz=dz-(target.z-start.z)*stepFraction;
  const px=a.x-start.x,py=a.y-start.y,pz=a.z-start.z;
  const interval=[0,1], combined=radius+target.radius;
  if(target.halfHeight!==undefined){
    const h=target.halfHeight+radius;
    return slab(pz,rz,-h,h,interval)&&sphereInterval(px,py,0,rx,ry,0,combined,interval)
      ? interval[0] : Infinity;
  }
  return sphereInterval(px,py,pz,rx,ry,rz,combined,interval)?interval[0]:Infinity;
}

// Camera-space lens position in Relay world units. The same transform is used
// in Practice, in the match simulation, and by the held/remote model artwork.
const LENS = Object.freeze({right:9,up:-9,forward:32});
export function relayBoltMuzzle(eye,yaw,pitch=0) {
  const [fx,fy,fz]=sight(yaw,pitch),[ux,uy,uz]=sight(yaw,pitch+Math.PI/2);
  return {x:eye.x+Math.sin(yaw)*LENS.right+fx*LENS.forward+ux*LENS.up,
    y:eye.y-Math.cos(yaw)*LENS.right+fy*LENS.forward+uy*LENS.up,
    z:eye.z+fz*LENS.forward+uz*LENS.up};
}
export function relayBoltScreenAnchor(width,height) {
  const focal=width*.66;
  return {x:width*.5+LENS.right/LENS.forward*focal,y:height*.46-LENS.up/LENS.forward*focal};
}

function coverContact(arena,bolt,dx,dy,dz,r){
  const bounds=[0,1];
  if(!slab(bolt.x,dx,r,arena.width-r,bounds)||!slab(bolt.y,dy,r,arena.height-r,bounds)||bounds[0]>0)return 0;
  let cover=bounds[1]<1?bounds[1]:Infinity;
  cover=Math.min(cover,floorContact(bolt,dx,dy,dz,arena.relief,r));
  for(const wall of arena.walls){
    const interval=[0,1];
    if(slab(bolt.x,dx,wall.x-r,wall.x+wall.w+r,interval)
      &&slab(bolt.y,dy,wall.y-r,wall.y+wall.h+r,interval)
      &&slab(bolt.z,dz,-r,WALL_HEIGHT+r,interval))cover=Math.min(cover,interval[0]);
  }
  return cover;
}

// Establish that there is actually room to bring the virtual lens forward.
// Do not skip solid geometry just because the camera can still see over it.
export function launchRelayBolt(arena,{id,team,eye,yaw,pitch=0,range,radius=relayBoltRadius(),damage,boltSpeed}) {
  const point=relayBoltMuzzle(eye,yaw,pitch);
  const x=point.x-eye.x,y=point.y-eye.y,z=point.z-eye.z;
  const contact=coverContact(arena,eye,x,y,z,radius);
  if(contact<=1)return {bolt:null,impact:{id,team,kind:'cover',x:eye.x+x*contact,y:eye.y+y*contact,z:eye.z+z*contact}};
  const [fx,fy,fz]=sight(yaw,pitch);
  // Converge smoothly with the reticle at the tool's modeled maximum range.
  const bolt=createRelayBolt({id,team,...point,look:[fx*range-x,fy*range-y,fz*range-z],range,radius,damage,boltSpeed});
  bolt.origin=point;
  return {bolt};
}

// Immediate, short game contact. Unlike a bolt this has no independent muzzle,
// flight object or delayed impact. Callers supply only eligible opponents.
export function resolveRelayMelee(arena,{id,team,eye,yaw,pitch=0,range,coneDegrees},targets) {
  const [vx,vy,vz]=sight(yaw,pitch);
  const minimum=Math.cos(coneDegrees*Math.PI/180);
  let nearest, nearestDistance=Infinity;
  for(const candidate of targets){
    const dx=candidate.x-eye.x,dy=candidate.y-eye.y,dz=candidate.z-eye.z;
    const distance=Math.hypot(dx,dy,dz);
    if(distance<=EPSILON||distance>range||vx*dx+vy*dy+vz*dz<distance*minimum)continue;
    if(distance>nearestDistance+EPSILON||nearest&&Math.abs(distance-nearestDistance)<=EPSILON&&candidate.id>=nearest.id)continue;
    // The target center itself must be visible; cover touching it wins.
    if(coverContact(arena,eye,dx,dy,dz,0)<=1)continue;
    nearest=candidate;
    nearestDistance=distance;
  }
  if(!nearest)return {};
  return {hitId:nearest.id,impact:{id,team,kind:'target',x:nearest.x,y:nearest.y,z:nearest.z}};
}

export function advanceRelayBolt(arena, bolt, seconds, targets) {
  if(!Number.isFinite(seconds)||seconds<=0)return {bolt};
  if(bolt.remaining<=0)return {bolt:null};
  const speed=bolt.speed??RELAY_BOLT_SPEED;
  const travel=Math.min(bolt.remaining,speed*seconds);
  const span=travel/speed, stepFraction=span/seconds;
  const dx=bolt.vx*span,dy=bolt.vy*span,dz=bolt.vz*span,r=bolt.radius;
  const cover=coverContact(arena,bolt,dx,dy,dz,r);
  let victim,first=Math.min(cover,1+EPSILON);
  for(const target of targets){
    const at=targetContact(bolt,dx,dy,dz,stepFraction,target,r);
    // Solid surfaces win ties so no tag crosses the cover boundary.
    if(at+EPSILON<first || (cover>1 && at===1 && first>1)){first=at;victim=target.id;}
  }
  const impact=(kind,t)=>({id:bolt.id,team:bolt.team,kind,x:bolt.x+dx*t,y:bolt.y+dy*t,z:bolt.z+dz*t});
  if(victim!==undefined)return {bolt:null,hitId:victim,impact:impact('target',first)};
  if(cover<=1)return {bolt:null,impact:impact('cover',cover)};
  if(travel+EPSILON>=bolt.remaining)return {bolt:null};
  return {bolt:{...bolt,x:bolt.x+dx,y:bolt.y+dy,z:bolt.z+dz,remaining:bolt.remaining-travel}};
}
