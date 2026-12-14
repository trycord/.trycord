import { eyeHeight, makeBody, moveBody, pitchLimit, sight, type Body } from '../../../../backend/src/services/voice/relay-motion.mjs';
export { eyeHeight, pitchLimit };
import type { RelayQuality } from './RelayGraphics';
import { defaultRelayMap, relayMap, type Arena } from './relayMaps';
export type { Arena } from './relayMaps';
import { detailedOperative, drawTagger, operative, type Face, type Tagger, type Vec } from './relayModels';
export type { Vec } from './relayModels';
type Box = { x: number; z: number; w: number; d: number; h: number };
type Target = Vec & { hit: boolean; frost?: boolean; modelYaw?: number; gait?:number };
export type State = { player: Vec; yaw: number; targets: Target[]; remaining: number; state: 'ready' | 'playing' | 'ended'; pulse: number; arena?: Arena; pitch?: number; body?: Body; tagger?:Tagger; frost?:boolean; hideTagger?:boolean; quality?:RelayQuality; hideMinimap?:boolean; suppressFlash?:boolean };
export const ROUND_SECONDS = 45;
export const DRONE_RADIUS = .43;
export const arenaScale = .025;
export function newRound(mapId?: string, enhanced=false): State {
  const arena = relayMap(mapId);
  return { arena, pitch:0, body:enhanced?makeBody(54,arena.height/2):undefined, player:{x:54*arenaScale,y:1.55,z:arena.height*arenaScale/2}, yaw:Math.PI/2,
    targets:arena.drones.map(([x,z])=>({x:x!*arenaScale,y:1.55,z:z!*arenaScale,hit:false})),
    remaining:ROUND_SECONDS,state:'ready',pulse:0 };
}
function solid(arena: Arena, x:number,z:number,margin:number) {
  x/=arenaScale; z/=arenaScale; margin/=arenaScale;
  return x<margin || z<margin || x>arena.width-margin || z>arena.height-margin ||
    arena.walls.some(r=>x>r.x-margin && x<r.x+r.w+margin && z>r.y-margin && z<r.y+r.h+margin);
}
export function step(state: State, seconds: number, forward: number, side: number, turn: number, tilt=0, jump=false) {
  if (state.state !== 'playing') return;
  const dt = Math.min(.08, Math.max(0, seconds));
  state.remaining = Math.max(0, state.remaining-dt);
  state.pulse = Math.max(0,state.pulse-dt);
  if (!state.remaining) { state.state='ended'; return; }
  state.yaw = (state.yaw+turn+Math.PI*2)%(Math.PI*2);
  if(state.body){
    state.pitch=Math.max(-pitchLimit,Math.min(pitchLimit,(state.pitch??0)+tilt));
    const a=Math.sin(state.yaw), b=Math.cos(state.yaw);
    moveBody(state.body,dt,a*forward+b*side,b*forward-a*side,jump,
      (x,z)=>!solid(state.arena??defaultRelayMap,x*arenaScale,z*arenaScale,.29));
    state.player.x=state.body.x*arenaScale;
    state.player.z=state.body.y*arenaScale;
    state.player.y=(eyeHeight+state.body.lift)*arenaScale;
    return;
  }
  const a=Math.sin(state.yaw), b=Math.cos(state.yaw), speed=3.55*dt/Math.max(1,Math.hypot(forward,side));
  const dx=(a*forward+b*side)*speed,dz=(b*forward-a*side)*speed;
  if (!solid(state.arena??defaultRelayMap,state.player.x+dx,state.player.z,.29)) state.player.x+=dx;
  if (!solid(state.arena??defaultRelayMap,state.player.x,state.player.z+dz,.29)) state.player.z+=dz;
}
export function fire(state: State) {
  if (state.state!=='playing'|| state.pulse>0) return false;
  state.pulse=.19;
  const [sx,cz,up]=sight(Math.PI/2-state.yaw,state.pitch??0);
  const aligned = state.targets.filter(t=>!t.hit).map(target=>{
    const dx=target.x-state.player.x,dz=target.z-state.player.z;
    const dy=target.y-state.player.y;
    const depth=dx*sx+dz*cz+dy*up;
    return {target,depth,cross:Math.sqrt(Math.max(0,dx*dx+dz*dz+dy*dy-depth*depth))};
  }).filter(c=>c.depth>0 && c.cross<DRONE_RADIUS).sort((a,b)=>a.depth-b.depth)[0];
  if (!aligned) return false;
  for(let t=.08;t<aligned.depth-DRONE_RADIUS;t+=.08) {
    if (state.player.y+up*t<2.55 && solid(state.arena??defaultRelayMap,state.player.x+sx*t,state.player.z+cz*t,0)) return false;
  }
  aligned.target.hit=true;
  if (state.targets.every(t=>t.hit)) state.state='ended';
  return true;
}

