import {relayMaterial as m} from './relayMaterials';
import {frostlineDeck as deck,frostlineShelters,frostlineWalls} from './relayFrostlineMap';
import type {Face} from './relayModels';

const p=(x:number,y:number,z:number)=>({x,y,z});
const horizontal=(x:number,z:number,X:number,Z:number,height:number,color:string,material?:Face['material']):Face=>({
  points:[p(x,height,z),p(X,height,z),p(X,height,Z),p(x,height,Z)],normal:p(0,1,0),color,material,
});
const road={layer:m.rubber,lite:'#3f555c',dark:'#394d56'};
const snow={layer:m.concrete,lite:'#a5b5c1',dark:'#9cacb9'};
const wash={layer:m.wetConcrete,lite:'#55727e',dark:'#48616f'};
const ceramic={layer:m.ceramic,lite:'#8ba2b1',dark:'#8ba2b1'};
const steel={layer:m.steel,lite:'#627783',dark:'#566c76'};

function sectionAt(x:number,z:number){
  const room=frostlineShelters.find(r=>x>=r.x&&x<r.x+r.w&&z>=r.z&&z<r.z+r.d);
  if(room)return room.finish==='ceramic'?ceramic:room.finish==='steel'?steel:road;
  if(x>=54&&x<104&&z>=56&&z<97)return wash;
  if((x>=35&&x<105&&z>=97&&z<111)||(x>=12&&x<23&&z>=63&&z<89)||
     (x>=101&&x<116&&z>=50&&z<119)||(x>=58&&x<106&&z>=38&&z<48))return road;
  return snow;
}

const panels:Record<string,[string,string,string]> = {
  bulkhead:['#9babba','#415969','#85d7df'], console:['#4b6884','#273640','#78e7df'],
  service:['#597780','#34505b','#f4bd6d'], shield:['#607b84','#294554','#e5bc70'],
  loading:['#6b828d','#415560','#d88b60'], machine:['#4a6975','#2a4354','#80dce5'],
  container:['#3e5a69','#233b4c','#b3c4c9'], battery:['#68828e','#2a4b60','#8fd4da'],
  tower:['#758b9b','#2d475b','#a1e5e9'], beam:['#344e5e','#263947','#73cbd7'],
};
function shell(x:number,z:number,w:number,d:number,height:number,kind:string,bottom=0):Face[]{
  const [light,dark,signal]=panels[kind]??panels.bulkhead!;
  const xy=[[x,z],[x+w,z],[x+w,z+d],[x,z+d]] as const, normals=[p(0,0,-1),p(1,0,0),p(0,0,1),p(-1,0,0)];
  return [...xy.map(([a,b],i):Face=>{
    const [c,e]=xy[(i+1)%4]!,n=normals[i]!,length=Math.hypot(c-a,e-b);
    const point=(u:number,v:number,offset=0)=>p(a+(c-a)*u+n.x*offset,bottom+height*v,b+(e-b)*u+n.z*offset);
    const rect=(a:number,b:number,c:number,d:number,color:string,offset=0):Face=>({
      points:[point(a,c,offset),point(b,c,offset),point(b,d,offset),point(a,d,offset)],normal:n,color,
    });
    const details:Face[]=[];
    if(length>.8){
      details.push(rect(0,1,0,.12,dark,.007),rect(0,1,.88,.97,dark,.007));
      for(let j=0,count=Math.ceil(length/5.6);j<count;j++){
        const a=j/count+.05/count,b=(j+.94)/count;
        if(kind==='bulkhead'){
          details.push(rect(a,b,.21,.65,'#536e7b',.009),rect(a+.035/count,b-.035/count,.24,.63,light,.012));
        }else if(kind!=='beam'){
          details.push(rect(a,b,.24,.68,dark,.009),rect(a+(b-a)*.10,a+(b-a)*.7,.70,.755,signal,.012));
          if(kind==='console'||kind==='service')details.push(rect(a+(b-a)*.2,b-.06/count,.27,.39,'#7596a0',.017));
        }else details.push(rect(a,b,.46,.59,signal,.009));
      }
    }
    return {...rect(0,1,0,1,i%2?dark:light),material:kind==='bulkhead'?m.steel:m.alloy,details};
  }),horizontal(x,z,x+w,z+d,bottom+height,light,m.steel)];
}

function radiator(x:number,z:number,r:number,base:number):Face[]{
  const faces:Face[]=[];
  const tiers=[[0,1],[.55,.97],[2.25,.78],[3.1,.78],[3.38,.94],[3.6,.89]] as const;
  const ring=(tier:number,i:number)=>{
    const angle=i*Math.PI/6, [y,radius]=tiers[tier]!;
    return p(x+Math.cos(angle)*r*radius,base+y,z+Math.sin(angle)*r*radius);
  };
  for(let tier=0;tier<tiers.length-1;tier++)for(let i=0;i<12;i++){
    const angle=(i+.5)*Math.PI/6;
    faces.push({points:[ring(tier,i),ring(tier,i+1),ring(tier+1,i+1),ring(tier+1,i)],
      normal:p(Math.cos(angle),0,Math.sin(angle)),material:m.alloy,
      color:tier===3?'#a1e2eb':i%2?'#4c6878':'#768c9b'});
  }
  faces.push({points:Array.from({length:12},(_,i)=>ring(tiers.length-1,i)),
    normal:p(0,1,0),material:m.steel,color:'#3a566a'});
  return faces;
}

