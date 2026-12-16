import { relayAndroidSurface } from './relayAndroidSurface';
import { relayBoltMuzzle } from '../../../../backend/src/services/voice/relay-projectiles.mjs';
import type { SceneFace as Face, ScenePoint as Vec } from './clientSceneTypes';
import { neutralRelayPose, type RelayPose } from './relayLocomotion';
import { drawRelayWeaponFirstPerson } from './relayWeaponPreviewRenderer';

export type { SceneFace as Face, ScenePoint as Vec } from './clientSceneTypes';
export const taggerName = {
  carbine:'Cinder relay', sidearm:'Flint puck', compact:'Drift loop',
  bullpup:'Arc cradle', scout:'Beacon prism',
} as const;
export type Tagger = keyof typeof taggerName;

const point=(x:number,y:number,z:number):Vec=>({x,y,z});
const teams={
  ember:{base:'#634b43',bright:'#a77056',visor:'#ffe2a0'},
  frost:{base:'#405566',bright:'#688da5',visor:'#c9f9ff'},
};
// Original low-poly robot head: 0.225 m high on a 1.71 m body
// (about 7.6 head lengths). Profile rings sculpt the jaw, cheekbones and cap.
function operatorHead(position:(x:number,y:number,z:number)=>Vec,frost:boolean,detail:boolean):Face[] {
  const tones:readonly [string,string,string]=frost?['#425a68','#768d9a','#a0b6bc']:['#514a44','#76645b','#a89178'];
  const scalp=frost?'#303d48':'#3c322e',rim=frost?'#58778a':'#693d34';
  const rings=[
    [1.476,.046,.054,.018], [1.498,.061,.070,.013],
    [1.535,.079,.086,.004], [1.567,.082,.087,0],
    [1.599,.083,.086,-.005], [1.660,.078,.075,-.010],
    [1.691,.058,.063,-.012], [1.708,.025,.032,-.012]
  ] as const;
  const count=detail?10:8;
  const loops=rings.map(([y,w,d,z])=>Array.from({length:count},(_,i)=>{
    const a=2*Math.PI*i/count;
    return position(Math.sin(a)*w,y,z+Math.cos(a)*d);
  }));
  const out:Face[]=[];
  for(let r=1;r<loops.length;r++)for(let i=0;i<count;i++){
    const j=(i+1)%count,back=i/count>.24&&i/count<.76;
    const color=r>=6?scalp:r===5?rim:back?tones[0]:tones[1+(i%3===0?1:0)]!;
    out.push({points:[loops[r-1]![i]!,loops[r-1]![j]!,loops[r]![j]!,loops[r]![i]!],color});
  }
  out.push({points:loops.at(-1)!,color:scalp});
  const feature=(color:string,points:readonly (readonly [number,number,number])[])=>out.push({color,points:points.map(p=>position(...p))});
  feature(tones[2]!,[[0,1.570,.088],[-.016,1.536,.090],[0,1.531,.117]]);
  feature(tones[1]!,[[0,1.570,.088],[0,1.531,.117],[.016,1.536,.090]]);
  feature('#2b3134',[[-.018,1.514,.081],[.018,1.514,.081],[.010,1.509,.082],[-.010,1.509,.082]]);
  for(const side of [-1,1]){
    feature('#252b30',[[side*.018,1.565,.087],[side*.054,1.566,.076],[side*.053,1.561,.078],[side*.020,1.559,.088]]);
    feature(frost?'#b8f5fc':'#ffce98',[[side*.020,1.556,.088],[side*.043,1.557,.083],[side*.047,1.552,.081],[side*.023,1.552,.089]]);
    feature('#273035',[[side*.029,1.556,.090],[side*.038,1.556,.087],[side*.038,1.552,.087],[side*.029,1.552,.091]]);
    feature(tones[1]!,[[side*.075,1.575,.007],[side*.091,1.564,-.001],[side*.089,1.539,.003],[side*.072,1.529,.011]]);
  }
  if(frost) feature('#6fb6c9',[[-.073,1.598,.041],[-.086,1.589,.025],[-.084,1.569,.019],[-.073,1.579,.045]]);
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
export function detailedOperative(x:number, ground:number, z:number, yaw:number, frost:boolean, pose:RelayPose=neutralRelayPose,emitterPitch?:number):Face[] {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const position=(a:number,b:number,d:number)=>point(x+a*c+d*s,ground+b-Math.min(1,b/.68)*pose.crouch,z+d*c-a*s);
  const mesh=relayAndroidSurface(pose,frost,position);
  mesh.push(...operatorHead(position,frost,true));
  if(emitterPitch!==undefined)mesh.push(...remoteEmitter(x,ground,z,yaw,frost,emitterPitch));
  else mesh.push(...legacyHeldTagger(position,teams[frost?'frost':'ember'].visor));
  return mesh;
}

export type TaggerMotion = {
  timeMs: number;
  move?: number;
  strafe?: number;
  turn?: number;
  reducedMotion?: boolean;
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

export function drawTagger(ctx:CanvasRenderingContext2D,width:number,height:number,model:Tagger,pulse:number,frost:boolean,motion?:TaggerMotion,anchoredLens=false) {
  const sway=taggerSway(motion);
  const recoil=motion?.reducedMotion?0:bounded((pulse-.05)*7,0,1);
  return drawRelayWeaponFirstPerson(ctx,model,width,height,sway,frost,recoil,anchoredLens);
}
