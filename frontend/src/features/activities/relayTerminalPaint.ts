import {relayMaterial} from './relayMaterials';
import {terminalFeatures,terminalRooms,terminalTransferDeck as deck} from './relayTerminalMap';
import type {Face} from './relayModels';

const p=(x:number,y:number,z:number)=>({x,y,z});
const named=relayMaterial as Partial<Record<'ceramic'|'rubber'|'wetConcrete',Face['material']>>;
type Finish='concrete'|'ceramic'|'rubber'|'steel'|'wet';
const finishes={
  concrete:{layer:relayMaterial.concrete,base:['#696e69','#70756f']},
  ceramic:{layer:named.ceramic??relayMaterial.concrete,base:['#b8c5c7','#a8b8ba']},
  rubber:{layer:named.rubber??relayMaterial.tread,base:['#485658','#414f51']},
  steel:{layer:relayMaterial.steel,base:['#63717b','#56646d']},
  wet:{layer:named.wetConcrete??relayMaterial.concrete,base:['#46535b','#4a585e']},
} satisfies Record<Finish,{layer:Face['material'];base:string[]}>;
const floor=(x:number,z:number,X:number,Z:number,height:number,color:string,material?:Face['material']):Face=>({
  points:[p(x,height,z),p(X,height,z),p(X,height,Z),p(x,height,Z)],normal:p(0,1,0),color,material,
});
const roof=(x:number,z:number,X:number,Z:number,height:number,color:string):Face=>({
  points:[p(x,height,Z),p(X,height,Z),p(X,height,z),p(x,height,z)],normal:p(0,-1,0),color,material:relayMaterial.steel,
});

function box(x:number,z:number,w:number,d:number,bottom:number,height:number,kind:string):Face[]{
  const X=x+w,Z=z+d,top=bottom+height;
  const colors:Record<string,[string,string,string]> = {
    bulkhead:['#bdc9cb','#78898d','#294b58'], console:['#48636e','#1f323d','#7ad4df'],
    loading:['#405d63','#778089','#ec9b4e'], machine:['#576b6b','#395351','#e2a858'],
    shield:['#6d8990','#435660','#f4be5c'], container:['#486471','#334c56','#d5a26c'],
    beam:['#354d58','#273841','#4da0aa'], fascia:['#708890','#314e5b','#68c9e2'],
  };
  const [light,dark,accent]=colors[kind]??colors.bulkhead!;
  const corners=[[x,z],[X,z],[X,Z],[x,Z]] as const;
  const normals=[p(0,0,-1),p(1,0,0),p(0,0,1),p(-1,0,0)];
  return [...corners.map(([a,b],i):Face=>{
    const [c,e]=corners[(i+1)%4]!,normal=normals[i]!,length=Math.hypot(c-a,e-b);
    const line=(u:number,v:number,offset=0)=>p(a+(c-a)*u+normal.x*offset,bottom+height*v,b+(e-b)*u+normal.z*offset);
    const quad=(u:number,U:number,v:number,V:number,color:string,offset=0):Face=>({
      points:[line(u,v,offset),line(U,v,offset),line(U,V,offset),line(u,V,offset)],normal,color,
    });
    const details:Face[]=[];
    if(length>.7){
      details.push(quad(0,1,0,.12,dark,.007),quad(0,1,.76,.8,accent,.007),quad(.03,.97,.92,.995,dark,.009));
      if(kind!=='beam'){
        const count=Math.ceil(length/5);
        for(let j=0;j<count;j++){
          const a=j/count+.05/count,b=(j+.93)/count;
          details.push(quad(a,b,.2,.61,dark,.008),quad(a+.05/count,a+.22/count,.55,.59,accent,.01));
        }
      }
    }
    return {...quad(0,1,0,1,i%2?dark:light),material:kind==='bulkhead'?relayMaterial.concrete:relayMaterial.steel,details};
  }),floor(x,z,X,Z,top,light,relayMaterial.alloy)];
}

const tags=[
  {x:38,z:72,text:'ARRIVALS / 01'},
  {x:106,z:72,text:'DEPARTURES / 02'},
  {x:67,z:46,text:'PLATFORM / N'},
  {x:67,z:102,text:'PLATFORM / S'},
  {x:20,z:38,text:'BAGGAGE'},
  {x:119,z:112,text:'SERVICE'},
] as const;

function surfaceAt(x:number,z:number):Finish{
  const room=terminalRooms.find(({box:[a,b,w,d]})=>x>=a&&x<a+w&&z>=b&&z<b+d);
  if(room)return room.finish;
  if((x<22||x>128)&&z>46&&z<105)return 'wet';
  if(x>=49&&x<101&&z>=66&&z<84)return 'rubber';
  return 'concrete';
}