export function paintFrostline():Face[]{
  const out:Face[]=[];
  const X=[...new Set([0,12,23,35,54,58,101,104,105,106,116,150,...frostlineShelters.flatMap(r=>[r.x,r.x+r.w])])].sort((a,b)=>a-b);
  const Z=[...new Set([0,38,48,50,56,63,89,97,111,119,150,...frostlineShelters.flatMap(r=>[r.z,r.z+r.d])])].sort((a,b)=>a-b);
  function patch(x:number,z:number,X:number,Z:number,finish:ReturnType<typeof sectionAt>){
    if(X-x>.002&&Z-z>.002)out.push(horizontal(x,z,X,Z,0,(Math.floor(x/7)+Math.floor(z/7))%2?finish.lite:finish.dark,finish.layer));
  }
  for(let i=0;i<X.length-1;i++)for(let j=0;j<Z.length-1;j++){
    const a=X[i]!,b=Z[j]!,A=X[i+1]!,B=Z[j+1]!,finish=sectionAt((a+A)/2,(b+B)/2);
    for(let x=a;x<A;x+=7)for(let z=b;z<B;z+=7){
      const U=Math.min(x+7,A),V=Math.min(z+7,B),right=deck.x+deck.w,end=deck.z+deck.d;
      if(x>=right||U<=deck.x||z>=end||V<=deck.z)patch(x,z,U,V,finish);
      else{
        const l=Math.max(x,deck.x),r=Math.min(U,right);
        patch(x,z,l,V,finish);patch(r,z,U,V,finish);
        patch(l,z,r,Math.min(V,deck.z),finish);patch(l,Math.max(z,end),r,V,finish);
      }
    }
  }
  for(const [x,z,w,d,kind] of frostlineWalls){
    out.push(...shell(x,z,w,d,2.55,kind));
    if(kind==='tower')out.push(...radiator(x+w/2,z+d/2,Math.min(w,d)*.43,2.55));
  }
  for(const [x,z,w,d] of [[-.5,0,.5,150],[150,0,.5,150],[0,-.5,150,.5],[0,150,150,.5]] as const)
    out.push(...shell(x,z,w,d,2.9,'beam'));
  for(const r of frostlineShelters){
    const ceiling=3.45;
    out.push({...horizontal(r.x,r.z,r.x+r.w,r.z+r.d,ceiling,'#506c7a',m.steel),normal:p(0,-1,0)});
    for(let z=r.z+3;z<r.z+r.d;z+=6.5){
      out.push(...shell(r.x+.5,z,r.w-1,.24,.21,'beam',ceiling-.2));
      out.push({...horizontal(r.x+1.4,z+.08,r.x+r.w-1.4,z+.16,ceiling-.201,'#9bdeeb'),normal:p(0,-1,0)});
    }
  }
  for (const [x,z,X,Z] of [[31,101.2,48.5,101.33],[31,103.65,48.5,103.78],[54.8,87,54.95,96.7],
    [96,82,96.16,96.75],[104,55,104.16,69],[61,86,80,86.15],[84,58,101,58.15]] as const)
    out.push(horizontal(x,z,X,Z,.012,'#8bd9e4'));
  for (const z of [69,91])out.push(...shell(65,z,32,.38,.42,'beam',5.35));
  for (const x of [70,84,94])out.push(...shell(x,69,.36,22.4,.4,'beam',5.37));
  for(const x of [1,35,69,101,133]){
    const a=x-13, b=x+35, H=8+(x%11)*1.2;
    out.push({points:[p(a,0,-5),p(x+4,H,-15),p(b,0,-6)],color:'#91a4b6'});
    out.push({points:[p(x-9,H*.43,-10),p(x+4,H,-15.08),p(x+18,H*.44,-11),p(x+8,H*.51,-12)],color:'#bfccd5'});
  }
  const spans=[[deck.x,0],[deck.x+deck.run,deck.rise],[deck.x+deck.w-deck.run,deck.rise],[deck.x+deck.w,0]] as const;
  const end=deck.z+deck.d;
  for(let i=0;i<spans.length-1;i++){
    const [a,y]=spans[i]!,[b,Y]=spans[i+1]!;
    const at=(x:number,z:number,h=0)=>p(x,y+(x-a)*(Y-y)/(b-a)+h,z);
    out.push({points:[at(a,deck.z),at(b,deck.z),at(b,end),at(a,end)],normal:p(y-Y,b-a,0),
      color:'#6a8495',material:m.alloy,details:[deck.z+.18,end-.30].map(z=>({
        points:[at(a,z,.01),at(b,z,.01),at(b,z+.12,.01),at(a,z+.12,.01)],color:'#edbc71',
      }))});
    for(const z of [deck.z,end])out.push({points:[p(a,0,z),p(b,0,z),at(b,z),at(a,z)],
      normal:p(0,0,z===deck.z?-1:1),color:'#3c596b',material:m.steel});
  }
  return out;
}
