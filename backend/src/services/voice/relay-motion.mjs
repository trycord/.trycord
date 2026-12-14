export const pitchLimit = 1.15;
export const eyeHeight = 62;

export function makeBody(x, y) {
  return { x, y, lift: 0, vx: 0, vy: 0, vz: 0 };
}

// Floor coordinates are in arena units; lift is vertical. The small fixed
// maximum step keeps wall contact and jumps consistent when frames arrive late.
export function terrainHeight(relief, x, y) {
  if (!relief || x < relief.x || x > relief.x + relief.w || y < relief.y || y > relief.y + relief.h) return 0;
  return relief.rise * Math.min(1, (x-relief.x)/relief.run, (relief.x+relief.w-x)/relief.run);
}

// Clip a sightline to the relief footprint, then test each linear slope or deck segment.
export function terrainOccludes(relief, a, b) {
  if (!relief) return false;
  let lo=0, hi=1;
  for (const [start,delta,min,max] of [[a.x,b.x-a.x,relief.x,relief.x+relief.w],[a.y,b.y-a.y,relief.y,relief.y+relief.h]]) {
    if (!delta) { if (start<min || start>max) return false; continue; }
    lo=Math.max(lo,Math.min((min-start)/delta,(max-start)/delta));
    hi=Math.min(hi,Math.max((min-start)/delta,(max-start)/delta));
    if(lo>hi)return false;
  }
  const dx=b.x-a.x, dy=b.y-a.y;
  const samples=[lo,hi];
  if(dx)for(const edge of [relief.x+relief.run,relief.x+relief.w-relief.run]){
    const t=(edge-a.x)/dx;
    if(t>lo&&t<hi)samples.push(t);
  }
  return samples.some(t=>{
    const x=Math.min(relief.x+relief.w,Math.max(relief.x,a.x+dx*t));
    const y=Math.min(relief.y+relief.h,Math.max(relief.y,a.y+dy*t));
    return a.z+(b.z-a.z)*t<=terrainHeight(relief,x,y);
  });
}
export function moveBody(body, seconds, x, y, jump, open, relief) {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const span = Math.min(seconds, .15);
  const steps = Math.ceil(span / (1 / 120));
  const dt = span / steps;
  const intent = Math.hypot(x,y);
  const mag = Math.max(1,intent);
  for (let i = 0; i < steps; i++) {
    const floorBefore=terrainHeight(relief,body.x,body.y);
    const grounded=body.lift<=floorBefore+1e-6&&body.vz<=0;
    if (i === 0 && jump && grounded) body.vz = 155;
    const airborne = !grounded || body.vz > 0;
    const acceleration = airborne ? (intent > 0 ? 2.4 : 0) : 15;
    const drag = airborne ? .45 : intent > 0 ? 1 : 17;
    const blend = 1 - Math.exp(-acceleration * dt);
    const decay = Math.exp(-drag * dt);
    body.vx = (body.vx * (1-blend) + x/mag * 176 * blend) * decay;
    body.vy = (body.vy * (1-blend) + y/mag * 176 * blend) * decay;
    const nx = body.x + body.vx * dt, ny = body.y + body.vy * dt;
    const reachable=(sx,sy)=>open(sx,sy)&&terrainHeight(relief,sx,sy)<=body.lift+(grounded?1.2:1e-6);
    if (reachable(nx, body.y)) body.x = nx;
    else body.vx = 0;
    if (reachable(body.x, ny)) body.y = ny;
    else body.vy = 0;
    const floor=terrainHeight(relief,body.x,body.y);
    if (!airborne && floor>=floorBefore-1.2) {
      body.lift=floor;
      body.vz=0;
    } else {
      body.vz-=450*dt;
      body.lift=Math.max(floor,body.lift+body.vz*dt);
      if(body.lift===floor)body.vz=0;
    }
  }
}

export function sight(yaw, pitch) {
  const horizontal = Math.cos(pitch);
  return [Math.cos(yaw)*horizontal, Math.sin(yaw)*horizontal, Math.sin(pitch)];
}
