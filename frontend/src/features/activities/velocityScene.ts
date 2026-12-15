import type { Driver, Track } from '../../../../backend/src/services/activities/velocity/race.mjs';
import type { Face, Vec } from './relayModels';

const unit=.00057;
const p=(x:number,y:number,z:number):Vec=>({x,y,z});
const face=(color:string,points:Vec[]):Face=>({color,points});
const floor=(color:string,points:Vec[]):Face=>({color,points,normal:p(0,1,0)});
const box=(x:number,y:number,z:number,w:number,h:number,d:number,colors:string[])=>{
  const [a,b,c,e]=[p(x,y,z),p(x+w,y,z),p(x+w,y,z+d),p(x,y,z+d)];
  const [A,B,C,E]=[p(x,y+h,z),p(x+w,y+h,z),p(x+w,y+h,z+d),p(x,y+h,z+d)];
  return [[a,b,B,A],[b,c,C,B],[c,e,E,C],[e,a,A,E],[A,B,C,E]].map((points,i)=>face(colors[i%colors.length]!,points));
};
const paint=['#367b95','#cf7645','#7b8ab3','#83a77c','#bb9e56','#a57a91'];
const asphalt=['#39434d','#3c4750'];
export function buildVelocityCircuit(track:Track):Face[] {
  const tiles:Face[]=[];
  const harbour=track.id==='breakwater-run';
  for(let z=-110;z<110;z+=22)for(let x=-110;x<110;x+=22){
    const ground=harbour?(x>=44?'#31536a':(x+z)%44?'#465357':'#4c585b'):
      (x+z)%44?'#3d4c43':'#425349';
    tiles.push(floor(ground,[p(x,-.036,z),p(x+22,-.036,z),p(x+22,-.036,z+22),p(x,-.036,z+22)]));
  }
  const lines=track.gates.map(g=>({
    x:g.x*unit,z:-g.z*unit,nx:g.tangentZ/1024,nz:g.tangentX/1024,
  }));
  function section(i:number,t:number,lateral:number,height=0){
    const a=lines[i]!, b=lines[(i+1)%lines.length]!;
    return p(a.x+(b.x-a.x)*t+lateral*(a.nx+(b.nx-a.nx)*t),height,
      a.z+(b.z-a.z)*t+lateral*(a.nz+(b.nz-a.nz)*t));
  }
  const width=track.halfWidth*unit;
  for(const seg of track.segments){
    const i=seg.from,n=Math.max(2,Math.ceil(seg.length*unit/3));
    for(let j=0;j<n;j++){
      const lo=j/n,hi=(j+1)/n;
      const strip=(color:string,u:number,v:number,h=0,t0=lo,t1=hi)=>floor(color,
        [section(i,t0,u,h),section(i,t1,u,h),section(i,t1,v,h),section(i,t0,v,h)]);
      tiles.push(strip((harbour?['#303e4d','#374554']:asphalt)[(i+j)%2]!,-width,width,.008));
      for(const sign of [-1,1]){
        const edge=sign*width;
        tiles.push(strip(j%2?'#e7d5b5':'#b45343',edge-sign*.25,edge+sign*.26,.025));
        tiles.push(strip('#a6a99b',edge-sign*.55,edge-sign*.46,.031));
        const start=section(i,lo,edge+sign*.55);
        if(j%3===0)tiles.push(...box(start.x-.09,0,start.z-.09,.18,.47,.18,['#75898e','#53696e','#becec8']));
      }
      if(j%2===0)tiles.push(strip('#8999a0',-.045,.045,.02,lo,lo+(hi-lo)*.49));
    }
  }
  const a=lines[0]!, b=lines[1]!, len=Math.hypot(b.x-a.x,b.z-a.z);
  // Start grid markers derive from the same first gate used by scoring.
  for(let i=0;i<18;i++){
    const u=-width+2*width*i/18;
    tiles.push(floor(i%2?'#cdd7cb':'#1f272c',[section(0,0,u,.039),section(0,.62/len,u,.039),
      section(0,.62/len,u+2*width/18,.039),section(0,0,u+2*width/18,.039)]));
  }
  if(harbour){
    // Dock cranes, cargo rows and seawall sit far outside the drivable road.
    tiles.push(...box(41,-.03,-106,.73,.60,210,['#586368','#708183','#89959a']));
    for(const z of [-38,3,44]){
      const x=38.2;
      tiles.push(...box(x,0,z,2.4,.62,2.8,['#424e57','#596975']),
        ...box(x+.79,.57,z+.9,.52,8.60,.53,['#b18152','#d3ac69']),
        ...box(x+.91,8.65,z+1,7.8,.46,.32,['#b18152','#d3ac69']),
        ...box(x+7.82,5.25,z+1.11,.1,3.54,.12,['#4a5559']));
    }
    for(let i=0;i<8;i++){
      const x=-62+i*.41,z=-57+i*12.3;
      tiles.push(...box(x,0,z,2.7,1.31,6.45,['#607d83','#496267','#8b9b97']),
        ...box(x+.13,1.31,z+.19,2.48,1.24,6.06,i%2?['#ab724d','#855c49']:['#568293','#456878']));
    }
    return tiles;
  }
  for(const g of track.gates){
    if(g.id%3!==0||g.id===0)continue;
    const c=lines[g.id]!; const side=c.x>0?1:-1;
    tiles.push(...box(c.x+side*13,0,c.z-5,4.2,1.3,9,['#4a5555','#3c4e50','#6e827b']),
      ...box(c.x+side*13.4,1.1,c.z-4.3,2.4,2.7,2.5,['#667c81','#547078','#a6b0a7']));
  }
  // Quarry berms are faceted silhouette clusters beyond the runoff.
  for(let i=0;i<24;i++){
    const x=-107+i*9.4,z=i%2?-49:62;
    const w=5+(i%3)*1.3,h=2.2+(i*7%13)/2.7;
    const base=Array.from({length:6},(_,j)=>{
      const theta=j*Math.PI/3;
      return p(x+Math.cos(theta)*w,-.03,z+Math.sin(theta)*w*.77);
    });
    const shoulder=base.map((point,j)=>p(x+(point.x-x)*(.62+j*.04),h*(.47+(j%3)*.10),z+(point.z-z)*.62));
    const top=p(x+(i%3-1)*1.3,h,z-.95);
    for(let j=0;j<6;j++){
      const n=(j+1)%6;
      tiles.push(face(j%2?'#47554e':'#586459',[base[j]!,base[n]!,shoulder[n]!,shoulder[j]!]),
        face(j%2?'#677368':'#566359',[shoulder[j]!,shoulder[n]!,top]));
    }
  }
  // Start grid grandstand and pit wall, built from reusable subassemblies.
  tiles.push(...box(a.x-10,0,a.z-11,6,2.7,3.8,['#49646a','#395154','#80939a']),
    ...box(a.x-12,2.4,a.z-11.2,9,1.0,4.4,['#728180','#455a63','#889eaa']),
    ...box(a.x-10.4,3.4,a.z-10.7,5.6,.25,3.3,['#b1b8bb','#708596']));
  for(let i=0;i<5;i++){
    const x=a.x+10+i*6.8,z=a.z-11;
    tiles.push(...box(x,0,z,6.65,.43,.65,['#737a73','#8f9e96','#a3ac9d']),
      ...box(x,.44,z-4.1,6.65,.52,3.55,['#44535a','#58676d','#6d7980']));
    for(let row=0;row<5;row++)tiles.push(...box(x+.19,.85+row*.36,z-1.6-row*.49,6.25,.25,.36,
      [row%2?'#586b77':'#6d8183','#3d515d','#839693']));
    for(const support of [.09,6.44])tiles.push(...box(x+support,.45,z-4.75,.15,3.42,.20,['#687d81','#435f68']));
    tiles.push(face('#728388',[p(x,3.8,z-5),p(x+6.65,3.8,z-5),p(x+6.65,3.58,z-.9),p(x,3.58,z-.9)]));
  }
  return tiles;
}

