import { paintFrostline } from './relayFrostlinePaint';
import { paintTerminal } from './relayTerminalPaint';
import { relayMaterial as material } from './relayMaterials';
import type { Arena } from './relayMaps';
import type { Face, Vec } from './relayModels';

export type SetBox = {x:number;z:number;w:number;d:number;h:number;kind?:string;name?:string;base?:number};
const p=(x:number,y:number,z:number):Vec=>({x,y,z});
const themes={
  'frostline-local':{sky:['#2c425c','#9bb6cb'],floor:['#a5b5c1','#9cacb9'],path:'#85dbe9',edge:'#365364',name:'FROSTLINE / 11',zone:'POLAR RESEARCH',fog:'#5e7c91'},
  'terminal-local':{sky:['#233547','#8e9ba1'],floor:['#696e69','#70756f'],path:'#74c7db',edge:'#263e49',name:'TERMINAL / NORTH',zone:'TRANSFER / 02',fog:'#687883'},
  'foundry-local':{sky:['#242731','#8b6453'],floor:['#47494b','#505153'],path:'#ffac70',edge:'#262e35',name:'FOUNDRY / 07',zone:'07 / CASTING PLANT',fog:'#64574f'},
  'ember-yard':{sky:['#303544','#b17964'],floor:['#454344','#51494a'],path:'#e5a667',edge:'#251f26',name:'FREIGHT 01',zone:'01 / FREIGHT',fog:'#41404c'},
  switchback:{sky:['#181f28','#2f454a'],floor:['#34484c','#3d5152'],path:'#72baa9',edge:'#253339',name:'MAINTENANCE',zone:'02 / PUMP WORKS',fog:'#263a40'},
  'meridian-array':{sky:['#253a4a','#aa9b80'],floor:['#46595c','#4d6162'],path:'#efb46f',edge:'#26373d',name:'MERIDIAN',zone:'04 / ARRAY',fog:'#526773'},
  'signal-ring':{sky:['#131727','#49516d'],floor:['#414962','#4a5269'],path:'#a8a6f1',edge:'#272c46',name:'RELAY LAB',zone:'03 / SIGNAL LAB',fog:'#353b58'},
} as const;
export function arenaTheme(id?:string){
  return id==='switchback'||id==='signal-ring'||id==='meridian-array'||id==='foundry-local'||id==='terminal-local'||id==='frostline-local'?themes[id]:themes['ember-yard'];
}

