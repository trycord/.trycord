export type Vec = { x: number; y: number; z: number };
export type Box = { x: number; z: number; w: number; d: number; h: number; light?: boolean };
type Target = Vec & { hit: boolean; frost?: boolean };
export type State = { player: Vec; yaw: number; targets: Target[]; remaining: number; state: 'ready' | 'playing' | 'ended'; pulse: number };
export const ROUND_SECONDS = 45;
export const WALLS: readonly Box[] = [
  { x: -7.5, z: 8, w: 1, d: 18, h: 3.3 },
  { x: 7.5, z: 8, w: 1, d: 18, h: 3.3 },
  { x: 0, z: 16.7, w: 14, d: .6, h: 3.3, light: true },
  { x: 0, z: -.65, w: 14, d: .7, h: 3.1 },
  { x: -4.1, z: 5.2, w: 2, d: 2.2, h: 1.65 },
  { x: 4.1, z: 6.7, w: 2.3, d: 2.2, h: 1.65 },
  { x: -.6, z: 10.1, w: 2.1, d: 1.7, h: 2.45, light: true },
  { x: -4.4, z: 13.5, w: 1.5, d: 1.6, h: 1.9 },
  { x: 4.7, z: 13.1, w: 1.7, d: 1.9, h: 1.9 },
];
const DRONES = [
  { x: 0, y: 1.55, z: 7.5 }, { x: -3.2, y: 1.55, z: 9.0 }, { x: 3.3, y: 1.55, z: 10.7 },
  { x: -.4, y: 1.55, z: 14.4 }, { x: 5.6, y: 1.55, z: 15.1 },
];
export const DRONE_RADIUS = .43;
export function newRound(): State {
  return { player: { x: 0, y: 1.55, z: 2.5 }, yaw: 0, targets: DRONES.map(t => ({...t, hit:false})),
    remaining: ROUND_SECONDS, state:'ready', pulse:0 };
}
function solid(x: number,z: number, margin: number) {
  return WALLS.some(w => Math.abs(x-w.x)<w.w/2+margin && Math.abs(z-w.z)<w.d/2+margin);
}
export function step(state: State, seconds: number, forward: number, side: number, turn: number) {
  if (state.state !== 'playing') return;
  const dt = Math.min(.08, Math.max(0, seconds));
  state.remaining = Math.max(0, state.remaining-dt);
  state.pulse = Math.max(0,state.pulse-dt);
  if (!state.remaining) { state.state='ended'; return; }
  state.yaw = (state.yaw+turn+Math.PI*2)%(Math.PI*2);
  const a=Math.sin(state.yaw), b=Math.cos(state.yaw), speed=3.55*dt/Math.max(1,Math.hypot(forward,side));
  const dx=(a*forward+b*side)*speed,dz=(b*forward-a*side)*speed;
  if (!solid(state.player.x+dx,state.player.z,.29)) state.player.x+=dx;
  if (!solid(state.player.x,state.player.z+dz,.29)) state.player.z+=dz;
}
export function fire(state: State) {
  if (state.state!=='playing'|| state.pulse>0) return false;
  state.pulse=.19;
  const sx=Math.sin(state.yaw), cz=Math.cos(state.yaw);
  const aligned = state.targets.filter(t=>!t.hit).map(target=>{
    const dx=target.x-state.player.x,dz=target.z-state.player.z;
    return { target, depth: dx*sx+dz*cz, cross:Math.hypot(dx*cz-dz*sx,target.y-state.player.y) };
  }).filter(c=>c.depth>0 && c.cross<DRONE_RADIUS).sort((a,b)=>a.depth-b.depth)[0];
  if (!aligned) return false;
  for(let t=.08;t<aligned.depth-DRONE_RADIUS;t+=.08) {
    if (solid(state.player.x+sx*t,state.player.z+cz*t,0)) return false;
  }
  aligned.target.hit=true;
  if (state.targets.every(t=>t.hit)) state.state='ended';
  return true;
}

