import type { Tagger } from './relayModels';
import { relayEmitterPoint, weaponMesh, type MeshFace } from './relayWeaponMeshes';

type Point = MeshFace['points'][number];
type Anchor = readonly [x:number, y:number, z:number];
type Grip = { palm:Anchor; wrist:Anchor; cuff:Anchor; reach:number; span:number; curl:number };
type Fitting = {
  aim:{yaw:number;pitch:number}; centerX:number; centerY:number; scale:number; restRoll:number;
  near:Grip; far:Grip;
};
export type RelayViewModelRig = {
  mesh:readonly MeshFace[]; aim:{yaw:number;pitch:number}; centerX:number; centerY:number; scale:number; restRoll:number; emitter:Point;
};

const fit:Record<Tagger,Fitting>={
  carbine:{
    aim:{yaw:-2.09,pitch:-.32},centerX:.74,centerY:.80,scale:.32,restRoll:-.40,
    near:{palm:[-.75,-.38,.235],wrist:[-.97,-.65,.43],cuff:[-1.42,-1.62,.76],reach:.31,span:.36,curl:.14},
    far:{palm:[.68,-.168,-.05],wrist:[.39,-.42,-.19],cuff:[-.22,-1.45,-.25],reach:.38,span:.32,curl:.15},
  },
  sidearm:{
    aim:{yaw:-2.22,pitch:-.30},centerX:.73,centerY:.79,scale:.32,restRoll:-.36,
    near:{palm:[-.72,-.34,.213],wrist:[-.83,-.63,.43],cuff:[-1.10,-1.59,.66],reach:.27,span:.32,curl:.13},
    far:{palm:[-.48,-.41,-.119],wrist:[-.70,-.60,-.18],cuff:[-1.08,-1.48,-.39],reach:.25,span:.30,curl:.13},
  },
  compact:{
    aim:{yaw:-2.17,pitch:-.37},centerX:.74,centerY:.795,scale:.33,restRoll:-.47,
    near:{palm:[-.87,-.37,.273],wrist:[-1.08,-.63,.453],cuff:[-1.54,-1.57,.79],reach:.30,span:.35,curl:.14},
    far:{palm:[.52,-.105,-.027],wrist:[.14,-.452,-.155],cuff:[-.36,-1.43,-.22],reach:.37,span:.32,curl:.15},
  },
  bullpup:{
    aim:{yaw:-2.03,pitch:-.34},centerX:.745,centerY:.785,scale:.34,restRoll:-.44,
    near:{palm:[-.10,-.393,.236],wrist:[-.29,-.68,.466],cuff:[-.78,-1.61,.78],reach:.27,span:.35,curl:.15},
    far:{palm:[.55,-.076,-.086],wrist:[.24,-.447,-.20],cuff:[-.10,-1.50,-.29],reach:.34,span:.33,curl:.15},
  },
  scout:{
    aim:{yaw:-2.27,pitch:-.28},centerX:.755,centerY:.81,scale:.34,restRoll:-.39,
    near:{palm:[-.90,-.315,.188],wrist:[-1.04,-.628,.409],cuff:[-1.45,-1.65,.78],reach:.30,span:.34,curl:.13},
    far:{palm:[.78,.004,-.074],wrist:[.50,-.368,-.15],cuff:[-.28,-1.52,-.23],reach:.37,span:.31,curl:.164},
  },
};