export function paintBox(b:SetBox,accent:string,surface:string):Face[]{
  const x=b.x-b.w/2,z=b.z-b.d/2,X=b.x+b.w/2,Z=b.z+b.d/2,bottom=b.base??0,top=bottom+b.h;
  const corners=[p(x,bottom,z),p(X,bottom,z),p(X,bottom,Z),p(x,bottom,Z)];
  const normals=[p(0,0,-1),p(1,0,0),p(0,0,1),p(-1,0,0)];
  const kit=b.kind??'boundary';
  const facePalette:Record<string,[string,string,string]>={
    container:['#88503b','#5b382e','#473136'], loading:['#60656e','#46505b','#303847'],
    machine:['#4b6962','#3f5555','#202e36'], service:['#576069','#3a4b54','#1f3038'],
    bulkhead:['#52696c','#384e54','#233441'], core:['#5f6282','#424961','#2a324f'],
    console:['#46516d','#344263','#252d43'], beam:['#3b434f','#28323f','#282d3c'],
    freight:['#66646c','#55515a','#292a34'], conduit:['#516768','#33484a','#1c3236'],
    shield:['#657d80','#40565e','#293a43'], blade:['#6d8584','#465e64','#303e47'],
    battery:['#556d79','#354955','#273841'], mast:['#6f8387','#435863','#2d414e'],
    'array-steel':['#557180','#3e5868','#2b4654'],
    crown:['#656c92','#464d71','#232a4a'], boundary:[surface,'#353c46','#29313d'],
  };
  const [light,dark,trim]=facePalette[kit]??facePalette.boundary!;
  const faces:Face[]=[];
  corners.forEach((start,i)=>{
    const end=corners[(i+1)%4]!,normal=normals[i]!;
    const length=Math.hypot(end.x-start.x,end.z-start.z);
    const line=(u:number,y:number)=>p(start.x+(end.x-start.x)*u,y,start.z+(end.z-start.z)*u);
    const count=Math.ceil(length/(kit==='boundary'?2:1.55));
    for(let n=0;n<count;n++){
      const lo=n/count,hi=(n+1)/count,span=hi-lo,U=(u:number)=>lo+u*span,Y=(y:number)=>bottom+y*b.h;
      const quad=(a:number,b:number,l:number,t:number,color:string,mark?:string):Face=>({
        points:[line(U(a),Y(l)),line(U(b),Y(l)),line(U(b),Y(t)),line(U(a),Y(t))],color,mark,
      });
      const face=quad(0,1,0,1,i%2?dark:light);
      face.normal=normal;
      face.material=kit==='boundary'?material.concrete:
        kit==='container'||kit==='freight'||kit==='loading'?material.steel:material.alloy;
      const detail:Face[]=[];
      if(kit==='shield'||kit==='blade'){
        detail.push(quad(0,1,.05,.13,'#27383f'),quad(.025,.975,.20,.81,dark),
          quad(.045,.955,.24,.31,trim),quad(.07,.93,.87,.96,light),
          quad(.055,.105,.36,.78,'#789394'),quad(.89,.94,.36,.78,'#789394'));
        if(n%2===0)detail.push(quad(.15,.83,.43,.48,kit==='shield'?accent:'#85bac4'),
          quad(.15,.83,.54,.57,'#344c57'));
        if(n===0)detail.push(quad(.14,.86,.61,.77,trim,b.name??'COMMS'));
      }else if(kit==='battery'||kit==='mast'){
        detail.push(quad(.06,.94,.10,.90,trim),quad(.11,.89,.16,.56,dark),
          quad(.10,.90,.09,.13,light),quad(.11,.89,.58,.64,'#69838b'));
        for(let v=0;v<4;v++)detail.push(quad(.23,.77,.24+v*.035,.254+v*.035,'#263944'));
        detail.push(quad(.16,.84,.47,.51,kit==='mast'?'#96cfce':accent));
        if(n===0)detail.push(quad(.13,.87,.69,.87,trim,b.name??'POWER'));
      }else if(kit==='container'){
        for(let r=1;r<=5;r++)detail.push(quad(r/6-.02,r/6+.027,.09,.91,r%2?trim:dark));
        detail.push(quad(0,1,0,.065,trim),quad(0,1,.93,1,'#b48164'));
        if(n===count-1)detail.push(quad(.74,.82,.16,.9,'#b78d70'),quad(.83,.96,.42,.49,trim));
        if(n===0)detail.push(quad(.12,.87,.60,.77,'#322c30',b.name??'CARGO'));
      }else if(kit==='core'||kit==='console'){
        detail.push(quad(.06,.94,.13,.86,trim),quad(.12,.88,.40,.77,'#202938'),
          quad(.16,.84,.69,.74,accent),quad(.16,.66,.48,.52,'#7088af'),quad(.16,.77,.57,.60,'#4b658d'),
          quad(.87,.94,.18,.84,'#79809a'));
        if(kit==='core')detail.push(quad(.16,.85,.82,.88,'#a8b8da'),quad(.15,.83,.08,.105,accent));
        if(n===0)detail.push(quad(.09,.91,.20,.37,'#2d3853',b.name??'RELAY'));
      }else if(kit==='machine'||kit==='service'){
        detail.push(quad(.10,.90,.14,.83,'#23393d'));
        for(let r=0;r<4;r++)detail.push(quad(.17,.83,.26+r*.09,.285+r*.09,'#708984'));
        detail.push(quad(.17,.34,.69,.75,accent),quad(.39,.50,.69,.75,'#dfba73'),
          quad(.05,.09,.16,.84,'#7c8b87'),quad(.91,.95,.16,.84,'#7c8b87'));
        if(n===0)detail.push(quad(.09,.91,.81,.95,trim,b.name??'SERVICE'));
      }else if(kit==='loading'||kit==='bulkhead'){
        detail.push(quad(.06,.94,.07,.94,trim));
        for(let r=0;r<6;r++)detail.push(quad(.11,.89,.16+r*.11,.235+r*.11,kit==='bulkhead'?'#3e5a60':'#566270'));
        detail.push(quad(0,.08,.08,.88,accent),quad(.92,1,.08,.88,accent));
        if(n===0)detail.push(quad(.12,.88,.78,.91,'#242f39',b.name??'ACCESS'));
      }else if(kit==='freight'){
        detail.push(quad(.07,.93,.12,.89,trim),quad(.12,.88,.19,.81,dark),
          quad(.12,.88,.73,.77,'#8e7770'),quad(.12,.88,.28,.32,'#8e7770'),
          quad(.49,.53,.2,.79,trim));
        if(n===0)detail.push(quad(.16,.84,.42,.66,'#403637',b.name??'FREIGHT'));
      }else if(kit==='conduit'){
        detail.push(quad(.06,.94,.18,.84,trim),quad(.12,.89,.26,.75,dark),
          quad(.13,.25,.23,.78,'#819897'),quad(.75,.87,.23,.78,'#819897'),
          quad(.29,.72,.47,.54,accent));
      }else if(kit==='crown'){
        detail.push(quad(.08,.92,.19,.30,'#a49fd0'),quad(.08,.92,.5,.79,trim),
          quad(.28,.72,.55,.69,accent));
      }else if(kit==='beam'||kit==='array-steel'){
        detail.push(quad(.02,.98,.14,.23,accent));
      }else{
        detail.push(quad(0,1,0,.11,trim),quad(.03,.97,.18,.78,dark),quad(.08,.92,.72,.76,light),quad(.03,.07,.17,.89,light),quad(0,1,.92,1,light));
        if(n%4===0)detail.push(quad(.22,.78,.44,.60,trim,b.name??''));
      }
      // Paint and metal inserts get texture, but lights and lettering stay crisp.
      for(const inset of detail)if(inset.color===dark||inset.color===light||inset.color===trim)inset.material=face.material;
      face.details=detail;
      faces.push(face);
    }
  });
  const ends={color:light,material:material.alloy,points:[p(x,top,z),p(X,top,z),p(X,top,Z),p(x,top,Z)],normal:p(0,1,0)};
  faces.push(ends);
  if(bottom>0)faces.push({color:dark,points:[p(x,bottom,z),p(X,bottom,z),p(X,bottom,Z),p(x,bottom,Z)],normal:p(0,-1,0)});
  return faces;
}
function meridianDish(x:number,z:number,side:number):Face[]{
  const faces:Face[]=[], segments=14;
  const brackets=(r:number,i:number)=>{
    const a=2*Math.PI*i/segments,u=Math.cos(a)*r,v=Math.sin(a)*r;
    return p(x+u,6.12+v*.79,z-side*(v*.57+.45*(1-r*r/5.76)));
  };
  const n=p(0,.61*side,.79*side);
  for(let i=0;i<segments;i++){
    const a=brackets(2.4,i),b=brackets(2.4,i+1),c=brackets(1.33,i+1),d=brackets(1.33,i);
    faces.push({points:[a,b,c,d],color:i%2?'#8a9490':'#a2a59c',normal:n},
      {points:[d,c,brackets(.34,i+1),brackets(.34,i)],color:i%2?'#607786':'#738a94',normal:n},
      {points:[a,b,brackets(2.28,i+1),brackets(2.28,i)],color:'#c7b591',normal:n});
  }
  faces.push({points:Array.from({length:segments},(_,i)=>brackets(.34,i)),color:'#d6c3a2',normal:n});
  return faces;
}
export function arenaPaint(arena:Arena,scale:number):Face[]{
  if(arena.id==='frostline-local')return paintFrostline();
  if(arena.id==='terminal-local')return paintTerminal();
  const w=arena.width*scale,d=arena.height*scale,theme=arenaTheme(arena.id),meridian=arena.id==='meridian-array',foundry=arena.id==='foundry-local';
  const accent=arena.accent??'#fa8b4e',surface=arena.surface??'#535963';
  const walls:SetBox[]=[
    {x:w/2,z:-.2,w,d:.4,h:3.2,name:theme.name},{x:w/2,z:d+.2,w,d:.4,h:3.2,name:theme.name},
    {x:-.2,z:d/2,w:.4,d,h:3.2,name:theme.name},{x:w+.2,z:d/2,w:.4,d,h:3.2,name:theme.name},
    ...arena.walls.map((r,i)=>({x:(r.x+r.w/2)*scale,z:(r.y+r.h/2)*scale,w:r.w*scale,d:r.h*scale,h:2.55,
      kind:r.kind,name:foundry?(r.kind==='machine'?'FURNACE / HOT':r.kind==='battery'?'COOLANT / FEED':r.x*scale<17?'STOCK / INTAKE':r.x*scale>43?'DISPATCH / QA':'CASTING / 07'):meridian?(r.kind==='shield'?(r.x<arena.width/2?'WEST GATE':'EAST GATE'):
        r.kind==='blade'?(r.y<arena.height/2?'NORTH LINK':'SOUTH LINK'):
        r.kind==='mast'?'ANTENNA RELAY':'POWER CELL'):r.kind==='core'?'SIGNAL CORE':r.kind==='container'?'FRT / 0'+(i+1):r.kind==='bulkhead'?'SERVICE '+(i+1):r.kind==='loading'?'LOAD '+(i+1):undefined})),
  ];
  const overhead:SetBox[]=foundry?[
    // The accessible halls use 3.25 m roof ties and clear openings;
    // the 5 m central runway carries an overhead foundry crane.
    ...[4.2,15.8,44.2,55.8].map(x=>({x,z:20,w:.26,d:15.5,h:.23,base:3.25,kind:'beam'})),
    ...[10.8,29.3].flatMap(z=>[22,30,38].map(x=>({x,z,w:.32,d:3.4,h:.23,base:3.25,kind:'beam'}))),
    ...[16.85,23.15].map(z=>({x:30,z,w:29.2,d:.36,h:.36,base:5.0,kind:'conduit'})),
    {x:30,z:20,w:.78,d:7.3,h:.48,base:5.2,kind:'beam'},
    {x:30,z:20,w:1.55,d:1.55,h:.5,base:4.7,kind:'mast',name:'GANTRY 07'},
    {x:30,z:20,w:.12,d:.14,h:.75,base:3.95,kind:'array-steel'},
  ]:meridian?[.27,.73].map(x=>({x:w*x,z:d*.5,w:.26,d:d*.64,h:.28,base:3.47,kind:'array-steel'})):arena.id==='switchback'?
    [1.35,d-.8].map(z=>({x:w/2,z,w,d:.34,h:.3,base:2.88,kind:'beam'})):
    arena.id==='signal-ring'?[{x:w/2,z:d/2,w:3.55,d:2.6,h:.33,base:2.57,kind:'core'}]:
    [1.6,w-1.6].map(x=>({x,z:d/2,w:.28,d,h:.24,base:3.1,kind:'beam'}));
  // The skyline is outside the authoritative play rectangle. Within it,
  // decorative fittings are wall-mounted or above the maximum jump height.
  const skyline:SetBox[]=foundry?[
    ...[11,22,33,44,55].map((x,i)=>({x,z:-2.2,w:1.7,d:1.45,h:6.5+i%2,kind:'mast',name:'VENT / EXHAUST'})),
    {x:33,z:-2.2,w:44,d:.48,h:.52,base:5.1,kind:'conduit'},
    {x:30,z:42.25,w:28,d:2.5,h:5.6,kind:'array-steel',name:'CASTING / LINE 07'},
    ...[16,30,44].map(x=>({x,z:42.25,w:.72,d:.84,h:2.1,base:5.5,kind:'conduit'})),
  ]:meridian?[
    ...[w*.17,w*.38,w*.62,w*.83].flatMap(x=>[-1.45,d+1.45].map(z=>
      ({x,z,w:.55,d:.62,h:5.25,kind:'array-steel'}))),
    ...[-1.45,d+1.45].map(z=>({x:w*.50,z,w:w*.67,d:.36,h:.33,base:4.85,kind:'array-steel'})),
    ...[.28,.72].flatMap(x=>[-2.15,d+2.15].map(z=>(
      {x:w*x,z,w:.32,d:.36,h:6.5,kind:'array-steel'}))),
    ...[-3.4,d+3.4].map(z=>({x:w*.50,z,w:2.1,d:1.75,h:5.1,kind:'mast',name:'MERIDIAN ARRAY'})),
  ]:arena.id==='ember-yard'?[
    {x:-1.6,z:d*.33,w:2.1,d:4.7,h:4,kind:'freight',name:'TRANSFER'},
    {x:-2.3,z:d*.33,w:1.55,d:2.15,h:1.1,base:4,kind:'beam'},
    {x:w+1.5,z:d*.65,w:2,d:4.7,h:4,kind:'freight',name:'EXCHANGE'},
    {x:w+2.3,z:d*.65,w:1.55,d:2.15,h:1.1,base:4,kind:'beam'},
    ...[-1.1,d+1.1].flatMap(z=>[w*.22,w*.78].map(x=>
      ({x,z,w:.4,d:.4,h:5.25,kind:'beam'}))),
    ...[-1.1,d+1.1].map(z=>({x:w/2,z,w:w*.59,d:.35,h:.22,base:5.05,kind:'beam'})),
    {x:w*.5,z:d+2.35,w:w*.42,d:.76,h:.48,base:4.30,kind:'freight',name:'YARD CONTROL'},
  ]:arena.id==='switchback'?[
    ...[w*.23,w*.76].map(x=>({x,z:d+.72,w:.74,d:.57,h:4.14,kind:'conduit'})),
    {x:w/2,z:d+.72,w:w*.74,d:.55,h:.36,base:3.58,kind:'conduit'},
    {x:w/2,z:Math.min(d*.43,3.8),w:w*.91,d:.32,h:.23,base:3.17,kind:'conduit'},
  ]:arena.id==='signal-ring'?[
    ...[w*.29,w*.71].map(x=>({x,z:d+.65,w:.46,d:.44,h:4.7,kind:'crown'})),
    {x:w/2,z:d+.65,w:w*.46,d:.43,h:.27,base:4.38,kind:'crown'},
    ...[d*.31,d*.58].map(z=>({x:w/2,z,w:w*.88,d:.14,h:.15,base:3.29,kind:'crown'})),
  ]:[];
  const result=[...walls,...overhead,...skyline].flatMap(box=>paintBox(box,accent,surface));
  if(meridian)result.push(...meridianDish(w*.50,-3.4,1),...meridianDish(w*.50,d+3.4,-1));
  // Maintenance is enclosed; the lab has a recessed perimeter ceiling.
  // Ceiling lamps sit above the jump apex and never affect movement.
  if(arena.id==='switchback'||arena.id==='signal-ring'){
    const height=3.45;
    for(let x=0;x<w;x+=2.25)for(let z=0;z<d;z+=2.2){
      if(arena.id==='signal-ring'&&z>=d*.27&&z<=d*.57)continue;
      const X=Math.min(w,x+2.25),Z=Math.min(d,z+2.2);
      const points=(a:number,b:number,c:number,end:number)=>[p(a,height,c),p(b,height,c),p(b,height,end),p(a,height,end)];
      const detail:Face[]=[{points:points(x+.06,X-.07,z+.07,Z-.07),color:'#303b47'}];
      if((z<2.3||z>d-3.1)&&X-x>.7&&Z-z>.7)detail.push(
        {points:points(x+.18,X-.17,z+.16,z+.68),color:'#212935'},
        {points:points(x+.26,X-.25,z+.28,z+.39),color:theme.path},
        {points:points(x+.26,X-.25,z+.45,z+.51),color:'#8898a4'});

      result.push({points:points(x,X-.018,z,Z-.018),normal:p(0,-1,0),color:theme.edge,material:material.alloy,details:detail});
    }
  }
  const tile=foundry?2:meridian?1.52:1.2;
  for(let z=0,j=0;z<d;z+=tile,j++)for(let x=0,i=0;x<w;x+=tile,i++){
    const X=Math.min(w,x+tile),Z=Math.min(d,z+tile);
    const floor:Face={points:[p(x,0,z),p(X-.013,0,z),p(X-.013,0,Z-.013),p(x,0,Z-.013)],normal:p(0,1,0),color:theme.floor[(i+j)%2]!,material:arena.id==='ember-yard'?material.concrete:material.tread};
    const stripe=(u:number,v:number,U:number,V:number,color:string):Face=>({points:[p(x+u,.002,z+v),p(x+U,.002,z+v),p(x+U,.002,z+V),p(x+u,.002,z+V)],color});
    if(i%3===0&&j%3===0&&X-x>.9&&Z-z>.9)floor.details=[
      stripe(.09,.08,.89,.105,theme.edge),stripe(.09,.105,.115,.85,theme.edge),
      stripe(.16,.19,.3,.22,theme.path),stripe(.33,.19,.42,.22,theme.path),
    ];
    const track=foundry?[3,9,10,16].includes(j):meridian?[2,Math.floor(d/tile/2),Math.floor(d/tile)-3].includes(j):arena.id==='signal-ring'?j===1||j===Math.floor(d/tile)-2:arena.id==='switchback'?j===0||j===Math.floor(d/tile)-1:j===Math.floor(d/tile/2);
    if(track&&Z-z>.68&&X-x>.15){
      const offset=foundry ? .62 : meridian ? .53:arena.id==='signal-ring' ? .43 : .18;
      const laneColor=foundry?(j===3?'#7ea9cf':j===16?'#8dc1b0':theme.path):meridian&&j!==Math.floor(d/tile/2)?'#83b6bd':theme.path;
      floor.details=[...(floor.details??[]),
        {points:[p(x,.001,z+offset),p(x+Math.min(arena.id==='ember-yard' ? .63 : tile,X-x),.001,z+offset),
          p(x+Math.min(arena.id==='ember-yard' ? .63 : tile,X-x),.001,z+offset+.076),p(x,.001,z+offset+.076)],color:laneColor},
        {points:[p(x,.001,z+offset+.13),p(X,.001,z+offset+.13),p(X,.001,z+offset+.18),p(x,.001,z+offset+.18)],color:theme.edge},
      ];
    }
    if(meridian&&track&&i%3===0&&X-x>1.3&&Z-z>1.25){
      const chevron=(center:number)=>({color:'#c4b085',points:[
        p(x+center-.13,.003,z+.89),p(x+center,.003,z+.73),p(x+center+.13,.003,z+.89),
        p(x+center+.13,.003,z+.99),p(x+center,.003,z+.84),p(x+center-.13,.003,z+.99),
      ]});
      floor.details?.push(chevron(.62),chevron(.95));
    }
    const relief=arena.relief;
    const rx=(relief?.x??0)*scale, rz=(relief?.y??0)*scale,
      RX=rx+(relief?.w??0)*scale, RZ=rz+(relief?.h??0)*scale;
    if(relief&&x<RX&&X>rx&&z<RZ&&Z>rz){
      const section=(a:number,b:number,A:number,B:number)=>{
        if(A-a>.008&&B-b>.008)result.push({normal:floor.normal,color:floor.color,material:floor.material,
          points:[p(a,0,b),p(A,0,b),p(A,0,B),p(a,0,B)]});
      };
      section(x,z,Math.min(rx,X),Z);
      section(Math.max(RX,x),z,X,Z);
      section(Math.max(x,rx),z,Math.min(X,RX),Math.min(rz,Z));
      section(Math.max(x,rx),Math.max(z,RZ),Math.min(X,RX),Z);
    }else result.push(floor);
  }
  if(arena.relief){
    const r=arena.relief,left=r.x*scale,right=(r.x+r.w)*scale,z=r.y*scale,end=(r.y+r.h)*scale;
    const rise=r.rise*scale,run=r.run*scale;
    const heights=[{x:left,h:0},{x:left+run,h:rise},{x:right-run,h:rise},{x:right,h:0}];
    for(let i=0;i<heights.length-1;i++){
      const a=heights[i]!,b=heights[i+1]!;
      const surface=(x:number,z0:number)=>p(x,a.h+(b.h-a.h)*(x-a.x)/(b.x-a.x),z0);
      const band=(x:number,X:number,z0:number,Z:number,color:string):Face=>({color,points:[
        surface(x,z0),surface(X,z0),surface(X,Z),surface(x,Z)]});
      const details:Face[]=[
        band(a.x,b.x,z+.035,z+.105,'#322f48'),band(a.x,b.x,end-.105,end-.035,'#322f48'),
        band(a.x,b.x,z+.111,z+.139,'#b3a8df'),band(a.x,b.x,end-.139,end-.111,'#b3a8df'),
      ];
      if(i===1){
        const inset=(b.x-a.x)*.14;
        for(const x of [a.x+inset,b.x-inset-.04])details.push(band(x,x+.04,z+.145,end-.145,'#8883ac'));
        details.push(band(a.x+inset,b.x-inset,(z+end)/2-.024,(z+end)/2+.024,'#777394'));
      }else {
        for(const fraction of [.36,.69]){
          const x=a.x+(b.x-a.x)*fraction;
          details.push(band(x,x+.041,z+.15,end-.15,'#41455a'));
        }
      }
      result.push({points:[surface(a.x,z),surface(b.x,z),surface(b.x,end),surface(a.x,end)],
        normal:p(a.h-b.h,b.x-a.x,0),color:i===1?'#575e71':'#6c757e',material:material.tread,details});
      for(const [side,n] of [[z,-1],[end,1]] as const)result.push({color:'#393e53',
        points:[p(a.x,0,side),p(b.x,0,side),p(b.x,b.h,side),p(a.x,a.h,side)],normal:p(0,0,n)});
    }
  }
  return result;
}
