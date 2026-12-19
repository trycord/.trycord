export const LAB_GRID=7;
export const LAB_CORE=24;
export type ModuleKind='core'|'frame'|'wheel'|'hover'|'cell';
export const modules={
  core:{label:'Core',mass:8,color:'#ff975f'},
  frame:{label:'Frame',mass:3,color:'#798a9d'},
  wheel:{label:'Wheel',mass:4,color:'#2a3545'},
  hover:{label:'Hover pod',mass:3,color:'#45b6c3'},
  cell:{label:'Energy cell',mass:4,color:'#ba9be9'},
} as const;
export type Build=(ModuleKind|null)[];
export function newBuild():Build{
  const grid:Build=Array(LAB_GRID**2).fill(null);grid[LAB_CORE]='core';return grid;
}
function neighbors(index:number){
  const x=index%LAB_GRID;
  return [x>0?index-1:-1,x<LAB_GRID-1?index+1:-1,index-LAB_GRID,index+LAB_GRID];
}
export function moveBuildCursor(index:number,direction:'arrowup'|'arrowdown'|'arrowleft'|'arrowright'){
  const dx=direction==='arrowleft'?-1:direction==='arrowright'?1:0;
  const dy=direction==='arrowup'?-1:direction==='arrowdown'?1:0;
  const x=index%LAB_GRID,y=Math.floor(index/LAB_GRID);
  for(let step=1;step<=2;step++){
    const a=x+dx*step,b=y+dy*step;
    if(a<0||b<0||a>=LAB_GRID||b>=LAB_GRID)break;
    const candidate=b*LAB_GRID+a;
    if(candidate!==LAB_CORE)return candidate;
  }
  return index;
}
export function editBuild(grid:Build,index:number,kind:Exclude<ModuleKind,'core'>|null,mirror=false):Build|null{
  if(grid.length!==LAB_GRID**2||!Number.isInteger(index)||index<0||index>=grid.length||index===LAB_CORE)return null;
  if(kind!==null&&(!Object.hasOwn(modules,kind)||String(kind)==='core'))return null;
  const next=grid.slice();next[index]=kind;
  if(mirror){
    const row=Math.floor(index/LAB_GRID),other=row*LAB_GRID+(LAB_GRID-1-index%LAB_GRID);
    next[other]=kind;
  }
  const reached=new Set<number>(),queue=[LAB_CORE];
  while(queue.length){
    const point=queue.pop()!;
    if(reached.has(point))continue;
    reached.add(point);
    for(const n of neighbors(point))if(next[n]&&!reached.has(n))queue.push(n);
  }
  return grid[LAB_CORE]==='core'&&reached.size===next.filter(Boolean).length?next:null;
}
export function inspectBuild(grid:Build){
  const wheels=grid.filter(x=>x==='wheel').length,hover=grid.filter(x=>x==='hover').length,cells=grid.filter(x=>x==='cell').length;
  const mass=grid.reduce((a,x)=>a+(x?modules[x].mass:0),0),draw=wheels+hover*2,power=2+cells*2;
  const radius=grid.reduce((a,kind,index)=>kind?Math.max(a,Math.hypot(index%LAB_GRID-3,Math.floor(index/LAB_GRID)-3)*4.7+3):a,8);
  const ready=wheels+hover>=2&&draw<=power;
  const h=(hover/(wheels+hover||1));
  return {wheels,hover,mass,radius,draw,power,ready,
    maxSpeed:(145+55*h)*Math.min(1,21/mass),
    acceleration:(225+25*h)*Math.min(1,21/mass),grip:9-6*h,steer:2.1-.48*h};
}
export const labBounds={w:720,h:400};
export const labObstacles=[{x:270,y:91,w:93,h:53},{x:368,y:231,w:112,h:70},{x:160,y:260,w:69,h:37}];
export const labMarkers=[{x:195,y:200},{x:410,y:143},{x:565,y:287},{x:581,y:98}];
export type LabState={x:number;y:number;vx:number;vy:number;angle:number;seconds:number;next:number;bumped:boolean};
export const newLab=():LabState=>({x:75,y:200,vx:0,vy:0,angle:0,seconds:40,next:0,bumped:false});
export function stepLab(s:LabState,build:ReturnType<typeof inspectBuild>,input:{throttle:number;turn:number},seconds:number):LabState{
  if(!build.ready||s.seconds<=0||s.next>=labMarkers.length||!Number.isFinite(seconds)||seconds<=0)return s;
  const dt=Math.min(.05,seconds);
  const angle=s.angle+input.turn*build.steer*dt;
  const ax=Math.cos(angle),ay=Math.sin(angle);
  const forward=s.vx*ax+s.vy*ay;
  const lateralX=s.vx-ax*forward,lateralY=s.vy-ay*forward;
  const traction=Math.exp(-build.grip*dt),speed=Math.max(-build.maxSpeed*.48,Math.min(build.maxSpeed,
    (forward+input.throttle*build.acceleration*dt)*Math.exp(-(input.throttle ? .65 : 2.5)*dt)));
  const vx=ax*speed+lateralX*traction,vy=ay*speed+lateralY*traction;
  const x=s.x+vx*dt,y=s.y+vy*dt,r=build.radius;
  const blocked=x<r||y<r||x>labBounds.w-r||y>labBounds.h-r||labObstacles.some(o=>x>o.x-r&&x<o.x+o.w+r&&y>o.y-r&&y<o.y+o.h+r);
  const marker=labMarkers[s.next]!;
  return {...s,angle,x:blocked?s.x:x,y:blocked?s.y:y,vx:blocked?0:vx,vy:blocked?0:vy,seconds:Math.max(0,s.seconds-dt),
    next:!blocked&&Math.hypot(x-marker.x,y-marker.y)<24?s.next+1:s.next,bumped:blocked};
}