type Face = { points: Vec[]; color: string };
const p=(x:number,y:number,z:number):Vec=>({x,y,z});
const palette=['#39434d','#51525a','#272b36','#5c645f','#858585'];
function block(b:Box):Face[] {
  const x=b.x-b.w/2,z=b.z-b.d/2,X=b.x+b.w/2,Z=b.z+b.d/2,h=b.h;
  const sides=[
    [p(x,0,z),p(X,0,z),p(X,h,z),p(x,h,z)],
    [p(X,0,z),p(X,0,Z),p(X,h,Z),p(X,h,z)],
    [p(X,0,Z),p(x,0,Z),p(x,h,Z),p(X,h,Z)],
    [p(x,0,Z),p(x,0,z),p(x,h,z),p(x,h,Z)],
    [p(x,h,z),p(X,h,z),p(X,h,Z),p(x,h,Z)],
  ];
  return sides.flatMap((points,i)=>{
    const face={points,color:palette[i]!};
    if (!b.light||i!==0) return [face];
    return [face,{points:[p(x+.1,1.9,z-.012),p(X-.1,1.9,z-.012),p(X-.1,2,z-.012),p(x+.1,2,z-.012)],color:'#ff6a32'}];
  });
}
const room:Face[] = [...WALLS.flatMap(block),
  {points:[p(-7,3.3,0),p(7,3.3,0),p(7,3.3,16),p(-7,3.3,16)],color:'#24232c'}];
for(let z=0;z<16;z+=2) for(let x=-7;x<7;x+=2) room.push({
  points:[p(x,0,z),p(x+2,0,z),p(x+2,0,z+2),p(x,0,z+2)],
  color:((x+7+z)/2)%2 ? '#37353a':'#464248',
});
function drone(t: Target):Face[] {
  if (t.hit) return [];
  const {x,y,z}=t,r=DRONE_RADIUS;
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
export type Arena = { width: number; height: number; walls: Array<{ x:number; y:number; w:number; h:number }> };
export const arenaScale = .025;
export function arenaScene(arena: Arena): Face[] {
  const scale=arenaScale,w=arena.width*scale,d=arena.height*scale;
  const walls: Box[]=[
    {x:w/2,z:-.2,w,d:.4,h:3,light:true},{x:w/2,z:d+.2,w,d:.4,h:3,light:true},
    {x:-.2,z:d/2,w:.4,d,h:3},{x:w+.2,z:d/2,w:.4,d,h:3},
    ...arena.walls.map(r=>({x:(r.x+r.w/2)*scale,z:(r.y+r.h/2)*scale,w:r.w*scale,d:r.h*scale,h:2.55,light:true})),
  ];
  const faces=walls.flatMap(block);
  faces.push({points:[p(0,3,0),p(w,3,0),p(w,3,d),p(0,3,d)],color:'#1d2634'});
  for(let z=0;z<d;z+=2) for(let x=0;x<w;x+=2) faces.push({
    points:[p(x,0,z),p(Math.min(w,x+2),0,z),p(Math.min(w,x+2),0,Math.min(d,z+2)),p(x,0,Math.min(d,z+2))],
    color:((x+z)/2)%2?'#343642':'#464651',
  });
  return faces;
}
export function render(ctx: CanvasRenderingContext2D, state: State, width: number, height: number, scene: Face[]=room) {
  const player=state.player,c=Math.cos(state.yaw),s=Math.sin(state.yaw);
  ctx.fillStyle='#192036';ctx.fillRect(0,0,width,height);
  const seen=[...scene,...state.targets.flatMap(drone)].flatMap(({points,color})=>{
    const view=clip(points.map(v=>{const x=v.x-player.x,z=v.z-player.z;return p(x*c-z*s,v.y-player.y,x*s+z*c);}));
    if(view.length<3) return [];
    return [{view,color,depth:view.reduce((sum,v)=>sum+v.z,0)/view.length}];
  }).sort((a,b)=>b.depth-a.depth);
  const focal=width*.69;
  for(const {view,color,depth} of seen){
    ctx.beginPath();
    view.forEach((v,i)=>{const a=width/2+v.x/v.z*focal,b=height/2-v.y/v.z*focal;
      if(i) ctx.lineTo(a,b);else ctx.moveTo(a,b);});
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
    ctx.fillStyle='rgba(16,19,32,'+Math.min(.5,Math.max(0,(depth-2)*.025))+')';ctx.fill();
  }
  const x=width*.5,y=height*.5;
  ctx.lineWidth=1;ctx.strokeStyle='#ffddb7';ctx.beginPath();
  ctx.moveTo(x-6,y);ctx.lineTo(x-2,y);ctx.moveTo(x+2,y);ctx.lineTo(x+6,y);
  ctx.moveTo(x,y-6);ctx.lineTo(x,y-2);ctx.moveTo(x,y+2);ctx.lineTo(x,y+6);ctx.stroke();
  if(state.pulse>.13){
    ctx.fillStyle='rgba(255,136,68,.10)';ctx.fillRect(0,0,width,height);
    ctx.strokeStyle='#ffe3ba';ctx.beginPath();ctx.moveTo(width*.78,height);ctx.lineTo(x,y);ctx.stroke();
  }
}
