import type { Tagger } from './relayModels';
import { weaponMesh, type MeshFace } from './relayWeaponMeshes';

type Point = MeshFace['points'][number];
type Anchor = readonly [x:number, y:number, z:number];
type Grip = { palm:Anchor; wrist:Anchor; cuff:Anchor; reach:number; span:number; curl:number };
type Fitting = {
  aim:{yaw:number;pitch:number}; centerX:number; centerY:number; scale:number;
  emitter:Anchor; near:Grip; far:Grip;
};
export type RelayViewModelRig = {
  mesh:readonly MeshFace[]; aim:{yaw:number;pitch:number}; centerX:number; centerY:number; scale:number; emitter:Point;
};

const fit:Record<Tagger,Fitting>={
  carbine:{
    aim:{yaw:-2.18,pitch:-.39},centerX:.74,centerY:.77,scale:.32,emitter:[2.12,.25,0],
    near:{palm:[-.81,-.44,.27],wrist:[-1.08,-.72,.47],cuff:[-1.39,-1.45,.82],reach:.32,span:.30,curl:.14},
    far:{palm:[.68,-.20,.17],wrist:[.39,-.54,.15],cuff:[-.22,-1.45,.28],reach:.38,span:.27,curl:.17},
  },
  sidearm:{
    aim:{yaw:-2.02,pitch:-.32},centerX:.70,centerY:.76,scale:.31,emitter:[1.12,.16,0],
    near:{palm:[-.72,-.44,.21],wrist:[-.97,-.72,.44],cuff:[-1.10,-1.48,.67],reach:.26,span:.26,curl:.13},
    far:{palm:[-.45,-.58,-.16],wrist:[-.51,-.82,-.13],cuff:[-.88,-1.50,-.45],reach:.23,span:.24,curl:.13},
  },
  compact:{
    aim:{yaw:-2.20,pitch:-.36},centerX:.74,centerY:.76,scale:.30,emitter:[1.44,.17,0],
    near:{palm:[-.92,-.43,.31],wrist:[-1.10,-.70,.47],cuff:[-1.49,-1.45,.75],reach:.29,span:.29,curl:.15},
    far:{palm:[.46,-.24,.27],wrist:[.25,-.60,.15],cuff:[-.48,-1.48,.11],reach:.34,span:.27,curl:.15},
  },
  bullpup:{
    aim:{yaw:-2.11,pitch:-.41},centerX:.74,centerY:.76,scale:.34,emitter:[1.64,.25,0],
    near:{palm:[-.14,-.48,.26],wrist:[-.39,-.76,.55],cuff:[-.78,-1.57,.82],reach:.26,span:.29,curl:.16},
    far:{palm:[.62,-.20,.17],wrist:[.45,-.59,.05],cuff:[.02,-1.49,-.21],reach:.32,span:.28,curl:.15},
  },
  scout:{
    aim:{yaw:-2.25,pitch:-.29},centerX:.77,centerY:.79,scale:.34,emitter:[2.20,.31,0],
    near:{palm:[-.86,-.38,.21],wrist:[-1.03,-.72,.45],cuff:[-1.24,-1.51,.80],reach:.30,span:.27,curl:.13},
    far:{palm:[.99,-.11,.12],wrist:[.74,-.53,.02],cuff:[-.11,-1.40,-.15],reach:.35,span:.26,curl:.18},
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
  frame:['#46535b','#293840','#1b2b34','#53616c'],
  joint:['#3b454b','#242c34','#18212a','#526269'],
  ember:['#d4bd96','#806d5d','#493b35','#a28a69'],
  frost:['#c0d8dd','#668897','#324f5b','#9dbbc3'],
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
  const palm=from(grip.palm),wrist=from(grip.wrist),cuff=from(grip.cuff);
  const plate=frost?metals.frost:metals.ember;
  const indicator=frost?metals.blue:metals.orange;
  const side=near?1:-1;
  const r=grip.span*.5;
  const end=add(palm,p(grip.reach*.39,.08,side*-.025));
  const guardEnd=between(cuff,wrist,.70);
  const frames=[
    ...shell(cuff,wrist,r*1.35,r*1.08,r*.69,r*.68,metals.frame),
    ...shell(between(cuff,wrist,.23),guardEnd,r*1.17,r*1.18,r*.82,r*.91,plate),
    ...shell(between(cuff,wrist,.73),between(wrist,palm,.22),r*.75,r*.79,r*.78,r*.83,metals.joint),
    ...shell(wrist,end,r*.66,r*.68,r*1.03,r*.83,metals.frame),
    ...shell(add(palm,p(-.11,.018,side*.075)),add(end,p(.035,.015,side*.064)),r*.92,r*.37,r*.76,r*.29,plate),
    ...shell(add(palm,p(-.089,.037,side*.121)),add(palm,p(.030,.068,side*.119)),r*.26,r*.115,r*.19,r*.105,indicator),
  ];
  // Three panelled fingers with gaps and a separate side digit, all pinched
  // around a fictional housing point; the glow strip belongs to the glove.
  for(let i=0;i<3;i++){
    const offset=(i-1)*r*.62;
    const c=add(end,p(-.018,offset,side*.035));
    const joint=add(c,p(grip.reach*(.44-i*.065),.053,-side*.026));
    const tip=add(joint,p(grip.reach*.18,grip.curl*(.69-i*.08),-side*.108));
    frames.push(...shell(c,joint,r*.27,r*.23,r*.23,r*.20,plate),
      ...shell(joint,tip,r*.23,r*.20,r*.18,r*.15,metals.joint));
  }
  const thumb=add(palm,p(.021,r*.54,-side*r*.50));
  frames.push(...shell(thumb,add(thumb,p(grip.reach*.35,grip.curl*.91,-side*.028)),r*.30,r*.27,r*.22,r*.21,plate));
  return frames;
}

const cache = new Map<string,RelayViewModelRig>();
export function relayViewModelRig(id:Tagger,frost:boolean):RelayViewModelRig {
  const key=id+':'+frost;
  const saved=cache.get(key);
  if(saved)return saved;
  const {aim,centerX,centerY,scale,emitter,near,far}=fit[id];
  const rig={
    mesh:[...weaponMesh(id,frost),...glove(near,frost,true),...glove(far,frost,false)],
    aim,centerX,centerY,scale,emitter:from(emitter),
  };
  cache.set(key,rig);
  return rig;
}
