import type { Tagger } from './relayModels';
import { weaponMesh, type MeshFace } from './relayWeaponMeshes';

type Point=MeshFace['points'][number];
export type RelayWeaponView={yaw:number;pitch:number};
type Projected={points:{x:number;y:number}[];depth:number;color:string};
const p=(x:number,y:number,z:number):Point=>({x,y,z});
const shadowPalette=['#222b35','#374755','#50616e'];
const metalLights=new Map<string,string>();

function tint(color:string,light:number) {
  const level=Math.round(light*12);
  const key=color+':'+level;
  const cached=metalLights.get(key);if(cached)return cached;
  const raw=Number.parseInt(color.slice(1),16);
  if(color.length!==7||!Number.isFinite(raw))return color;
  const result='#'+[16,8,0].map(shift=>
    Math.min(255,Math.round(((raw>>shift)&255)*level/12)).toString(16).padStart(2,'0')).join('');
  if(metalLights.size>320)metalLights.clear();
  metalLights.set(key,result);return result;
}
function box(x:number,y:number,z:number,w:number,h:number,d:number,colors:string[]):MeshFace[]{
  const a=p(x,y,z),b=p(x+w,y,z),c=p(x+w,y,z+d),e=p(x,y,z+d);
  const A=p(x,y+h,z),B=p(x+w,y+h,z),C=p(x+w,y+h,z+d),E=p(x,y+h,z+d);
  return [
    {points:[a,b,c,e],color:colors[0]!},{points:[A,E,C,B],color:colors[2]!},
    {points:[a,A,B,b],color:colors[1]!},{points:[e,c,C,E],color:colors[1]!},
    {points:[a,e,E,A],color:colors[0]!},{points:[b,B,C,c],color:colors[1]!},
  ];
}
function withRobotGrip(mesh:readonly MeshFace[],frost:boolean):MeshFace[]{
  const vertices=mesh.flatMap(face=>face.points);
  if(!vertices.length)return [];
  const minX=Math.min(...vertices.map(v=>v.x)),maxX=Math.max(...vertices.map(v=>v.x));
  const minY=Math.min(...vertices.map(v=>v.y)),maxY=Math.max(...vertices.map(v=>v.y));
  const maxZ=Math.max(...vertices.map(v=>v.z));
  const body=maxX-minX,bottom=(minY+maxY)/2-(maxY-minY)*.31,depth=maxZ*.6;
  const accent=frost?'#81abb3':'#bfa17e';
  const arms:MeshFace[]=[];
  for(const [x,z,drop] of [[minX+body*.30,depth,body*.33],[minX+body*.63,depth*.7,body*.37]] as const){
    const y=bottom-drop;
    arms.push(...box(x-body*.038,y,z-body*.042,body*.09,drop*.76,body*.12,shadowPalette));
    arms.push(...box(x-body*.055,bottom-body*.145,z-body*.041,body*.12,body*.13,body*.105,['#292f34','#405058',accent]));
    for(let i=0;i<3;i++)arms.push(...box(x+body*(-.044+i*.034),bottom-body*.066,z+body*.057,body*.027,body*.089,body*.025,['#31404a','#54656e',accent]));
  }
  return [...mesh,...arms];
}
function project(mesh:readonly MeshFace[],view:RelayWeaponView):Projected[] {
  const vertices=mesh.flatMap(face=>face.points);
  if(!vertices.length)return [];
  const radius=Math.max(.001,...vertices.map(v=>Math.hypot(v.x,v.y,v.z)));
  const yaw=Number.isFinite(view.yaw)?view.yaw:0;
  const pitch=Number.isFinite(view.pitch)?view.pitch:0;
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const toCamera=(v:Point)=>{
    const x=(v.x*cy+v.z*sy)/radius,z=(v.z*cy-v.x*sy)/radius,y=v.y/radius;
    return p(x,y*cp-z*sp,y*sp+z*cp);
  };
  return mesh.filter(face=>face.points.length>=3).flatMap(face=>{
    const v=face.points.map(toCamera),a=v[0]!,b=v[1]!,c=v[2]!;
    const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    const normalSize=Math.max(.00001,Math.hypot(nx,ny,nz));
    if(nx*-a.x+ny*-a.y+nz*(-3.4-a.z)<=0)return [];
    const light=.78+Math.max(-.55,Math.min(.62,(-nx*.35+ny*.60-nz*.45)/normalSize))*.42;
    return [{points:v.map(({x,y,z})=>({x:x*3.4/(3.4+z),y:-y*3.4/(3.4+z)})),
      depth:v.reduce((sum,point)=>sum+point.z,0)/v.length,color:tint(face.color,light)}];
  }).sort((a,b)=>b.depth-a.depth);
}
function paint(ctx:CanvasRenderingContext2D,faces:Projected[],cx:number,cy:number,scale:number,roll=0) {
  const c=Math.cos(roll),s=Math.sin(roll);
  for(const face of faces){
    ctx.beginPath();
    for(let i=0;i<face.points.length;i++){
      const v=face.points[i]!,x=cx+(v.x*c-v.y*s)*scale,y=cy+(v.x*s+v.y*c)*scale;
      if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
    }
    ctx.closePath();ctx.fillStyle=face.color;ctx.fill();
  }
}

export function drawRelayWeaponPreview(ctx:CanvasRenderingContext2D,id:Tagger,width:number,height:number,view:RelayWeaponView,frost=false) {
  if(width<1||height<1)return;
  const dark=ctx.createRadialGradient(width*.51,height*.48,0,width*.51,height*.48,Math.max(width,height)*.58);
  dark.addColorStop(0,'#2d3742');dark.addColorStop(1,'#111821');
  ctx.fillStyle=dark;ctx.fillRect(0,0,width,height);
  ctx.strokeStyle='#63758232';ctx.lineWidth=1;
  for(let i=1;i<=3;i++){
    ctx.beginPath();ctx.ellipse(width*.5,height*.75,width*(.10+i*.078),height*(.022+i*.018),0,0,Math.PI*2);ctx.stroke();
  }
  paint(ctx,project(weaponMesh(id,frost),view),width*.50,height*.48,Math.min(width*.43,height*.56));
}

// Gameplay projects the same 3D mesh once per combination, then only
// translates/rolls its projected polygons for recoil and movement each frame.
const seenInGame=new Map<string,Projected[]>();
export function drawRelayWeaponFirstPerson(ctx:CanvasRenderingContext2D,id:Tagger,width:number,height:number,
  look:{x:number;y:number;roll:number},frost=false,recoil=0) {
  const key=id+':'+frost;
  let faces=seenInGame.get(key);
  if(!faces){faces=project(withRobotGrip(weaponMesh(id,frost),frost),{yaw:-1.92,pitch:-.39});seenInGame.set(key,faces);}
  const unit=Math.min(height/300,width/245);
  paint(ctx,faces,width*.75+(look.x+recoil*5)*unit,height*.84+(look.y+recoil*6)*unit,Math.min(width*.255,height*.31),look.roll);
}
