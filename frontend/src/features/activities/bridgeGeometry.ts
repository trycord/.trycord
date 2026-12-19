import type { MeshDetail } from './clientMeshLod';
import type { SceneCamera, SceneFillLight, SceneFace as Face, ScenePoint as Vec } from './clientSceneTypes';
import type { Assignment, Ship, Station } from './bridgeSimulation';
import { bridgeCoolingReading,initialBridgeCoolingPose,type BridgeCoolingPose } from './bridgeCoolingMotion';
import { relayMaterial } from './relayMaterials';

const v=(x:number,y:number,z:number):Vec=>({x,y,z});
const quad=(color:string,points:Vec[],material?:Face['material']):Face=>({color,points,material});
const box=(x:number,y:number,z:number,w:number,h:number,d:number,colors:string[],material?:Face['material']):Face[]=>{
  const [a,b,c,e]=[v(x,y,z),v(x+w,y,z),v(x+w,y,z+d),v(x,y,z+d)];
  const [A,B,C,E]=[v(x,y+h,z),v(x+w,y+h,z),v(x+w,y+h,z+d),v(x,y+h,z+d)];
  return [[a,b,B,A],[b,c,C,B],[c,e,E,C],[e,a,A,E],[A,B,C,E],[e,c,b,a]].map(
    (points,i)=>quad(colors[i%colors.length]!,points,material));
};
export const stationPositions=[
  {id:'captain',x:0,z:2.55,px:0,pz:1.46,yaw:0,tint:'#f6aa7f'},
  {id:'navigation',x:-2.06,z:6.16,px:-2.06,pz:5.06,yaw:0,tint:'#79ebd8'},
  {id:'tactical',x:2.06,z:6.16,px:2.06,pz:5.06,yaw:0,tint:'#f4a27e'},
  {id:'engineering',x:-4.68,z:2.6,px:-3.45,pz:2.6,yaw:-Math.PI/2,tint:'#eccf8c'},
  {id:'science',x:4.68,z:2.6,px:3.45,pz:2.6,yaw:Math.PI/2,tint:'#aaadef'},
  {id:'comms',x:3.02,z:-.05,px:3.02,pz:1.07,yaw:Math.PI,tint:'#85caf7'},
] as const satisfies readonly {id:Station;x:number;z:number;px:number;pz:number;yaw:number;tint:string}[];

function stationTransform(s:(typeof stationPositions)[number],p:Vec):Vec{
  const c=Math.cos(s.yaw),n=Math.sin(s.yaw);
  return v(s.x+p.x*c+p.z*n,p.y,s.z-p.x*n+p.z*c);
}
const transformFaces=(faces:Face[],fn:(p:Vec)=>Vec)=>faces.map(face=>({...face,points:face.points.map(fn)}));
function stationMeshes(s:(typeof stationPositions)[number]){
  const mesh=[
    ...box(-.94,0,-.12,1.88,.18,.79,['#27313e','#394757','#202d3b']),
    ...box(-.68,.17,-.04,1.36,.65,.53,['#2e3946','#242e3a','#4c5766'],relayMaterial.alloy),
    ...box(-1.04,.78,-.29,2.08,.12,.87,['#526575','#253a4a','#616d7c'],relayMaterial.alloy),
    quad('#1d2b37',[v(-.96,.9,-.15),v(.96,.9,-.15),v(.73,1.34,.54),v(-.73,1.34,.54)]),
    ...box(-.45,.09,-.91,.90,.09,.49,['#263d4a','#587487']),
    ...box(-.37,.19,-.84,.74,.34,.37,['#314c59','#283948']),
    ...box(-.46,.50,-.92,.92,.19,.61,['#28313f','#4b5c69','#2c3c4a']),
    ...box(-.49,.62,-.91,.98,.17,.13,['#46596a','#2c3b4c']),
    ...box(-.39,.66,-.91,.78,.62,.14,['#526272','#26323e','#354a54']),
    ...box(-.24,1.26,-.92,.48,.12,.16,['#586f7d','#26343f']),
  ];
  for(const x of [-.8,-.52,.52,.80])mesh.push(quad(s.tint,[v(x,.906,-.256),v(x+.09,.906,-.256),v(x+.09,.906,-.215),v(x,.906,-.215)]));
  return transformFaces(mesh,p=>stationTransform(s,p));
}

