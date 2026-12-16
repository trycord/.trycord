import {ROOMS,type BlockingCode,type RoomId,type ScenarioView} from '../../../../backend/src/services/activities/blackout/scenario.mjs';
import type { SceneCamera, SceneFace as Face, ScenePoint as Vec } from './clientSceneTypes';
import {relayMaterial} from './relayMaterials';

type Side='N'|'E'|'S'|'W';
type Solid={x:number;z:number;w:number;d:number};
type Camera=SceneCamera;
export type BlackoutExit={room:RoomId;blocked:BlockingCode|null;at:Vec;yaw:number};
export type BlackoutScene={
  faces:Face[];exits:BlackoutExit[];interaction:Vec|null;cover:Vec|null;ambient:string;fog:string;
  room:RoomId;lamp:boolean;wisp:Vec|null;solids:Solid[];preferred:RoomId|undefined;
};

const HALF_X=6.1,HALF_Z=5.1,CEILING=3.35,EYE=1.64,RADIUS=.24;
const vector=(x:number,y:number,z:number):Vec=>({x,y,z});
const sides:Record<Side,{x:number;z:number;yaw:number;extent:number;span:number}>={
  N:{x:0,z:-1,yaw:Math.PI,extent:HALF_Z,span:HALF_X},
  E:{x:1,z:0,yaw:Math.PI/2,extent:HALF_X,span:HALF_Z},
  S:{x:0,z:1,yaw:0,extent:HALF_Z,span:HALF_X},
  W:{x:-1,z:0,yaw:-Math.PI/2,extent:HALF_X,span:HALF_Z},
};
const layout:Record<RoomId,{doors:Partial<Record<RoomId,Side>>;preferred:RoomId;tone:string}>={
  dock:{doors:{rotunda:'N',service:'W'},preferred:'rotunda',tone:'#75c7bf'},
  rotunda:{doors:{dock:'S',locker:'N',stacks:'E',cloister:'W'},preferred:'locker',tone:'#93bada'},
  locker:{doors:{rotunda:'S',dynamo:'E'},preferred:'dynamo',tone:'#d6af73'},
  dynamo:{doors:{locker:'W',stacks:'S'},preferred:'stacks',tone:'#eab77c'},
  stacks:{doors:{dynamo:'N',rotunda:'W',antechamber:'E'},preferred:'antechamber',tone:'#a2c39f'},
  cloister:{doors:{rotunda:'N',gallery:'E'},preferred:'gallery',tone:'#8fa5c9'},
  gallery:{doors:{cloister:'W',catwalk:'E'},preferred:'catwalk',tone:'#c5a1b6'},
  catwalk:{doors:{gallery:'W',antechamber:'N'},preferred:'antechamber',tone:'#89bfc6'},
  antechamber:{doors:{stacks:'W',catwalk:'S',lens:'E'},preferred:'lens',tone:'#c9a9ee'},
  lens:{doors:{antechamber:'W',service:'S'},preferred:'service',tone:'#e4ac8b'},
  service:{doors:{lens:'N',dock:'W'},preferred:'dock',tone:'#a7c594'},
};
function mix(base:string,tint:string,weight:number){
  const level=(source:string,shift:number)=>(parseInt(source.slice(1),16)>>>shift)&255;
  return '#'+[16,8,0].map(shift=>Math.round(level(base,shift)*(1-weight)+level(tint,shift)*weight)
    .toString(16).padStart(2,'0')).join('');
}
function face(color:string,points:Vec[],emissive=false):Face{return {color,points,...emissive?{emissive}:{}};}
function box(color:string,x:number,y:number,z:number,w:number,h:number,d:number):Face[]{
  const a=vector(x,y,z),b=vector(x+w,y,z),c=vector(x+w,y,z+d),e=vector(x,y,z+d);
  const A=vector(x,y+h,z),B=vector(x+w,y+h,z),C=vector(x+w,y+h,z+d),E=vector(x,y+h,z+d);
  return [face(mix(color,'#000000',.16),[a,b,B,A]),face(color,[b,c,C,B]),face(color,[c,e,E,C]),
    face(mix(color,'#000000',.12),[e,a,A,E]),face(mix(color,'#b3c0c6',.18),[A,B,C,E])];
}
function plane(color:string,x:number,z:number,right:number,bottom:number,y:number):Face{
  return face(color,[vector(x,y,z),vector(right,y,z),vector(right,y,bottom),vector(x,y,bottom)]);
}
function wallPoint(side:Side,u:number,y:number,inset=0){
  const d=sides[side];return vector(d.x*(d.extent+inset)+d.z*u,y,d.z*(d.extent+inset)-d.x*u);
}
function wallPanel(color:string,side:Side,lo:number,hi:number,low:number,high:number,inset=0,emissive=false){
  return face(color,[wallPoint(side,lo,low,inset),wallPoint(side,hi,low,inset),wallPoint(side,hi,high,inset),wallPoint(side,lo,high,inset)],emissive);
}
function hexCylinder(x:number,y:number,z:number,r:number,h:number,color:string,count=8,tip=r):Face[]{
  const ring=(top:boolean)=>Array.from({length:count},(_,i)=>{
    const a=2*Math.PI*i/count;
    return vector(x+Math.cos(a)*(top?tip:r),y+(top?h:0),z+Math.sin(a)*(top?tip:r));
  });
  const a=ring(false),b=ring(true);
  return [...a.map((v,i)=>face(i%2?color:mix(color,'#000000',.17),[v,a[(i+1)%count]!,b[(i+1)%count]!,b[i]!])),
    face(mix(color,'#a2b3bf',.22),b)];
}
function lensRing(x:number,y:number,z:number,r:number,wide:number,color:string,count=14):Face[]{
  const polar=(i:number,rad:number)=>{const a=i/count*Math.PI*2;return vector(x+Math.cos(a)*rad,y+Math.sin(a)*rad,z);};
  return Array.from({length:count},(_,i)=>face(color,[polar(i,r),polar(i+1,r),polar(i+1,r-wide),polar(i,r-wide)]));
}
function wispMesh(at:Vec,pursuing:boolean):Face[]{
  const faces:Face[]=[];
  for(let i=0;i<8;i++){
    const a=i/8*Math.PI*2,b=(i+1)/8*Math.PI*2;
    const ring=(angle:number,r:number,y:number,d=0)=>vector(at.x+Math.cos(angle)*r+d,y,at.z+Math.sin(angle)*r);
    const low=.23+i%3*.19;
    faces.push(face(i%2?'#17232d':'#25333d',[ring(a,.56,low),ring(b,.49,low+.09),ring(b,.28,1.72,.10),ring(a,.28,1.72,.10)]));
    faces.push(face(i%2?'#25323c':'#192631',[ring(a,.28,1.72,.10),ring(b,.28,1.72,.10),ring(b,.13,2.31,.08),ring(a,.13,2.31,.08)]));
    if(i%2===0)faces.push(face(pursuing?'#c29779':'#9cb7b5',[
      ring(a,.302,1.83,.083),ring(b,.302,1.83,.083),ring(b,.293,1.88,.083),ring(a,.293,1.88,.083)],true));
  }
  return faces;
}

