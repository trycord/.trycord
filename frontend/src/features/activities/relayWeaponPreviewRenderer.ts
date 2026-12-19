import { relayBoltScreenAnchor } from '../../../../backend/src/services/voice/relay-projectiles.mjs';
import type { Tagger } from './relayModels';
import { relayHeldScale, relayViewModelRig } from './relayViewModelRigs';
import { weaponMesh, type MeshFace } from './relayWeaponMeshes';

type Point=MeshFace['points'][number];
export type RelayWeaponView={yaw:number;pitch:number};
type Projected={points:{x:number;y:number}[];depth:number;color:string};
const p=(x:number,y:number,z:number):Point=>({x,y,z});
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
function project(mesh:readonly MeshFace[],view:RelayWeaponView,emitter?:Point) {
  const vertices=mesh.flatMap(face=>face.points);
  if(!vertices.length)return {faces:[],emitter:undefined};
  const radius=Math.max(.001,...vertices.map(v=>Math.hypot(v.x,v.y,v.z)));
  const yaw=Number.isFinite(view.yaw)?view.yaw:0;
  const pitch=Number.isFinite(view.pitch)?view.pitch:0;
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const toCamera=(v:Point)=>{
    const x=(v.x*cy+v.z*sy)/radius,z=(v.z*cy-v.x*sy)/radius,y=v.y/radius;
    return p(x,y*cp-z*sp,y*sp+z*cp);
  };
  const screen=({x,y,z}:Point)=>({x:x*3.4/(3.4+z),y:-y*3.4/(3.4+z)});
  const faces=mesh.filter(face=>face.points.length>=3).flatMap(face=>{
    const v=face.points.map(toCamera),a=v[0]!,b=v[1]!,c=v[2]!;
    const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    const normalSize=Math.max(.00001,Math.hypot(nx,ny,nz));
    if(nx*-a.x+ny*-a.y+nz*(-3.4-a.z)<=0)return [];
    const light=.78+Math.max(-.55,Math.min(.62,(-nx*.35+ny*.60-nz*.45)/normalSize))*.42;
    return [{points:v.map(screen),
      depth:v.reduce((sum,point)=>sum+point.z,0)/v.length,color:tint(face.color,light)}];
  }).sort((a,b)=>b.depth-a.depth);
  return {faces,emitter:emitter?screen(toCamera(emitter)):undefined};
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
  paint(ctx,project(weaponMesh(id,frost),view).faces,width*.50,height*.48,Math.min(width*.45,height*.72));
}

// Gameplay projects the same 3D mesh once per combination, then only
// translates/rolls its projected polygons for recoil and movement each frame.
const seenInGame=new Map<string,ReturnType<typeof project>>();
export function drawRelayWeaponFirstPerson(ctx:CanvasRenderingContext2D,id:Tagger,width:number,height:number,
  look:{x:number;y:number;roll:number},frost=false,recoil=0,anchoredLens=false) {
  const key=id+':'+frost;
  const rig=relayViewModelRig(id,frost,'fallback');
  let pose=seenInGame.get(key);
  if(!pose){pose=project(rig.mesh,rig.aim,rig.emitter);seenInGame.set(key,pose);}
  const unit=Math.min(height/300,width/245);
  let x=width*rig.centerX+(look.x+recoil*5)*unit,y=height*rig.centerY+(look.y+recoil*6)*unit;
  const size=relayHeldScale(width,height,rig.scale);
  const roll=rig.restRoll+look.roll;
  const {x:ex,y:ey}=pose.emitter??{x:0,y:0},c=Math.cos(roll),s=Math.sin(roll);
  const lensX=(ex*c-ey*s)*size,lensY=(ex*s+ey*c)*size;
  if(anchoredLens){
    const anchor=relayBoltScreenAnchor(width,height);
    x=anchor.x-lensX;y=anchor.y-lensY;
  }
  paint(ctx,pose.faces,x,y,size,roll);
  return {x:x+lensX,y:y+lensY};
}
