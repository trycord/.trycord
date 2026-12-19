import { relayEmitterPoint, weaponMesh, type MeshFace, type RelayArtId } from './relayWeaponMeshes';

type Point = MeshFace['points'][number];
type Anchor = readonly [x:number, y:number, z:number];
type Grip = { palm:Anchor; wrist:Anchor; cuff:Anchor; reach:number; span:number; curl:number; open?:boolean };
type Fitting = {
  aim:{yaw:number;pitch:number}; centerX:number; centerY:number; scale:number; restRoll:number;
  near:Grip; far?:Grip;
};
export type RelayViewModelRig = {
  mesh:readonly MeshFace[]; aim:{yaw:number;pitch:number}; centerX:number; centerY:number; scale:number; restRoll:number; emitter:Point;
};

// Stances authored against the new props. Both sleeves exit the lower frame;
// the forward glove is brought up into view and the rear glove follows the
// handle. A smaller roll presents the distinct top silhouette while aiming.
const fit:Record<RelayArtId,Fitting>={
  'coil-lmg':{
    aim:{yaw:-2.06,pitch:-.16},centerX:.76,centerY:.78,scale:.51,restRoll:-.11,
    near:{palm:[-.75,-.39,.18],wrist:[-1.10,-.58,.42],cuff:[-1.72,-1.62,.84],reach:.30,span:.36,curl:.14},
    far:{palm:[.68,-.174,.033],wrist:[.32,-.41,-.19],cuff:[-.27,-1.57,-.52],reach:.36,span:.36,curl:.17},
  },
  'forge-hmg':{
    aim:{yaw:-2.08,pitch:-.18},centerX:.76,centerY:.78,scale:.49,restRoll:-.12,
    near:{palm:[-.80,-.42,.19],wrist:[-1.10,-.60,.45],cuff:[-1.76,-1.67,.88],reach:.31,span:.37,curl:.15},
    far:{palm:[.70,-.31,.048],wrist:[.45,-.60,-.18],cuff:[-.21,-1.65,-.48],reach:.39,span:.37,curl:.18},
  },
  'arc-pistol':{
    aim:{yaw:-1.96,pitch:-.13},centerX:.72,centerY:.76,scale:.46,restRoll:-.082,
    near:{palm:[-.89,-.39,.148],wrist:[-1.10,-.62,.31],cuff:[-1.63,-1.69,.67],reach:.23,span:.31,curl:.15},
    far:{palm:[-.52,-.30,-.017],wrist:[-.66,-.67,-.18],cuff:[-1.08,-1.60,-.48],reach:.23,span:.31,curl:.15},
  },
  'ion-pistol':{
    aim:{yaw:-1.92,pitch:-.13},centerX:.72,centerY:.76,scale:.46,restRoll:-.093,
    near:{palm:[-.85,-.37,.153],wrist:[-1.08,-.63,.32],cuff:[-1.64,-1.68,.67],reach:.23,span:.31,curl:.15},
    far:{palm:[-.53,-.32,-.011],wrist:[-.66,-.67,-.18],cuff:[-1.08,-1.60,-.48],reach:.23,span:.31,curl:.15},
  },
  'arc-blade':{
    aim:{yaw:-.82,pitch:-.18},centerX:.727,centerY:.710,scale:.64,restRoll:-.46,
    near:{palm:[-.68,-.076,.160],wrist:[-1.00,-.31,.43],cuff:[-1.74,-1.79,.65],reach:.29,span:.39,curl:.16},
    far:{palm:[-1.91,-.29,1.18],wrist:[-2.17,-.47,1.31],cuff:[-2.91,-1.74,1.44],reach:.35,span:.42,curl:.035,open:true},
  },
  carbine:{
    aim:{yaw:-2.06,pitch:-.17},centerX:.76,centerY:.80,scale:.53,restRoll:-.11,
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
    const joint=add(c,grip.open?p(grip.reach*.38*length,.066+(1.5-i)*.024,-.020):p(grip.reach*.47*length,.066,near?-.029:-.046));
    const bend=add(joint,grip.open?p(grip.reach*.25*length,.052,-.014):p(grip.reach*.19*length,grip.curl*.32,-.064));
    const tip=add(bend,grip.open?p(grip.reach*.14*length,.025,-.017):p(grip.reach*.081*length,grip.curl*.49,-.050));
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

type SweepStation={at:Point;u:number;v:number};
const station=(at:Point,u:number,v:number):SweepStation=>({at,u,v});
function spline(a:number,b:number,c:number,d:number,t:number) {
  return b+.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a)));
}

