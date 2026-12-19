import { relayAndroidSurface } from './relayAndroidSurface';
import { relayBoltMuzzle } from '../../../../backend/src/services/voice/relay-projectiles.mjs';
import type { SceneFace as Face, ScenePoint as Vec } from './clientSceneTypes';
import { neutralRelayPose, type RelayPose } from './relayLocomotion';
import { drawRelayWeaponFirstPerson } from './relayWeaponPreviewRenderer';
import { relayEmitterPoint, weaponMesh } from './relayWeaponMeshes';
import { relayLoopNormals } from './relaySmoothSurface';

export type { SceneFace as Face, ScenePoint as Vec } from './clientSceneTypes';
export const taggerName = {
  carbine:'Cinder relay', sidearm:'Flint puck', compact:'Drift loop',
  bullpup:'Arc cradle', scout:'Beacon prism',
  'arc-pistol':'Arc S-9', 'ion-pistol':'Ion Mk. II', 'arc-blade':'Rift Cleaver',
  'coil-lmg':'Coil LM-4', 'forge-hmg':'Forge H-12',
} as const;
export type Tagger = keyof typeof taggerName;

const point=(x:number,y:number,z:number):Vec=>({x,y,z});
const teams={
  ember:{base:'#634b43',bright:'#a77056',visor:'#ffe2a0'},
  frost:{base:'#405566',bright:'#688da5',visor:'#c9f9ff'},
};
// Sealed android helmet. Ember has a broad charcoal dome and Frost a pale,
// faceted ridgeline. Their visor forms are readable without the team color.
function operatorHead(position:(x:number,y:number,z:number)=>Vec,frost:boolean,detail:boolean):Face[] {
  const tones=frost?['#647d85','#a1b4bb','#d8e1de']:['#25292e','#3f474b','#585a56'];
  const rim=frost?'#405964':'#714134';
  const rings=[
    [1.435,.053,.058,.018], [1.470,.077,.081,.013], [1.512,.095,.102,.004],
    [1.556,.103,.112,0], [1.604,.107,.116,-.005], [1.654,.104,.104,-.010],
    [1.687,frost?.088:.071,.082,-.012], [1.708,frost?.054:.027,.040,-.012]
  ] as const;
  const count=detail?20:8;
  const loops=rings.map(([y,w,d,z])=>Array.from({length:count},(_,i)=>{
    const a=2*Math.PI*i/count;
    return position(Math.sin(a)*w,y,z+Math.cos(a)*d);
  }));
  const out:Face[]=[];
  const smooth=detail?relayLoopNormals(loops):null;
  for(let r=1;r<loops.length;r++)for(let i=0;i<count;i++){
    const j=(i+1)%count,back=i/count>.24&&i/count<.76;
    const color=r===5?rim:detail?tones[1]!:back?tones[0]!:tones[1]!;
    out.push({points:[loops[r-1]![i]!,loops[r-1]![j]!,loops[r]![j]!,loops[r]![i]!],color,
      vertexNormals:smooth?[smooth[r-1]![i]!,smooth[r-1]![j]!,smooth[r]![j]!,smooth[r]![i]!]:undefined});
  }
  out.push({points:loops.at(-1)!,color:tones[1]!});
  const plate=(color:string,points:readonly (readonly [number,number,number])[])=>out.push({color,points:points.map(p=>position(...p))});
  const sill=frost?1.535:1.503, top=frost?1.596:1.607;
  // The pane follows the front envelope; a pale shell frames a narrow
  // angular Frost slit, while Ember keeps a full-width wraparound shield.
  plate('#0d151c',[[-.090,sill+.020,.073],[-.061,sill,.117],[-.062,top,.122],[-.096,top-.014,.080]]);
  plate('#111b24',[[-.061,sill,.117],[.061,sill,.117],[.062,top,.122],[-.062,top,.122]]);
  plate('#101820',[[.061,sill,.117],[.090,sill+.020,.073],[.096,top-.014,.080],[.062,top,.122]]);
  plate(frost?'#8eb6bf':'#b38b70',[[-.059,top-.012,.124],[.059,top-.012,.124],[.050,top-.018,.124],[-.055,top-.017,.124]]);
  for(const side of [-1,1]){
    plate(rim,[[side*.086,1.595,.063],[side*.111,1.581,.018],[side*.101,1.486,.031],[side*.074,1.476,.077]]);
    if(detail)plate(frost?'#96d9de':'#df794d',[[side*.099,1.562,.051],[side*.106,1.548,.035],[side*.102,1.528,.038],[side*.096,1.540,.053]]);
  }
  return out;
}