export function buildBlackoutScene(view:ScenarioView):BlackoutScene{
  const room=view.player,config=layout[room],source=ROOMS[room],lit=source.lit?(view.power?.68:.47):view.power?.26:.13;
  const tone=config.tone,fog=mix('#091522',tone,lit*.10),ambient=mix('#0e1821',tone,lit*.18);
  const wall=mix('#121d27',tone,lit*.44),dark=mix('#15232d',tone,lit*.21),rail=mix('#243140',tone,lit*.37);
  const floor=mix('#142229',tone,lit*.18),floorLight=mix(floor,tone,.12),tag=mix(tone,'#19232c',source.lit?.21:.44);
  const exits=view.exits.map(exit=>{
    const side=config.doors[exit.room];
    if(!side)throw new Error('Unmapped Nightglass doorway: '+room+'-'+exit.room);
    return {...exit,at:wallPoint(side,0,0),yaw:sides[side].yaw};
  });
  const faces:Face[]=[],solids:Solid[]=[];
  for(let ix=0;ix<8;ix++)for(let iz=0;iz<7;iz++){
    const x=-HALF_X+ix*HALF_X/4,z=-HALF_Z+iz*(2*HALF_Z/7),n=(ix*23+iz*5)%9;
    faces.push({...plane(mix(floor,'#080e13',n*.019),x,z,x+HALF_X/4-.013,z+2*HALF_Z/7-.013,0),
      normal:vector(0,1,0),material:room==='catwalk'||room==='service'?relayMaterial.tread:relayMaterial.concrete});
  }
  faces.push(plane(ambient,-HALF_X,-HALF_Z,HALF_X,HALF_Z,CEILING));
  for(let i=-5;i<6;i+=2){
    faces.push(...box(dark,i,3.06,-HALF_Z,.11,.29,HALF_Z*2));
    faces.push(...box(tag,i+.11,3.015,-3.45,.025,.048,.81));
  }
  for(const [side,d] of Object.entries(sides) as [Side,typeof sides[Side]][]){
    const exit=exits.find(entry=>entry.yaw===d.yaw),gap=exit?1.08:0;
    for(const sign of [-1,1]){
      const lo=sign<0?-d.span:gap,hi=sign<0?-gap:d.span,length=hi-lo;
      for(let i=0;i<Math.ceil(length/1.5);i++){
        const a=lo+i*1.5,b=Math.min(hi,a+1.5);
        faces.push({...wallPanel(i%2?wall:dark,side,a,b,0,CEILING),normal:vector(-d.x,0,-d.z),
          material:room==='cloister'||room==='rotunda'?relayMaterial.concrete:relayMaterial.steel},
          wallPanel(rail,side,a,b,.09,.16,-.016),wallPanel(mix(rail,dark,.24),side,a,b,1.08,1.11,-.016));
        if(b>a+.22)faces.push(wallPanel(mix(wall,'#090e13',.27),side,a+.071,a+.097,.17,3.02,-.023));
      }
    }
    if(!exit)continue;
    faces.push(wallPanel(wall,side,-gap,gap,2.48,CEILING));
    const marker=exit.blocked?'#c88062':tag,opening=exit.blocked?mix('#764132',ambient,.55):'#101a26';
    for(const sign of [-1,1]){
      const edge=gap*sign;
      faces.push(face(dark,[wallPoint(side,edge,0),wallPoint(side,edge,0,1.35),
        wallPoint(side,edge,2.48,1.35),wallPoint(side,edge,2.48)]),
        wallPanel(rail,side,edge-.12,edge+.12,0,2.52,-.018),
        wallPanel(marker,side,edge-.062,edge+.062,.40,2.33,-.029,true));
    }
    const lintel=wallPanel(marker,side,-.89,.89,2.58,2.82,-.024,true);
    lintel.mark=ROOMS[exit.room].name.toUpperCase();faces.push(lintel);
    faces.push(wallPanel(opening,side,-gap,gap,0,2.48,exit.blocked?.025:1.34));
    faces.push(face(floorLight,[wallPoint(side,-gap,.015),wallPoint(side,gap,.015),
      wallPoint(side,gap,.015,1.35),wallPoint(side,-gap,.015,1.35)]));
    if(exit.blocked)for(let y=.35;y<2.35;y+=.31)faces.push(wallPanel(rail,side,-.85,.85,y,y+.025,.020));
    for(const sign of [-1,1])faces.push(face(exit.blocked?opening:floorLight,[
      wallPoint(side,.68*sign,.022,-.12),wallPoint(side,.74*sign,.022,-.12),
      wallPoint(side,.74*sign,.022,-1.7),wallPoint(side,.68*sign,.022,-1.7)]));
  }
  function furniture(x:number,z:number,w:number,h:number,d:number,color=rail,base=0){
    faces.push(...box(color,x,base,z,w,h,d));
    if(base<EYE&&h+base>.31)solids.push({x,z,w,d});
  }
  const cover=source.cover?vector(-3.64,0,2.86):null;
  if(cover){
    const c=room==='cloister'?dark:rail;
    furniture(-4.82,1.65,2.26,1.6,.64,c);
    faces.push(...box(mix(c,tone,.12),-4.77,1.60,1.68,2.17,.08,.56));
    for(let i=0;i<8;i++)faces.push(...box(dark,-4.7+i*.26,.39,2.29,.17,.89,.025));
    faces.push(...box(mix(tag,'#0e1820',.38),-4.62,.15,2.30,.42,.046,.026));
  }
  const interaction=view.interaction?vector(3.66,1.08,-2.62):null;
  const amber=mix('#d6a168',tone,.33);
  switch(room){
    case 'dock':
      furniture(2.84,-3.82,2.04,.93,2.08,dark);
      faces.push(...box(rail,2.92,.94,-3.73,1.9,.45,1.86),...lensRing(3.81,1.22,-1.81,.66,.16,view.core?tag:rail,12));
      for(let i=0;i<6;i++)faces.push(plane(amber,1.17+i*.48,-3.7,1.39+i*.48,-3.53,.031));
      break;
    case 'rotunda':
      for(const x of [-4.3,4.3])for(const z of [-3.35,3.35]){
        faces.push(...hexCylinder(x,0,z,.47,.16,rail),...hexCylinder(x,.16,z,.29,3.05,dark,8,.52));
        solids.push({x:x-.31,z:z-.31,w:.62,d:.62});
      }
      faces.push(...hexCylinder(0,3.1,0,2.55,.19,rail,16));
      for(let i=0;i<12;i++){
        const a=i/6*Math.PI;
        faces.push(...box(tag,Math.cos(a)*2.02-.06,3.04,Math.sin(a)*2.02-.06,.12,.08,.12));
      }
      break;
    case 'locker':
      for(let i=0;i<4;i++){
        furniture(2.69+i*.58,-3.46,.53,1.76,.58,i%2?wall:rail);
        faces.push(...box(dark,2.77+i*.58,.56,-2.86,.34,.041,.018));
      }
      furniture(3.08,-2.77,1.07,.89,.79,dark);
      if(!view.spindle&&!view.power)faces.push(...hexCylinder(3.64,.9,-2.45,.19,.3,amber,7,.10));
      break;
    case 'dynamo':
      furniture(2.69,-3.52,2.07,.77,1.68,dark);
      for(let i=0;i<4;i++)faces.push(...lensRing(3.75,1.38,-2.9+i*.23,.68,.11,view.power?tag:rail));
      faces.push(...hexCylinder(3.75,.78,-2.43,.2,1.38,view.power?tag:dark));
      break;
    case 'stacks':
      for(const z of [-3.66,2.65])for(let i=0;i<3;i++){
        const x=2.56+i*.72;
        furniture(x,z,.63,2.18,.87,dark);
        for(let l=0;l<4;l++)faces.push(...box(l%2?rail:wall,x+.06,.32+l*.43,z+.88,.45,.24,.036));
      }
      faces.push(...box(view.seal?tag:amber,3.41,1.09,-2.75,.45,.095,.15));
      break;
    case 'cloister':
      for(const x of [-4.3,4.3])for(const z of [-2.64,.69,3.25]){
        if(x<0&&z>0)continue;
        faces.push(...hexCylinder(x,0,z,.45,2.18,wall,8,.31),...hexCylinder(x,2.18,z,.46,.88,rail,8,.72));
        solids.push({x:x-.4,z:z-.4,w:.8,d:.8});
      }
      break;
    case 'gallery':
      for(const z of [-3.93,3.4])for(let i=0;i<8;i++){
        const x=-4.5+i*1.18,d=i%3*.08;
        furniture(x,z,.66,1.58+d,.41,i%2?rail:wall);
        faces.push(...box(dark,x+.15,1.59+d,z+.05,.36,.25,.31));
      }
      break;
    case 'catwalk':
      for(const z of [-2.38,2.38])for(const [lo,hi] of [[-5.7,-1.23],[1.23,5.7]]){
        const left=lo!,right=hi!;
        furniture(left,z,right-left,.09,.067,rail,1.03);
        for(let x=left;x<right;x+=.83)faces.push(...box(rail,x,0,z,.046,1.10,.046));
      }
      for(let i=-4;i<=4;i++)faces.push(plane(floorLight,i*.99,-1.74,i*.99+.35,1.74,.025));
      break;
    case 'antechamber':
      for(const z of [-3.9,3.5])for(const x of [-4.27,4.27]){
        furniture(x-.34,z-.29,.68,.69,.65,rail);
        faces.push(...hexCylinder(x,.68,z,.49,1.48,mix(wall,tone,.24),6,.065),...hexCylinder(x,2.16,z,.063,.34,tag,6,.006));
      }
      break;
    case 'lens':
      furniture(2.85,-3.38,1.77,.68,1.53,rail);
      faces.push(...hexCylinder(3.73,.68,-2.63,.67,.4,dark));
      for(let i=0;i<3;i++)faces.push(...lensRing(3.74,1.38,-2.64+i*.11,.69,.074,view.core?rail:tag));
      if(!view.core)faces.push(...hexCylinder(3.74,1.18,-2.54,.34,.31,amber,8,.042));
      break;
    case 'service':
      for(let i=0;i<3;i++)furniture(2.78+i*.66,-3.29,.61,.72,.91,i%2?rail:dark);
      if(!view.reserveTaken)for(let i=0;i<4;i++)faces.push(...hexCylinder(3.25+i*.23,.73,-2.76,.1,.33,tag,6));
      faces.push(...box(rail,2.85,2.25,-3.47,1.9,.28,.18));
      break;
  }
  let wisp:Vec|null=null;
  const cue=view.threatCue;
  if(cue?.kind==='sighted'){
    const gate=exits.find(exit=>exit.room===cue.room&&!exit.blocked);
    if(cue.room===room){
      const look=exits.find(exit=>exit.room===config.preferred)??exits[0];
      const yaw=look?.yaw??0;
      wisp=vector(Math.sin(yaw)*2.87+Math.cos(yaw)*.42,0,Math.cos(yaw)*2.87-Math.sin(yaw)*.42);
    }else if(gate)wisp=vector(gate.at.x+Math.sin(gate.yaw)*.53,0,gate.at.z+Math.cos(gate.yaw)*.53);
    if(wisp)faces.push(...wispMesh(wisp,cue.mode==='pursue'));
  }
  return {faces,exits,interaction,cover,ambient,fog,room,wisp,lamp:view.lamp&&view.charge>0,solids,preferred:config.preferred};
}