export function makeBridgeDeck():Face[]{
  const faces:Face[]=[];
  const hull='#293b4b', shadow='#182735', trim='#567082';
  for(let z=-2;z<8;z+=1.45)for(let x=-5.7;x<5.7;x+=1.9){
    const c=((Math.round((z+2)/1.45)+Math.round((x+5.7)/1.9))%2)?'#2a3543':'#324250';
    faces.push(quad(c,[v(x,0,z),v(Math.min(5.7,x+1.88),0,z),v(Math.min(5.7,x+1.88),0,Math.min(8,z+1.43)),v(x,0,Math.min(8,z+1.43))],relayMaterial.tread));
  }
  faces.push(quad('#273949',[v(-5.7,3.55,-2),v(5.7,3.55,-2),v(5.7,3.55,8),v(-5.7,3.55,8)],relayMaterial.alloy));
  for(let z=-1.98;z<8;z+=2){
    for(const sign of [-1,1]){
      const x=sign*5.7,X=sign*4.82,z1=Math.min(8,z+1.97);
      faces.push(quad(hull,[v(x,.25,z),v(x,.25,z1),v(x,2.47,z1),v(x,2.47,z)],relayMaterial.alloy),quad(shadow,[v(x,2.47,z),v(x,2.47,z1),v(X,3.55,z1),v(X,3.55,z)],relayMaterial.alloy));
      const bx=sign>0?5.23:-5.56;
      faces.push(...box(bx,0,z,.33,2.65,.24,[trim,shadow,'#384b59']));
      faces.push(...box(bx,.08,z+.34,.33,.32,1.14,[shadow,hull,'#2c4354']));
      faces.push(...box(sign>0?4.7:-4.85,3.33,z+.3,.15,.11,1.18,['#88d0de','#4f8294']));
      faces.push(...box(sign>0?.77:-.82,.006,z+.37,.055,.009,1.16,['#738899','#a0b6bf']));
    }
    faces.push(...box(-4.84,3.31,z,9.68,.23,.17,['#344c5c','#4f6979','#243747']));
  }
  faces.push(...box(-5.7,0,-2.14,11.4,3.6,.18,[hull,shadow,trim],relayMaterial.alloy));
  // A sealed inset hatch, independently modeled trim and a station-side panel.
  faces.push(...box(-1.05,0,-1.92,2.1,2.78,.10,['#576a78',trim,hull]),
    ...box(-.81,.06,-1.795,1.62,2.49,.11,['#1e2b3a','#313c4b','#506574'],relayMaterial.steel),
    ...box(-.03,.12,-1.68,.06,2.33,.012,['#8195a2']),
    ...box(1.25,1.15,-1.84,.33,.55,.13,['#24303b','#4a6f80']),
    ...box(1.31,1.44,-1.68,.21,.15,.016,['#6dd9ce']));
  // Forward wall deliberately leaves aperture open. Interior depth and exterior
  // objects share the same depth buffer rather than layering a postcard on top.
  faces.push(...box(-5.7,0,7.88,11.4,.78,.32,[shadow,trim,'#354d60']),
    ...box(-5.7,3.05,7.88,11.4,.55,.32,[shadow,trim,'#385766']),
    ...box(-5.7,.78,7.91,1.16,2.27,.28,[hull,shadow,trim]),
    ...box(4.54,.78,7.91,1.16,2.27,.28,[hull,shadow,trim]));
  for(const x of [-4.56,4.40])faces.push(...box(x,.76,7.70,.16,2.52,.23,[trim,hull,'#9cc1c6']));
  faces.push(...box(-4.56,.76,7.70,9.12,.068,.20,['#72bbc7',hull,trim]),
    ...box(-4.56,3.0,7.70,9.12,.064,.20,['#6094a5',hull,trim]));
  for(const s of stationPositions)faces.push(...stationMeshes(s));
  return faces;
}