// The held robot emitter ends at exactly the same point as the simulated
// bolt. Limb gait may animate independently without changing this lens.
function remoteEmitter(x:number,ground:number,z:number,yaw:number,frost:boolean,pitch:number):Face[] {
  const scale=.025,gameYaw=Math.PI/2-yaw;
  const tip=relayBoltMuzzle({x:x/scale,y:z/scale,z:ground/scale+62},gameYaw,pitch);
  const lens=point(tip.x*scale,tip.z*scale,tip.y*scale);
  const c=Math.cos(yaw),s=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const forward=point(s*cp,sp,c*cp),right=point(c,0,-s),up=point(-s*sp,cp,-c*sp);
  const center=point(x+.24*c+.29*s,ground+.91,z+.29*c-.24*s);
  const ring=(p:Vec,setback:number,rad:number)=>Array.from({length:6},(_,i)=>{
    const angle=Math.PI*i/3,r=Math.cos(angle)*rad,u=Math.sin(angle)*rad;
    return point(p.x-forward.x*setback+right.x*r+up.x*u,p.y-forward.y*setback+up.y*u,
      p.z-forward.z*setback+right.z*r+up.z*u);
  });
  const a=ring(center,0,.097),b=ring(lens,.09,.093),d=ring(lens,0,.043),mesh:Face[]=[];
  for(let i=0;i<6;i++){
    const j=(i+1)%6;
    mesh.push({points:[a[i]!,a[j]!,b[j]!,b[i]!],color:i%2?'#354652':'#697784'},
      {points:[b[i]!,b[j]!,d[j]!,d[i]!],color:'#90a0aa'});
  }
  mesh.push({points:d,color:frost?'#8be2ff':'#ffe6ad',emissive:true});
  return mesh;
}

// Only the already budgeted near/detailed actors render their selected art
// model. Distant players retain the lightweight prop and both paths keep the
// authoritative effect origin from the simulation.
function remoteFoundry(x:number,ground:number,z:number,yaw:number,frost:boolean,pitch:number,tagger:Tagger):Face[] {
  const scale=.025;
  const tip=relayBoltMuzzle({x:x/scale,y:z/scale,z:ground/scale+62},Math.PI/2-yaw,pitch);
  const lens=relayEmitterPoint(tagger), mesh=weaponMesh(tagger,frost);
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const artPitch=pitch+.21,sp=Math.sin(artPitch),cp=Math.cos(artPitch);
  const artScale=tagger==='sidearm'?.196:tagger==='compact'?.183:.155;
  const convert=(v:Vec)=>{
    const dx=(v.x-lens.x)*artScale,dy=(v.y-lens.y)*artScale,lat=(lens.z-v.z)*artScale;
    const depth=dx*cp-dy*sp;
    return point(tip.x*scale+s*depth+c*lat,tip.z*scale+dx*sp+dy*cp,tip.y*scale+c*depth-s*lat);
  };
  return mesh.map((face,i)=>({color:face.color,points:face.points.map(convert),emissive:i===mesh.length-1||undefined}));
}

function legacyHeldTagger(position:(x:number,y:number,z:number)=>Vec,visor:string):Face[]{
  const cross=(z:number,width:number,low:number,high:number)=>[
    position(.24-width,low,z),position(.24+width,low,z),position(.24+width,high,z),position(.24-width,high,z)];
  const back=cross(.16,.095,.889,1.016),front=cross(.595,.071,.915,1.0);
  const tone=['#222b36','#5c6e7c','#8997a8','#5c6e7c'];
  return [...tone.map((color,i)=>({points:[back[i]!,back[(i+1)%4]!,front[(i+1)%4]!,front[i]!],color})),
    {points:front,color:visor,emissive:true},{points:back,color:'#56636f'}];
}

export function operative(x:number, ground:number, z:number, yaw:number, frost:boolean, pose:RelayPose=neutralRelayPose,emitterPitch?:number):Face[] {
  const palette=teams[frost?'frost':'ember'], c=Math.cos(yaw),s=Math.sin(yaw);
  const position=(a:number,b:number,d:number)=>{
    return point(x+a*c+d*s,ground+b-Math.min(1,b/.68)*pose.crouch,z+d*c-a*s);
  };
  const mesh:Face[]=[];
  mesh.push(...relayAndroidSurface(pose,frost,position,true));
  mesh.push(...operatorHead(position,frost,false));
  if(emitterPitch===undefined)mesh.push(...legacyHeldTagger(position,palette.visor));
  else mesh.push(...remoteEmitter(x,ground,z,yaw,frost,emitterPitch));
  return mesh;
}