const p=(x:number,y:number,z:number):Vec=>({x,y,z});
function block(b:Box, accent:string, surface:string):Face[] {
  const x=b.x-b.w/2,z=b.z-b.d/2,X=b.x+b.w/2,Z=b.z+b.d/2,h=b.h;
  const corners=[p(x,0,z),p(X,0,z),p(X,0,Z),p(x,0,Z)];
  const normals=[p(0,0,-1),p(1,0,0),p(0,0,1),p(-1,0,0)];
  const faces:Face[]=[];
  corners.forEach((start,i)=>{
    const end=corners[(i+1)%4]!, normal=normals[i]!;
    const length=Math.hypot(end.x-start.x,end.z-start.z);
    const line=(u:number,y:number)=>p(start.x+(end.x-start.x)*u,y,start.z+(end.z-start.z)*u);
    const count=Math.ceil(length/1.5);
    for(let n=0;n<count;n++){
      const lo=n/count,hi=(n+1)/count, gap=Math.min((hi-lo)/5,.035/length);
      const quad=(u:number,v:number,low:number,high:number,color:string):Face=>({points:[line(u,low),line(v,low),line(v,high),line(u,high)],color});
      const color=n%2===0 ? surface : '#353c46';
      const face=quad(lo,hi,0,h,color);
      face.normal=normal;
      face.details=[
        quad(lo,hi,0,.15,'#20272f'),
        quad(lo,lo+gap,.15,h,'#222630'),
        quad(lo,hi,h-.14,h,'#8a949c'),
        quad(lo+gap,hi-gap,.26,.31,accent),
      ];
      if(n%3===0) face.details.push(quad(lo+gap,Math.min(hi-gap,lo+.21/length),.37,Math.min(h-.25,2.1),accent));
      faces.push(face);
    }
  });
  faces.push({points:[p(x,h,z),p(X,h,z),p(X,h,Z),p(x,h,Z)],normal:p(0,1,0),color:'#89939b'});
  return faces;
}
function drone(t: Target,detailed:boolean):Face[] {
  if (t.hit) return [];
  const {x,y,z}=t,r=DRONE_RADIUS;
  if(t.modelYaw!==undefined)return (detailed?detailedOperative:operative)(x,y-1.55,z,t.modelYaw,!!t.frost,t.gait??0);
  const corners=[p(x-r,y,z),p(x,y,z-r),p(x+r,y,z),p(x,y,z+r)];
  return corners.flatMap((a,i)=>{
    const b=corners[(i+1)%4]!;
    return [{points:[a,b,p(x,y+r,z)],color:t.frost?(i%2?'#77b9ee':'#ace4ff'):(i%2?'#ff8b49':'#ffce87')},
      {points:[b,a,p(x,y-r,z)],color:t.frost?(i%2?'#325b9d':'#487cae'):(i%2?'#a44729':'#c95f2d')}];
  });
}
function clip(points: Vec[]) {
  const out:Vec[]=[]; const near=.14;
  for(let i=0;i<points.length;i++){
    const a=points[i]!,b=points[(i+1)%points.length]!;
    if(a.z>=near) out.push(a);
    if((a.z>=near)!==(b.z>=near)){
      const t=(near-a.z)/(b.z-a.z);
      out.push(p(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,near));
    }
  }
  return out;
}
export function arenaScene(arena: Arena): Face[] {
  const scale=arenaScale,w=arena.width*scale,d=arena.height*scale;
  const accent=arena.accent??'#fa8b4e', surface=arena.surface??'#535963';
  const walls: Box[]=[
    {x:w/2,z:-.2,w,d:.4,h:3.2},{x:w/2,z:d+.2,w,d:.4,h:3.2},
    {x:-.2,z:d/2,w:.4,d,h:3.2},{x:w+.2,z:d/2,w:.4,d,h:3.2},
    ...arena.walls.map(r=>({x:(r.x+r.w/2)*scale,z:(r.y+r.h/2)*scale,w:r.w*scale,d:r.h*scale,h:2.55})),
  ];
  const faces=walls.flatMap(b=>block(b,accent,surface));
  const tile=.9;
  for(let z=0,j=0;z<d;z+=tile,j++) for(let x=0,i=0;x<w;x+=tile,i++) {
    const edge=i===0||j===0||x+tile>=w||z+tile>=d;
    const color=edge?(i+j)%3===0?'#a3704b':'#30323a':(i+j)%2?'#444951':'#3e434b';
    faces.push({points:[p(x,0,z),p(Math.min(w,x+tile-.013),0,z),p(Math.min(w,x+tile-.013),0,Math.min(d,z+tile-.013)),p(x,0,Math.min(d,z+tile-.013))],color});
  }
  return faces;
}
function minimap(ctx:CanvasRenderingContext2D, state:State, arena:Arena, width:number) {
  const w=Math.round(width*.18),h=w*arena.height/arena.width,s=w/arena.width,x=width-w-width*.025,y=width*.025;
  ctx.fillStyle='#11151ee8';ctx.fillRect(x-4,y-4,w+8,h+8);
  ctx.strokeStyle='#888d9b';ctx.strokeRect(x,y,w,h);
  ctx.fillStyle='#9ca5af';
  for(const r of arena.walls) ctx.fillRect(x+r.x*s,y+r.y*s,r.w*s,r.h*s);
  const a=x+state.player.x/arenaScale*s,b=y+state.player.z/arenaScale*s;
  ctx.fillStyle='#ffe2ad';ctx.beginPath();ctx.arc(a,b,2.8,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#ffe2ad';ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(a+Math.sin(state.yaw)*8,b+Math.cos(state.yaw)*8);ctx.stroke();
}
export function render(ctx: CanvasRenderingContext2D, state: State, width: number, height: number, scene: Face[]=arenaScene(state.arena??defaultRelayMap)) {
  const player=state.player,c=Math.cos(state.yaw),s=Math.sin(state.yaw);
  const sky=ctx.createLinearGradient(0,0,0,height*.68);
  sky.addColorStop(0,'#181e2c');sky.addColorStop(1,'#515461');
  ctx.fillStyle=sky;ctx.fillRect(0,0,width,height);
  const cp=Math.cos(state.pitch??0), sp=Math.sin(state.pitch??0);
  const toCamera=(v:Vec)=>{
    const x=v.x-player.x,z=v.z-player.z,y=v.y-player.y,d=x*s+z*c;
    return p(x*c-z*s,y*cp-d*sp,d*cp+y*sp);
  };
  const meshes=state.targets.flatMap(target=>{
    const dx=target.x-player.x,dz=target.z-player.z;
    if((dx*s+dz*c)*cp+(target.y-player.y)*sp<-.85)return [];
    return drone(target,state.quality==='balanced'&&dx*dx+dz*dz<81);
  });
  const seen=[...scene,...meshes].flatMap(({points,color,normal,details})=>{
    const a=points[0]!;
    if(normal&&(player.x-a.x)*normal.x+(player.y-a.y)*normal.y+(player.z-a.z)*normal.z<=0) return [];
    const view=clip(points.map(toCamera));
    if(view.length<3) return [];
    return [{view,color,details,depth:view.reduce((sum,v)=>sum+v.z,0)/view.length}];
  }).sort((a,b)=>b.depth-a.depth);
  const focal=width*.66;
  const polygon=(view:Vec[],color:string)=>{
    if(view.length<3)return;
    ctx.beginPath();
    view.forEach((v,i)=>{const a=width/2+v.x/v.z*focal,b=height*.46-v.y/v.z*focal;
      if(i) ctx.lineTo(a,b);else ctx.moveTo(a,b);});
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
  };
  for(const {view,color,depth,details} of seen){
    polygon(view,color);
    if(details) for(const detail of details) polygon(clip(detail.points.map(toCamera)),detail.color);
    polygon(view,'rgba(15,21,32,'+Math.min(.46,Math.max(0,(depth-2)*.027))+')');
  }
  const x=width*.5,y=height*.46;
  ctx.lineWidth=1;ctx.strokeStyle='#ffddb7';ctx.beginPath();
  ctx.moveTo(x-6,y);ctx.lineTo(x-2,y);ctx.moveTo(x+2,y);ctx.lineTo(x+6,y);
  ctx.moveTo(x,y-6);ctx.lineTo(x,y-2);ctx.moveTo(x,y+2);ctx.lineTo(x,y+6);ctx.stroke();
  if(state.pulse>.13&&!state.suppressFlash){
    ctx.fillStyle='rgba(255,136,68,.10)';ctx.fillRect(0,0,width,height);
  }
  if(!state.hideTagger)drawTagger(ctx,width,height,state.tagger??'carbine',state.suppressFlash?0:state.pulse,!!state.frost);
  if(!state.hideMinimap)minimap(ctx,state,state.arena??defaultRelayMap,width);
}