const palette=['#385976','#436882','#608497','#688ca1','#7f9f9e','#496e84','#577b8d'];
function sphere(x:number,y:number,z:number,r:number,colors:string[],bands=8,slices=14):Face[]{
  const points=(a:number,b:number)=>v(x+r*Math.sin(a)*Math.cos(b),y+r*Math.cos(a),z+r*Math.sin(a)*Math.sin(b));
  const result:Face[]=[];
  for(let j=0;j<bands;j++)for(let i=0;i<slices;i++){
    const a=j*Math.PI/bands,b=(j+1)*Math.PI/bands,c=i*2*Math.PI/slices,d=(i+1)*2*Math.PI/slices;
    const theta=(c+d)*.5,phi=(a+b)*.5;
    const lit=.6+.34*Math.max(0,-Math.cos(theta)*Math.sin(phi)+Math.cos(phi)*.34);
    const color=parseInt(colors[(i+2*j)%colors.length]!.slice(1),16);
    const shaded=[color>>16&255,color>>8&255,color&255].map(channel=>Math.round(channel*lit).toString(16).padStart(2,'0')).join('');
    result.push(quad('#'+shaded,[points(a,c),points(a,d),points(b,d),points(b,c)]));
  }
  return result;
}
const stars=Array.from({length:104},(_,i)=>{
  const x=((i*2987)%211)-105,y=((i*5651)%155)-56,z=89+((i*71)%58),r=i%9===0?.35:.15;
  return {...quad(i%3===0?'#99b6d2':'#48637b',[v(x-r,y-r,z),v(x+r,y-r,z),v(x+r,y+r,z),v(x-r,y+r,z)]),emissive:true};
});
const planet=sphere(15,9,47,10,palette,14,24);
const moon=sphere(-15,8,33,2.0,['#616a79','#91939b','#787987'],5,9);
const rocks=Array.from({length:15},(_,i)=>sphere(((i*19)%29)-14,((i*7)%13)-4,20+(i*11)%38,.34+(i%5)*.24,
  ['#695750','#4d545e','#626578'],4,6)).flat();
export const bridgeScene=[...makeBridgeDeck(),...stars,...planet,...moon,...rocks];