// Rendering-only shell. The coarse version and the detailed version use the
// same height, aim point and team markings; neither changes the server hitbox.
export function relayRemoteEquipment(x:number,ground:number,z:number,yaw:number,frost:boolean,emitterPitch?:number,tagger?:Tagger):Face[]{
  if(tagger!==undefined&&Object.hasOwn(taggerName,tagger))return remoteFoundry(x,ground,z,yaw,frost,emitterPitch??0,tagger);
  if(emitterPitch!==undefined)return remoteEmitter(x,ground,z,yaw,frost,emitterPitch);
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return legacyHeldTagger((a,b,d)=>point(x+a*c+d*s,ground+b,z+d*c-a*s),teams[frost?'frost':'ember'].visor);
}

export function detailedOperative(x:number, ground:number, z:number, yaw:number, frost:boolean, pose:RelayPose=neutralRelayPose,emitterPitch?:number,tagger?:Tagger):Face[] {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const position=(a:number,b:number,d:number)=>point(x+a*c+d*s,ground+b-Math.min(1,b/.68)*pose.crouch,z+d*c-a*s);
  const mesh=relayAndroidSurface(pose,frost,position,false,tagger===undefined?undefined:emitterPitch??0);
  mesh.push(...operatorHead(position,frost,true));
  if(tagger===undefined&&emitterPitch===undefined)mesh.push(...legacyHeldTagger(position,teams[frost?'frost':'ember'].visor));
  else mesh.push(...relayRemoteEquipment(x,ground,z,yaw,frost,emitterPitch,tagger));
  return mesh;
}

export type TaggerMotion = {
  timeMs: number;
  move?: number;
  strafe?: number;
  turn?: number;
  reducedMotion?: boolean;
  swapAgeMs?: number;
};

function bounded(value: number | undefined, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : 0;
}

// Pixel offsets are defined in the same 300px reference space as the rig art.
// No viewport transforms, camera motion, game-state mutation or timing change.
export function taggerSway(motion?: TaggerMotion): { x: number; y: number; roll: number } {
  if (!motion || motion.reducedMotion) return { x: 0, y: 0, roll: 0 };
  const time = bounded(motion.timeMs, 0, Number.MAX_SAFE_INTEGER);
  const move = bounded(motion.move, 0, 1);
  const strafe = bounded(motion.strafe, -1, 1);
  const turn = bounded(motion.turn, -1, 1);
  const cycle = (time % 720) * Math.PI / 360;
  const idle = (time % 3300) * Math.PI / 1650;
  return {
    x: Math.sin(cycle) * 2.4 * move - strafe * 2.5 - turn * 2,
    y: Math.sin(idle) * .55 + (1 - Math.cos(cycle * 2)) * 1.65 * move,
    roll: Math.sin(cycle) * .013 * move - strafe * .015 - turn * .019,
  };
}

export function relayHeldPose(id:Tagger,pulse:number,motion?:TaggerMotion){
  const sway=taggerSway(motion);
  if(motion?.reducedMotion)return {...sway,recoil:0,movable:false};
  const swap=motion?.swapAgeMs!==undefined&&motion.swapAgeMs>=0&&motion.swapAgeMs<145
    ?(1-motion.swapAgeMs/145)**2:0;
  const swing=id==='arc-blade'&&pulse>0?Math.sin((1-bounded(pulse/.19,0,1))*Math.PI):0;
  const recoil=id==='arc-blade'?0:bounded((pulse-.05)*7,0,1);
  return {x:sway.x+swing*24,y:sway.y+swap*55-swing*18,
    roll:sway.roll+swap*.23-swing*.52,recoil,movable:!!swap||id==='arc-blade'};
}

export function drawTagger(ctx:CanvasRenderingContext2D,width:number,height:number,model:Tagger,pulse:number,frost:boolean,motion?:TaggerMotion,anchoredLens=false) {
  const pose=relayHeldPose(model,pulse,motion);
  return drawRelayWeaponFirstPerson(ctx,model,width,height,pose,frost,pose.recoil,anchoredLens&&!pose.movable&&model!=='arc-blade');
}