export function paintTerminal():Face[]{
  const result:Face[]=[];
  // Explicit panel cuts at room boundaries permit exact floor-finish transitions
  // without tiny tiles or stacked full-map quads.
  const xBreaks=[...new Set([0,22,49,101,128,150,...terminalRooms.flatMap(({box:[x,,w]})=>[x,x+w])])].sort((a,b)=>a-b);
  const zBreaks=[...new Set([0,46,66,84,105,150,...terminalRooms.flatMap(({box:[,z,,d]})=>[z,z+d])])].sort((a,b)=>a-b);
  function flat(x:number,z:number,X:number,Z:number,finish:Finish){
    if(X-x<.001||Z-z<.001)return;
    const {layer,base}=finishes[finish];
    result.push(floor(x,z,X,Z,0,base[(Math.floor(x/5)+Math.floor(z/5))%2]!,layer));
  }
  for(let i=0;i<xBreaks.length-1;i++)for(let j=0;j<zBreaks.length-1;j++){
    const a=xBreaks[i]!,A=xBreaks[i+1]!,b=zBreaks[j]!,B=zBreaks[j+1]!,quality=surfaceAt((a+A)/2,(b+B)/2);
    for(let x=a;x<A;x+=6)for(let z=b;z<B;z+=6){
      const X=Math.min(A,x+6),Z=Math.min(B,z+6),dx=deck.x+deck.w,dz=deck.z+deck.d;
      if(x>=dx||X<=deck.x||z>=dz||Z<=deck.z)flat(x,z,X,Z,quality);
      else{
        const l=Math.max(x,deck.x),r=Math.min(X,dx);
        flat(x,z,l,Z,quality);flat(r,z,X,Z,quality);
        flat(l,z,r,Math.min(Z,deck.z),quality);flat(l,Math.max(z,dz),r,Z,quality);
      }
    }
  }
  for(const [x,z,w,d,kind] of terminalFeatures)result.push(...box(x,z,w,d,0,2.55,kind));
  for(const [x,z,w,d] of [[0,-.5,150,.5],[0,150,150,.5],[-.5,0,.5,150],[150,0,.5,150]] as const)
    result.push(...box(x,z,w,d,0,3.2,'bulkhead'));

  // Room canopies and overhead departure bars share these exact physical units.
  for(const {box:[x,z,w,d],finish} of terminalRooms){
    const ceiling=3.45;
    result.push(roof(x+.35,z+.35,x+w-.35,z+d-.35,ceiling,finish==='ceramic'?'#6a848e':'#536369'));
    for(let k=3;k<d-2;k+=8){
      result.push(...box(x+.5,z+k,w-1,.24,ceiling-.2,.22,'beam'));
      result.push({...roof(x+3,z+k+.04,x+w-3,z+k+.18,ceiling-.201,'#acc4ca'),material:undefined});
    }
  }
  for(const z of [65.5,84.5]){
    result.push(...box(49,z,52,.36,5.5,.4,'beam'));
    result.push(...box(71,z-.18,8,.6,4.75,.72,'fascia'));
  }
  for(const x of [51,99]){
    result.push(...box(x,66,.55,18,5.1,.4,'beam'));
  }
  for(const z of [72.1,77.7])for(const [x,X] of [[5,56],[94,145]])
    result.push(floor(x!,z,X!,z+.10,.009,'#6ac0cf'));
  for(const x of [53.8,96.2])for(const z of [20,53,98,133])
    result.push(floor(x,z,x+.14,z+1.6,.01,'#e1ba62'));
  for(const {x,z,text} of tags){
    result.push({...floor(x,z,x+3.5,z+.75,.01,'#213e4a'),mark:text});
  }
  const points=[[deck.x,0],[deck.x+deck.run,deck.rise],[deck.x+deck.w-deck.run,deck.rise],[deck.x+deck.w,0]] as const;
  const end=deck.z+deck.d;
  for(let i=0;i<points.length-1;i++){
    const [a,y]=points[i]!,[b,Y]=points[i+1]!;
    const at=(x:number,z:number,offset=0)=>p(x,y+(x-a)*(Y-y)/(b-a)+offset,z);
    const strip=(z:number,Z:number,color:string):Face=>({
      color,points:[at(a,z,.01),at(b,z,.01),at(b,Z,.01),at(a,Z,.01)],
    });
    result.push({points:[at(a,deck.z),at(b,deck.z),at(b,end),at(a,end)],
      normal:p(y-Y,b-a,0),material:relayMaterial.alloy,color:i===1?'#75858d':'#6a7d84',
      details:[strip(deck.z+.23,deck.z+.35,'#f6c465'),strip(end-.35,end-.23,'#f6c465')]});
    for(const z of [deck.z,end])result.push({points:[p(a,0,z),p(b,0,z),at(b,z),at(a,z)],
      normal:p(0,0,z===deck.z?-1:1),material:relayMaterial.steel,color:'#3a505a'});
  }
  return result;
}