function hullVessel(harbor:boolean):Face[]{
  if(harbor)return [
    ...box(-3.9,-.28,-1.22,7.8,.55,2.44,['#739191','#597786','#9cadab']),
    ...box(-1.12,-.72,-.97,2.24,1.92,1.5,['#2c4958','#5a7783','#7c9fa7']),
    ...box(-3.4,.12,-.92,1.9,.75,1.7,['#638292','#7c9fa7','#85a9af']),
    ...box(1.45,.12,-.92,1.9,.75,1.7,['#638292','#7c9fa7','#85a9af']),
    ...box(-.72,.45,-1.25,1.44,.36,.15,['#1b2e3b','#455869']),
    ...box(-.54,.47,-1.28,1.06,.165,.04,['#b1d6de']),
  ];
  return [
    ...box(-.61,-.28,-1,1.22,.56,2,['#977e65','#5f6c73','#b4a189']),
    ...box(-.75,-.19,-.78,.12,.39,1.36,['#486780','#303e4d','#7a8a91']),
    ...box(.63,-.19,-.78,.12,.39,1.36,['#486780','#303e4d','#7a8a91']),
    ...box(-.38,.29,-.53,.76,.19,1.12,['#527783','#9eb1b0','#728c9a']),
    ...box(-.33,.04,-1.04,.66,.23,.06,['#99d6dc','#4c6078']),
  ];
}
// Tapered cross-sections use distinct top, side and underside panels rather
// than finer subdivisions of the same flat silhouette. The extra deck
// modules and engine collars disappear entirely at lower quality.
function hullSection(sections:readonly [z:number,width:number,low:number,high:number][],colors:readonly string[]):Face[]{
  const profiles=sections.map(([z,w,y0,y1])=>{
    const d=(y1-y0)*.24;
    return [v(-w*.74,y0,z),v(w*.74,y0,z),v(w,y0+d,z),v(w,y1-d,z),
      v(w*.72,y1,z),v(-w*.72,y1,z),v(-w,y1-d,z),v(-w,y0+d,z)];
  });
  const panels:Face[]=[];
  for(let i=1;i<profiles.length;i++){
    const a=profiles[i-1]!,b=profiles[i]!;
    for(let j=0;j<a.length;j++){
      const n=(j+1)%a.length;
      panels.push(quad(colors[j%colors.length]!,[a[j]!,a[n]!,b[n]!,b[j]!],relayMaterial.alloy));
    }
  }
  panels.push(quad(colors[0]!,profiles[0]!.slice().reverse()),quad(colors[1]!,profiles.at(-1)!));
  return panels;
}
function detailedVessel(harbor:boolean):Face[]{
  const paint=harbor?['#405b67','#65848d','#557680','#94aaa9']:['#435664','#72818a','#85796b','#b6a58f'];
  const main=hullSection(harbor
    ?[[-1.40,2.4,-.17,.23],[-.65,3.90,-.27,.52],[.90,3.70,-.34,.53],[1.28,2.93,-.22,.47]]
    :[[-1.1,.37,-.13,.19],[-.60,.65,-.27,.36],[.48,.68,-.30,.42],[1.10,.50,-.20,.35]],paint);
  if(harbor){
    main.push(...hullSection([[-.99,.70,.34,1.10],[-.24,1.14,.36,1.42],[.49,.95,.45,1.24],[.72,.59,.37,.98]],paint));
    for(const x of [-2.64,2.64]){
      const pod=hullSection([[-1.12,.40,.19,.56],[-.55,.72,.10,.87],[.65,.67,.07,.83],[1.21,.48,.12,.65]],paint);
      main.push(...transformFaces(pod,p=>v(x+p.x,p.y,p.z)));
      main.push(...box(x-.33,.34,-1.15,.66,.08,.04,['#a7d6de']));
      for(let i=0;i<4;i++)main.push(...box(x-.35+i*.2,.824,.12,.11,.08,.48,['#253e48','#607e8a']));
    }
    for(let i=0;i<5;i++)main.push(...box(-.59+i*.25,.70,-1.00,.15,.13,.04,['#b1d6de']));
  }else{
    for(const x of [-.61,.61]){
      const nacelle=hullSection([[-.59,.12,-.12,.12],[-.22,.19,-.20,.25],[.64,.18,-.21,.23],[1.14,.14,-.17,.18]],paint);
      main.push(...transformFaces(nacelle,p=>v(x+p.x,p.y,p.z)));
      main.push(...box(x-.076,-.026,1.14,.152,.08,.044,['#83c8d7']));
    }
    main.push(...hullSection([[-.69,.23,.17,.33],[-.38,.35,.27,.54],[.28,.30,.34,.58],[.49,.20,.31,.45]],paint));
    for(let i=0;i<3;i++)main.push(...box(-.24+i*.18,.105,-1.115,.11,.064,.03,['#a9dce4']));
    for(let i=0;i<4;i++)main.push(...box(-.29+i*.15,.555,.025,.08,.055,.28,['#293f4a','#66818b']));
  }
  return main;
}
const harborMeshes=[hullVessel(true).slice(0,12),hullVessel(true),detailedVessel(true)];
const distressMeshes=[hullVessel(false).slice(0,6),hullVessel(false),detailedVessel(false)];
export function bridgeVesselPlacement(ship:Pick<Ship,'phase'|'leg'|'course'>){
  const harbor=ship.phase==='return'||ship.phase==='docking'||ship.phase==='won';
  const progress=ship.phase==='signal'?0:Math.min(1,ship.leg);
  const x=ship.course==='sheltered'?Math.sin(progress*Math.PI)*2.8:0;
  return {harbor,at:v(x,1.3,harbor?33-progress*18:30-progress*16)};
}
const emergencyFill:SceneFillLight={position:v(0,2.38,4.1),radius:5.7,color:[1,.19,.075],strength:.34};
export const bridgeOnEmergency=(ship:Pick<Ship,'heat'|'hull'>)=>ship.hull<35||ship.heat>88;
export const bridgeFill=(ship:Pick<Ship,'heat'|'hull'>)=>bridgeOnEmergency(ship)?emergencyFill:undefined;
function coolingBayFaces(ship:Ship, pose:BridgeCoolingPose):Face[]{
  const {units,hot}=bridgeCoolingReading(ship);
  const x=.33,z=.205,rad=.245;
  const surface=(xi:number,zi:number,raise=0)=>v(xi,1.215+(zi-z)*.64+raise,zi);
  const slab=(color:string,a:number,b:number,c:number,d:number,raise:number,emit=false):Face=>
    ({...quad(color,[surface(a,c,raise),surface(b,c,raise),surface(b,d,raise),surface(a,d,raise)]),emissive:emit});
  const polar=(angle:number,r:number,raise:number)=>surface(x+Math.cos(angle)*r,z+Math.sin(angle)*r,raise);
  const hex=(color:string,r:number,raise:number,count:number)=>quad(color,Array.from({length:count},(_,i)=>
    polar(i*Math.PI*2/count,r,raise)));
  const faces=[
    slab('#263743',.025,.635,-.101,.511,.014),slab('#74828a',.040,.620,-.086,.496,.022),
    slab('#16232a',.058,.602,-.069,.477,.026),hex('#0d1720',rad,.034,12),
  ];
  for (let k=0;k<8;k++){
    const a=pose.rotation+k*Math.PI/4;
    faces.push(quad(k%2===0?'#99a9ab':'#69868b',[
      polar(a-.17,.057,.044),polar(a+.10,rad*.86,.047),
      polar(a+.32,rad*.86,.047),polar(a+.19,.064,.044),
    ]));
  }
  faces.push(hex('#686e6c',.060,.056,8),hex('#24333a',.033,.061,6));
  const opening=rad*pose.opening;
  // Twin flush shutters uncover the fan as cooling is allocated to the bus.
  faces.push(slab('#4d6270',x-rad,x-opening,z-rad,z+rad,.08),
    slab('#3e5061',x+opening,x+rad,z-rad,z+rad,.08));
  for (let i=0;i<4;i++){
    const left=.081+i*.082;
    faces.push(slab(i<units?(hot?'#ff8b67':'#75d9cb'):'#405260',left,left+.054,.421,.45,.087,i<units));
  }
  return faces;
}
export function bridgeActors(ship:Ship, assignments:Assignment, detail:MeshDetail=1,cooling=initialBridgeCoolingPose(ship)):Face[]{
  const {harbor,at}=bridgeVesselPlacement(ship);
  const mesh=(harbor?harborMeshes:distressMeshes)[detail]!;
  const all=transformFaces(mesh,p=>v(p.x+at.x,p.y+at.y,p.z+at.z));
  for(const s of stationPositions){
    const bus=s.id==='navigation'?'drive':s.id==='tactical'?'shield':s.id==='engineering'?'cooling':'comms';
    const powered=ship.power[bus]>0;
    const status=powered?(bridgeOnEmergency(ship)?'#ce613b':s.tint):'#38454d';
    const bank=(color:string,x1:number,x2:number,z1:number,z2:number,lift=0,emit=false):Face=>{
      const y=(z:number)=>.915+(z+.15)*.64+lift;
      return {...quad(color,[v(x1,y(z1),z1),v(x2,y(z1),z1),v(x2,y(z2),z2),v(x1,y(z2),z2)]),emissive:emit};
    };
    all.push(...transformFaces([
      bank('#385268',-.66,.66,-.13,.53),
      bank(powered?'#142d3e':'#101d2b',-.62,.62,-.09,.49,.008),
      bank(powered?'#233b4a':'#182430',-.59,-.20,-.06,.43,.015),
      bank(powered?'#233b4a':'#182430',.29,.58,-.06,.43,.015),
      bank(status,-.54,-.27,.34,.373,.027,powered),
      bank(status,.32,.54,.34,.373,.027,powered),
      ...Array.from({length:5},(_,i)=>{
        const x=-.145+i*.077;
        return bank(i<(ship.power[bus]??0)?status:'#2e4657',x,x+.045,-.035,.10+i*.045,.026,powered&&i<(ship.power[bus]??0));
      }),
      ...Array.from({length:6},(_,i)=>bank(i%3===0?status:'#344e62',
        -.54+(i%3)*.10,-.48+(i%3)*.10,-.02+Math.floor(i/3)*.11,.02+Math.floor(i/3)*.11,.026,powered&&i%3===0)),
    ],p=>stationTransform(s,p)));
    if(s.id==='engineering')all.push(...transformFaces(coolingBayFaces(ship,cooling),p=>stationTransform(s,p)));
    if(assignments[s.id]==='crew'){
      all.push(...transformFaces([
        ...box(-.26,.71,-.53,.52,.52,.30,['#263949','#475b6d','#627582']),
        ...box(-.18,1.21,-.51,.36,.32,.34,['#5b7885','#334d5e','#6b7f88']),
        ...box(-.12,1.30,-.16,.24,.055,.014,[s.tint]),
        ...box(-.39,.88,-.5,.14,.23,.42,['#435567','#2b3c4d']),
        ...box(.25,.88,-.5,.14,.23,.42,['#435567','#2b3c4d']),
      ],p=>stationTransform(s,p)));
    }
  }
  return all;
}