// Sculpted swept volumes with independent cross-section axes and changing
// profiles. These are newly modeled curved glove/finger/sleeve surfaces, not
// subdivided copies of the old flat chamfer prisms.
function molded(stations:readonly SweepStation[],radial:number,steps:number,colors:string[],tone=0):MeshFace[] {
  const full=Math.max(1,stations.length-1);
  const control=(i:number)=>stations[Math.max(0,Math.min(full,i))]!;
  const sample=(t:number)=>{
    const i=Math.min(full-1,Math.floor(t)),a=control(i-1),b=control(i),c=control(i+1),d=control(i+2),f=t-i;
    return {
      at:p(spline(a.at.x,b.at.x,c.at.x,d.at.x,f),spline(a.at.y,b.at.y,c.at.y,d.at.y,f),spline(a.at.z,b.at.z,c.at.z,d.at.z,f)),
      u:Math.max(.0008,spline(a.u,b.u,c.u,d.u,f)),v:Math.max(.0008,spline(a.v,b.v,c.v,d.v,f)),
    };
  };
  const averageAxis=unit(sub(stations.at(-1)!.at,stations[0]!.at));
  const reference=Math.abs(averageAxis.z)>.76?p(0,1,0):p(0,0,1);
  const rings=Array.from({length:full*steps+1},(_,i)=>{
    const t=i/steps,{at,u,v}=sample(t);
    const tangent=unit(sub(sample(Math.min(full,t+.06)).at,sample(Math.max(0,t-.06)).at));
    let across=cross(reference,tangent);
    if(Math.hypot(across.x,across.y,across.z)<.02)across=cross(p(1,0,0),tangent);
    across=unit(across);
    const outward=unit(cross(tangent,across));
    return {tangent,at,ring:Array.from({length:radial},(_,k)=>{
      const a=k*Math.PI*2/radial,c=Math.cos(a),s=Math.sin(a);
      return {at:add(at,add(times(across,u*c),times(outward,v*s))),
              normal:unit(add(times(across,c/u),times(outward,s/v)))};
    })};
  });
  const result:MeshFace[]=[];
  for(let i=0;i<rings.length-1;i++){
    const a=rings[i]!.ring,b=rings[i+1]!.ring;
    for(let k=0;k<radial;k++){
      const n=(k+1)%radial,quad=[a[k]!,a[n]!,b[n]!,b[k]!];
      const px=quad.map(q=>q.at);
      if(dot(cross(sub(px[1]!,px[0]!),sub(px[2]!,px[0]!)),quad[0]!.normal)<0)quad.reverse();
      const ink=tone<0?colors[Math.floor((k/radial)*colors.length)%colors.length]!:colors[tone]!;
      result.push({points:quad.map(q=>q.at),vertexNormals:quad.map(q=>q.normal),color:ink});
    }
  }
  for(const [index,flip] of [[0,true],[rings.length-1,false]] as const){
    const row=rings[index]!,cap=row.ring.map(q=>q.at);
    const axis=times(row.tangent,flip?-1:1);
    if(dot(cross(sub(cap[1]!,cap[0]!),sub(cap[2]!,cap[0]!)),axis)<0)cap.reverse();
    result.push({points:cap,vertexNormals:cap.map(()=>axis),color:colors[tone<0?0:tone]!});
  }
  return result;
}