export function blackoutCanStand(scene:BlackoutScene,x:number,z:number){
  return Number.isFinite(x)&&Number.isFinite(z)&&Math.abs(x)<=HALF_X-RADIUS&&Math.abs(z)<=HALF_Z-RADIUS&&
    scene.solids.every(s=>x<s.x-RADIUS||x>s.x+s.w+RADIUS||z<s.z-RADIUS||z>s.z+s.d+RADIUS);
}
export function blackoutStart(scene:BlackoutScene,cameFrom?:RoomId):Camera{
  const entry=scene.exits.find(e=>e.room===cameFrom);
  const exit=scene.exits.find(e=>e.room===scene.preferred)??scene.exits[0];
  if(entry)return {player:vector(entry.at.x-Math.sin(entry.yaw)*1.12,EYE,
    entry.at.z-Math.cos(entry.yaw)*1.12),yaw:entry.yaw+Math.PI,pitch:0};
  return {player:vector(0,EYE,0),yaw:exit?.yaw??0,pitch:0};
}
export function blackoutCoverCamera(scene:BlackoutScene):Camera|null{
  const c=scene.cover;
  return c?{player:vector(c.x,.79,c.z),yaw:Math.PI-.4,pitch:.04}:null;
}
const lampLighting=new WeakMap<BlackoutScene,{key:string;faces:Face[]}>();
export function lightBlackoutScene(scene:BlackoutScene,camera:Camera):Face[]{
  if(!scene.lamp)return scene.faces;
  // Avoid rebuilding a static GPU mesh for subpixel camera movements.
  const quantize=(n:number,step:number)=>Math.round(n/step)*step;
  const px=quantize(camera.player.x,.30),py=quantize(camera.player.y,.16),pz=quantize(camera.player.z,.30);
  const yaw=quantize(camera.yaw,.08),pitch=quantize(camera.pitch,.08),key=[px,py,pz,yaw,pitch].join(':');
  const cached=lampLighting.get(scene);
  if(cached?.key===key)return cached.faces;
  const beamX=Math.sin(yaw)*Math.cos(pitch),beamY=Math.sin(pitch),beamZ=Math.cos(yaw)*Math.cos(pitch);
  const faces=scene.faces.map(f=>{
    if(f.emissive)return f;
    const sum=f.points.reduce((v,p)=>vector(v.x+p.x,v.y+p.y,v.z+p.z),vector(0,0,0));
    const x=sum.x/f.points.length-px,y=sum.y/f.points.length-py,z=sum.z/f.points.length-pz;
    const distance=Math.hypot(x,y,z);
    if(distance<=.1||distance>9)return f;
    const cos=(x*beamX+y*beamY+z*beamZ)/distance;
    const glow=Math.max(0,Math.min(1,(cos-.77)/.22))*Math.max(0,1-distance/11)*.48;
    return glow>.015?{...f,color:mix(f.color,'#e4ceaa',glow)}:f;
  });
  lampLighting.set(scene,{key,faces});return faces;
}