export type BridgeCamera=SceneCamera;
export const defaultBridgeCamera=():BridgeCamera=>({player:v(0,1.74,-.85),yaw:0,pitch:.012});
export function focusBridgeStation(id:Station):BridgeCamera{
  const s=stationPositions.find(station=>station.id===id)!;
  return {player:v(s.px,1.72,s.pz),yaw:s.yaw,pitch:-.08};
}
const blocked=(x:number,z:number)=>Math.abs(x)>5.33||z< -1.67||z>7.44||stationPositions.some(s=>{
  const eye=v(x-s.x,0,z-s.z),c=Math.cos(s.yaw),n=Math.sin(s.yaw);
  const X=eye.x*c-eye.z*n,Z=eye.x*n+eye.z*c;
  // Actual desk and chair footprints, leaving travel lanes around the stations.
  return Math.abs(X)<1.17&&Z>-.45&&Z<.70 || Math.abs(X)<.58&&Z> -1.05&&Z<-.46;
});
export function walkBridge(camera:BridgeCamera,forward:number,right:number,dt:number):BridgeCamera{
  const step=Math.min(.06,Math.max(0,dt))*3.15/Math.max(1,Math.hypot(forward,right));
  const dx=(Math.sin(camera.yaw)*forward+Math.cos(camera.yaw)*right)*step;
  const dz=(Math.cos(camera.yaw)*forward-Math.sin(camera.yaw)*right)*step;
  let {x,y,z}=camera.player;
  if(!blocked(x+dx,z))x+=dx;
  if(!blocked(x,z+dz))z+=dz;
  return {...camera,player:v(x,y,z)};
}
export function nearbyBridgeStation(camera:BridgeCamera):Station|undefined{
  const {x,z}=camera.player;let closest=1.46,match:Station|undefined;
  for(const s of stationPositions){
    const d=Math.hypot(s.x-x,s.z-z);
    if(d<closest){closest=d;match=s.id;}
  }
  return match;
}
