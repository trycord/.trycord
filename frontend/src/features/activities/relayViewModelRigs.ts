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

// Stances authored against the new props. Both sleeves exit the lower frame;
// the forward glove is brought up into view and the rear glove follows the
// handle. A smaller roll presents the distinct top silhouette while aiming.
const fit:Record<Tagger,Fitting>={
  carbine:{
    aim:{yaw:-2.06,pitch:-.32},centerX:.76,centerY:.80,scale:.56,restRoll:-.11,
    near:{palm:[-.84,-.36,.176],wrist:[-1.10,-.58,.42],cuff:[-1.76,-1.71,.85],reach:.32,span:.37,curl:.14},
    far:{palm:[.75,-.175,.028],wrist:[.34,-.42,-.19],cuff:[-.27,-1.62,-.52],reach:.39,span:.36,curl:.18},
  },
  sidearm:{
    aim:{yaw:-1.96,pitch:-.27},centerX:.72,centerY:.79,scale:.52,restRoll:-.082,
    near:{palm:[-.85,-.37,.153],wrist:[-1.08,-.63,.32],cuff:[-1.64,-1.68,.67],reach:.23,span:.31,curl:.15},
    far:{palm:[-.48,-.314,-.011],wrist:[-.66,-.67,-.18],cuff:[-1.08,-1.60,-.48],reach:.23,span:.31,curl:.15},
  },
  compact:{
    aim:{yaw:-2.09,pitch:-.30},centerX:.75,centerY:.80,scale:.54,restRoll:-.13,
    near:{palm:[-.84,-.38,.197],wrist:[-1.13,-.62,.39],cuff:[-1.72,-1.66,.83],reach:.29,span:.35,curl:.15},
    far:{palm:[.70,-.16,.024],wrist:[.38,-.40,-.21],cuff:[-.34,-1.61,-.51],reach:.29,span:.33,curl:.15},
  },
  bullpup:{
    aim:{yaw:-1.99,pitch:-.31},centerX:.765,centerY:.80,scale:.55,restRoll:-.102,
    near:{palm:[-.28,-.38,.210],wrist:[-.48,-.64,.42],cuff:[-1.15,-1.72,.84],reach:.28,span:.36,curl:.15},
    far:{palm:[.64,-.135,.018],wrist:[.36,-.43,-.21],cuff:[-.27,-1.59,-.48],reach:.34,span:.34,curl:.17},
  },
  scout:{
    aim:{yaw:-2.15,pitch:-.29},centerX:.77,centerY:.81,scale:.57,restRoll:-.14,
    near:{palm:[-.86,-.35,.17],wrist:[-1.15,-.59,.41],cuff:[-1.80,-1.71,.84],reach:.29,span:.34,curl:.14},
    far:{palm:[.68,-.085,.020],wrist:[.37,-.43,-.22],cuff:[-.34,-1.65,-.48],reach:.35,span:.33,curl:.17},
  },
};

// Keep both renderers in the same framing unit (WebGL applies its view
// distance separately), so the solid emitter has the same screen position.
export const relayHeldScale=(width:number,height:number,scale:number)=>Math.min(width*.39,height*scale);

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
  ember:['#b26045','#874635','#482c28','#9e5541'],
  frost:['#7aabb1','#547d88','#314b56','#6b939f'],
  orange:['#ffc28b','#a55b3d','#553f37','#e2925d'],
  blue:['#b8f5fc','#518b9a','#3e666f','#7bc1d1'],
};

// A chamfered prism swept along a joint. Winding is corrected against its
// interior so the gloves use the existing renderer's backface culling.
function shell(a:Point,b:Point,spanA:number,depthA:number,spanB:number,depthB:number,colors:string[],soft=false):MeshFace[] {
  const axis=unit(sub(b,a)), reference=Math.abs(axis.z)>.88?p(0,1,0):p(0,0,1);
  const u=unit(cross(reference,axis)),v=unit(cross(axis,u)),interior=between(a,b,.5);
  const outline=[[-.62,-1],[.62,-1],[1,-.60],[1,.60],[.62,1],[-.62,1],[-1,.60],[-1,-.60]] as const;
  const ring=(center:Point,w:number,d:number)=>outline.map(([x,z])=>add(center,add(times(u,w*x),times(v,d*z))));
  const start=ring(a,spanA,depthA),end=ring(b,spanB,depthB);
  const face=(points:Point[],color:string,softSide=false):MeshFace=>{
    const v0=points[0]!,v1=points[1]!,v2=points[2]!;
    if(dot(cross(sub(v1,v0),sub(v2,v0)),sub(v0,interior))<0)points.reverse();
    const vertexNormals=softSide?points.map(v=>{
      const center=dot(sub(v,a),axis)>Math.hypot(...[b.x-a.x,b.y-a.y,b.z-a.z])*.5?b:a;
      return unit(sub(v,center));
    }):undefined;
    return {points,color,vertexNormals};
  };
  return [face([...start],colors[2]!),face([...end],colors[0]!),
    ...outline.map((_,i)=>{const j=(i+1)%outline.length;return face([start[i]!,end[i]!,end[j]!,start[j]!],soft?colors[0]!:colors[[1,3,0,0,1,2,2,3][i]!]!,soft);})];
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
    ...shell(cuff,wrist,r*1.31,r*1.20,r*.81,r*.77,metals.frame,true),
    ...shell(between(cuff,wrist,.23),guardEnd,r*1.30,r*1.25,r*.87,r*.84,plate),
    ...shell(between(cuff,wrist,.73),between(wrist,palm,.22),r*.75,r*.79,r*.78,r*.83,metals.joint),
    ...shell(wrist,end,r*.66,r*.68,r*1.03,r*.83,metals.frame,true),
    ...shell(add(palm,p(-.11,.018,side*.075)),add(end,p(.035,.015,side*.064)),r*.92,r*.37,r*.76,r*.29,plate),
    ...shell(add(palm,p(-.089,.027,.161)),add(palm,p(.030,.058,.159)),r*.26,r*.115,r*.19,r*.105,indicator),
  ];
  // Four individually shaped digits share the palm and wrap the housing.
  // Vary the knuckle rise and segment length to avoid a flat claw silhouette.
  const fingerLengths=[.88,1,.94,.71];
  for(let i=0;i<fingerLengths.length;i++){
    const length=fingerLengths[i]!,offset=(1.5-i)*r*.48;
    const c=add(end,p(-.025,offset,near?.087:.083));
    const joint=add(c,p(grip.reach*.47*length,.066,near?-.029:-.046));
    const bend=add(joint,p(grip.reach*.19*length,grip.curl*.32,-.064));
    const tip=add(bend,p(grip.reach*.081*length,grip.curl*.49,-.050));
    const width=i===3?r*.19:r*.22;
    frames.push(...shell(c,joint,width,width*.93,width*.9,width*.78,plate,true),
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