const p=(x:number,y:number,z:number):Point=>({x,y,z});
const from=([x,y,z]:Anchor)=>p(x,y,z);
const add=(a:Point,b:Point)=>p(a.x+b.x,a.y+b.y,a.z+b.z);
const sub=(a:Point,b:Point)=>p(a.x-b.x,a.y-b.y,a.z-b.z);
const times=(a:Point,m:number)=>p(a.x*m,a.y*m,a.z*m);
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cross=(a:Point,b:Point)=>p(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
const unit=(a:Point)=>times(a,1/Math.hypot(a.x,a.y,a.z));
const between=(a:Point,b:Point,t:number)=>add(a,times(sub(b,a),t));

const metals={
  frame:['#465156','#344149','#242f36','#59666b'],
  joint:['#354048','#222a31','#171f28','#606c72'],
  ember:['#d4c8b7','#968e80','#5b5148','#b6a48b'],
  frost:['#ccdfdf','#93aab6','#455b65','#a7bec1'],
  orange:['#ffc28b','#a55b3d','#553f37','#e2925d'],
  blue:['#b8f5fc','#518b9a','#3e666f','#7bc1d1'],
};

// A chamfered prism swept along a joint. Winding is corrected against its
// interior so the gloves use the existing renderer's backface culling.
function shell(a:Point,b:Point,spanA:number,depthA:number,spanB:number,depthB:number,colors:string[]):MeshFace[] {
  const axis=unit(sub(b,a)), reference=Math.abs(axis.z)>.88?p(0,1,0):p(0,0,1);
  const u=unit(cross(reference,axis)),v=unit(cross(axis,u)),interior=between(a,b,.5);
  const outline=[[-.62,-1],[.62,-1],[1,-.60],[1,.60],[.62,1],[-.62,1],[-1,.60],[-1,-.60]] as const;
  const ring=(center:Point,w:number,d:number)=>outline.map(([x,z])=>add(center,add(times(u,w*x),times(v,d*z))));
  const start=ring(a,spanA,depthA),end=ring(b,spanB,depthB);
  const face=(points:Point[],color:string):MeshFace=>{
    const v0=points[0]!,v1=points[1]!,v2=points[2]!;
    if(dot(cross(sub(v1,v0),sub(v2,v0)),sub(v0,interior))<0)points.reverse();
    return {points,color};
  };
  return [face([...start],colors[2]!),face([...end],colors[0]!),
    ...outline.map((_,i)=>{const j=(i+1)%outline.length;return face([start[i]!,end[i]!,end[j]!,start[j]!],colors[[1,3,0,0,1,2,2,3][i]!]!);})];
}

function glove(grip:Grip,frost:boolean,near:boolean):MeshFace[] {
  const palm=add(from(grip.palm),near?p(0,-.074,.095):p(-.025,-.10,.105));
  const wrist=add(from(grip.wrist),near?p(0,-.008,.07):p(-.030,-.035,.10));
  const cuff=add(from(grip.cuff),near?p(0,.026,.03):p(.21,.042,.12));
  const plate=frost?metals.frost:metals.ember;
  const indicator=frost?metals.blue:metals.orange;
  const side=near?1:-1;
  const r=grip.span*.52;
  const end=add(palm,p(grip.reach*.39,.11,side*-.018));
  const guardEnd=between(cuff,wrist,.70);
  const frames=[
    ...shell(cuff,wrist,r*1.31,r*1.20,r*.81,r*.77,metals.frame),
    ...shell(between(cuff,wrist,.23),guardEnd,r*1.30,r*1.25,r*.87,r*.84,plate),
    ...shell(between(cuff,wrist,.73),between(wrist,palm,.22),r*.75,r*.79,r*.78,r*.83,metals.joint),
    ...shell(wrist,end,r*.66,r*.68,r*1.03,r*.83,metals.frame),
    ...shell(add(palm,p(-.11,.018,side*.075)),add(end,p(.035,.015,side*.064)),r*.92,r*.37,r*.76,r*.29,plate),
    ...shell(add(palm,p(-.089,.027,.161)),add(palm,p(.030,.058,.159)),r*.26,r*.115,r*.19,r*.105,indicator),
  ];
  // Four individually shaped digits share the palm and wrap the housing.
  // Vary the knuckle rise and segment length to avoid a flat claw silhouette.
  const fingerLengths=[.91,1,.95,.73];
  for(let i=0;i<fingerLengths.length;i++){
    const length=fingerLengths[i]!,offset=(1.5-i)*r*.48;
    const c=add(end,p(-.025,offset,near?.087:.083));
    const joint=add(c,p(grip.reach*.47*length,.066,near?-.029:-.046));
    const bend=add(joint,p(grip.reach*.19*length,grip.curl*.32,-.064));
    const tip=add(bend,p(grip.reach*.081*length,grip.curl*.49,-.050));
    const width=i===3?r*.19:r*.22;
    frames.push(...shell(c,joint,width,width*.93,width*.9,width*.78,plate),
      ...shell(joint,bend,width*.88,width*.82,width*.80,width*.69,metals.joint),
      ...shell(bend,tip,width*.82,width*.73,width*.57,width*.55,plate));
  }
  const thumb=add(palm,p(.001,r*.61,-side*r*.41));
  const hinge=add(thumb,p(grip.reach*.26,grip.curl*.55,-side*.047));
  const thumbTip=add(hinge,p(grip.reach*.13,grip.curl*.43,side*.020));
  frames.push(...shell(thumb,hinge,r*.31,r*.29,r*.25,r*.22,plate),
    ...shell(hinge,thumbTip,r*.24,r*.23,r*.18,r*.20,metals.joint));
  return frames;
}

const cache = new Map<string,RelayViewModelRig>();
export function relayViewModelRig(id:Tagger,frost:boolean):RelayViewModelRig {
  const key=id+':'+frost;
  const saved=cache.get(key);
  if(saved)return saved;
  const {aim,centerX,centerY,scale,restRoll,near,far}=fit[id];
  const rig={
    mesh:[...weaponMesh(id,frost),...glove(near,frost,true),...glove(far,frost,false)],
    aim,centerX,centerY,scale,restRoll,emitter:relayEmitterPoint(id),
  };
  cache.set(key,rig);
  return rig;
}