function detailedGlove(grip:Grip,frost:boolean,near:boolean):MeshFace[] {
  const open=!!grip.open;
  const palm=add(from(grip.palm),open?p(0,0,.033):near?p(0,-.041,.083):p(-.025,-.054,.079));
  const wrist=add(from(grip.wrist),near?p(0,-.008,.07):p(-.030,-.035,.10));
  const cuff=add(from(grip.cuff),near?p(0,.026,.03):p(.105,.022,.035));
  const plate=frost?metals.frost:metals.ember;
  const r=grip.span*.53;
  const side=near?1:-1;
  const end=add(palm,open?p(grip.reach*.34,.132,-.010):p(grip.reach*.38,.081,-side*.020));
  const guardEnd=between(cuff,wrist,.74);
  const frames=[
    ...molded([station(cuff,r*1.19,r*.98),station(between(cuff,wrist,.31),r*1.27,r*1.04),
        station(between(cuff,wrist,.71),r*1.02,r*.84),station(wrist,r*.66,r*.68)],24,6,metals.frame),
    ...molded([station(between(cuff,wrist,.28),r*1.18,r*.99),station(between(cuff,wrist,.46),r*1.21,r*1.09),
        station(between(cuff,wrist,.65),r*1.08,r*.97),station(guardEnd,r*.92,r*.87)],24,5,plate,1),
    ...molded([station(between(cuff,wrist,.88),r*.70,r*.74),station(wrist,r*.65,r*.69),
        station(between(wrist,palm,.27),r*.66,r*.70),station(between(wrist,palm,.37),r*.77,r*.73)],25,5,metals.joint),
    ...molded([station(wrist,r*.62,r*.64),station(between(wrist,palm,.43),r*.78,r*.67),
        station(palm,r*.99,r*.76),station(between(palm,end,.59),r*1.02,r*.78),
        station(end,r*.85,r*.68)],26,6,metals.frame),
    ...molded([station(add(palm,p(-.09,.025,side*.075)),r*.71,r*.28),
        station(add(palm,p(-.026,.041,side*.084)),r*.91,r*.33),
        station(add(end,p(.040,.012,side*.074)),r*.70,r*.29),
        station(add(end,p(.075,.018,side*.069)),r*.31,r*.21)],24,5,plate),
  ];
  // Individuated digits with changing profile, a bent joint envelope, and
  // separate raised phalanx plates. Keep the four fingertip lengths distinct.
  for(let i=0;i<4;i++){
    const l=[.89,1,.94,.76][i]!,offset=(1.5-i)*r*.47;
    const c=add(end,p(-.029,offset,near?.076:.076));
    const joint=add(c,open?p(grip.reach*.38*l,.067+(1.5-i)*.024,-.022):p(grip.reach*.43*l,.057,-.039));
    const bend=add(joint,open?p(grip.reach*.25*l,.057+(1.5-i)*.011,-.014):p(grip.reach*.13*l,grip.curl*.46,-.064));
    const tip=add(bend,open?p(grip.reach*.14*l,.027,-.017):p(-grip.reach*.030*l,grip.curl*.18,-.045));
    const w=i===3?r*.194:r*.225;
    frames.push(...molded([station(c,w*.91,w*.88),station(between(c,joint,.52),w,w*.96),
        station(joint,w*.91,w*.93),station(between(joint,bend,.63),w*.82,w*.80),
        station(bend,w*.80,w*.76),station(between(bend,tip,.72),w*.73,w*.64),
        station(tip,w*.33,w*.30)],24,5,metals.joint));
    for(const [a,b,size] of [[c,joint,1],[joint,bend,.90],[bend,tip,.79]] as const){
      const cover=times(p(.012,.012,.048),near?1:.75);
      frames.push(...molded([station(add(between(a,b,.12),cover),w*.60*size,w*.34),
          station(add(between(a,b,.40),cover),w*.85*size,w*.41),
          station(add(between(a,b,.74),cover),w*.79*size,w*.38),
          station(add(between(a,b,.90),cover),w*.49*size,w*.30)],20,4,plate));
    }
  }
  const thumb=add(palm,p(.001,r*.61,-side*r*.41));
  const hinge=add(thumb,open?p(grip.reach*.16,r*.69,-.042):p(grip.reach*.25,grip.curl*.43,-.047));
  const tip=add(hinge,open?p(grip.reach*.21,r*.37,-.033):p(grip.reach*.09,grip.curl*.48,side*.022));
  frames.push(...molded([station(thumb,r*.30,r*.27),station(between(thumb,hinge,.44),r*.31,r*.29),
      station(hinge,r*.25,r*.24),station(between(hinge,tip,.62),r*.23,r*.22),
      station(tip,r*.11,r*.11)],24,6,metals.joint),
    ...molded([station(add(between(thumb,hinge,.12),p(0,0,.038)),r*.22,r*.12),
      station(add(between(thumb,hinge,.42),p(0,0,.041)),r*.28,r*.15),
      station(add(between(thumb,hinge,.76),p(0,0,.034)),r*.228,r*.11)],20,5,plate));
  return frames;
}

const cache = new Map<string,RelayViewModelRig>();
export function relayViewModelRig(id:RelayArtId,frost:boolean,detail:'dense'|'fallback'='dense'):RelayViewModelRig {
  const key=id+':'+frost+':'+detail;
  const saved=cache.get(key);
  if(saved)return saved;
  const {aim,centerX,centerY,scale,restRoll,near,far}=fit[id];
  const hand=detail==='dense'?detailedGlove:glove;
  const rig={
    mesh:[...weaponMesh(id,frost),...hand(near,frost,true),...(far?hand(far,frost,false):[])],
    aim,centerX,centerY,scale,restRoll,emitter:relayEmitterPoint(id),
  };
  cache.set(key,rig);
  return rig;
}