const carShapes:Record<Driver['car'],[number,number,number]>={cinder:[.66,1.34,.42],finch:[.57,1.08,.50],vector:[.63,1.23,.37]};
const carMeshes=new Map<string,Face[]>();
function vehicle(kind:Driver['car'],color:string):Face[]{
  const key=kind+color,cached=carMeshes.get(key);
  if(cached)return cached;
  const [w,len,roof]=carShapes[kind];
  const layers=[
    [ -.48,-.35,.33,.50, .15,.29,.29,.15, .12,.12,.12,.12 ],
    [ -.47,-.35,.29,.49, .19,.32,.32,.17, .245,.295,.26,.17 ],
  ];
  const rings=layers.map(layer=>{
    const row=(i:number,sign:number)=>p(layer[i]!*len,layer[8+i]!,sign*w*layer[4+i]!/.66);
    return [row(0,-1),row(1,-1),row(2,-1),row(3,-1),row(3,1),row(2,1),row(1,1),row(0,1)];
  });
  const panels:Face[]=[];
  for(let i=0;i<8;i++){
    const j=(i+1)%8;
    panels.push(face(i<4?color:'#354c58',[rings[0]![i]!,rings[0]![j]!,rings[1]![j]!,rings[1]![i]!]));
  }
  for(const [a,b] of [[0,1],[1,2],[2,3]] as const)panels.push(face(color,[rings[1]![a]!,rings[1]![b]!,rings[1]![7-b]!,rings[1]![7-a]!]));
  const front=kind==='cinder'?.22:.27,rear=kind==='finch'?-.37:-.28;
  const cabRear=kind==='finch'?-.29:-.18, cabFront=kind==='cinder'?.04:.12;
  const window=(x:number,y:number,side:number,width:number)=>p(x*len,y,side*w*width);
  const a=window(rear,.28,-1,.37),b=window(front,.267,-1,.37),c=window(front,.267,1,.37),d=window(rear,.28,1,.37);
  const A=window(cabRear,roof,-1,.27),B=window(cabFront,roof,-1,.27),C=window(cabFront,roof,1,.27),D=window(cabRear,roof,1,.27);
  panels.push(face('#263e50',[a,b,B,A]),face('#365767',[b,c,C,B]),face('#2d4d62',[c,d,D,C]),
    face('#436378',[d,a,A,D]),face(color,[A,B,C,D]));
  // Four solid rubber wheel meshes, bright hubs and paired lamp housings.
  for(const x of [-len*.30,len*.30])for(const side of [-1,1]){
    const z=w*.49*side,r=.14,center=p(x,.145,z+side*.065);
    const ring=(i:number,scale:number,z0:number)=>p(x+Math.cos(Math.PI*i/5)*r*scale,.145+Math.sin(Math.PI*i/5)*r*scale,z0);
    for(let i=0;i<10;i++){
      const in0=ring(i,1,z-side*.06),in1=ring(i+1,1,z-side*.06),out0=ring(i,1,center.z),out1=ring(i+1,1,center.z);
      panels.push(face(i%2?'#1b2430':'#232c34',[in0,in1,out1,out0]),
        face('#323c47',[center,out0,out1]),face('#a8b7b9',[center,ring(i,.43,center.z+side*.005),ring(i+1,.43,center.z+side*.005)]));
    }
  }
  for(const side of [-1,1]){
    const lo=w*.24*side;
    panels.push(...box(-len*.493,.164,lo-.064,.027,.059,.128,['#b84942','#8f413a','#f08e72']),
      ...box(len*.491,.145,lo-.058,.025,.048,.116,['#d5e0bb','#8dabb0','#fff2c6']));
  }
  panels.push(...box(-len*.505,.132,-w*.086,.018,.036,w*.172,['#222c35','#b7c8c0']));
  carMeshes.set(key,panels);
  return panels;
}
export function velocityCar(d:Driver,seat:number):Face[] {
  const color=paint[seat%paint.length]!;
  const a=d.heading*Math.PI/128,c=Math.cos(a),s=Math.sin(a);
  const position=(pt:Vec)=>p(d.x*unit+pt.x*c+pt.z*s,pt.y,-d.z*unit-pt.x*s+pt.z*c);
  return vehicle(d.car,color).map(f=>({...f,points:f.points.map(position)}));
}
export function velocityCamera(d:Driver) {
  const theta=d.heading*Math.PI/128;
  return {player:p(d.x*unit-Math.cos(theta)*3.2,1.51,-d.z*unit+Math.sin(theta)*3.2),
    yaw:Math.PI/2+theta,pitch:-.21};
}
