import type { RelayBolt, RelayBoltImpact } from '../../../../backend/src/services/voice/relay-projectiles.mjs';
import type { Face, Vec } from './relayModels';

const p=(x:number,y:number,z:number):Vec=>({x,y,z});
const sum=(a:Vec,b:Vec)=>p(a.x+b.x,a.y+b.y,a.z+b.z);
const mul=(a:Vec,k:number)=>p(a.x*k,a.y*k,a.z*k);
const cross=(a:Vec,b:Vec)=>p(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
const unit=(a:Vec)=>mul(a,1/(Math.hypot(a.x,a.y,a.z)||1));

export function relayBoltFaces(bolts:readonly RelayBolt[],scale:number,reduced=false):Face[] {
  const mesh:Face[]=[];
  for(const bolt of bolts){
    const head=p(bolt.x*scale,bolt.z*scale,bolt.y*scale);
    const forward=unit(p(bolt.vx,bolt.vz,bolt.vy));
    if(!forward.x&&!forward.y&&!forward.z)continue;
    const dir=unit(cross(forward,Math.abs(forward.y)>.92?p(1,0,0):p(0,1,0)));
    const vert=cross(forward,dir);
    const warm=bolt.team===0;
    const distance=bolt.origin?scale*Math.hypot(bolt.x-bolt.origin.x,bolt.y-bolt.origin.y,bolt.z-bolt.origin.z):Infinity;
    if(distance<.002)continue;
    const center=sum(head,mul(forward,-Math.min(distance,.055)));
    const trail=sum(head,mul(forward,-Math.min(distance,reduced?.16:.51)));
    const sides=[dir,vert,mul(dir,-1),mul(vert,-1)].map(v=>sum(center,mul(v,.074)));
    for(let i=0;i<4;i++){
      const a=sides[i]!,b=sides[(i+1)%4]!;
      mesh.push({points:[head,a,b],color:warm?'#fff0bb':'#e2ffff',emissive:true});
      mesh.push({points:[a,b,trail],color:i%2?(warm?'#ff8b38':'#4cbaec'):(warm?'#ffb96a':'#85e2ff'),emissive:true});
    }
  }
  return mesh;
}

export function relayImpactFaces(impacts:readonly RelayBoltImpact[],scale:number):Face[] {
  return impacts.flatMap(impact=>{
    const v=p(impact.x*scale,impact.z*scale,impact.y*scale);
    const color=impact.team===0?'#ffe9a9':'#bdf6ff';
    const a=sum(v,p(0,.15,0)),b=sum(v,p(.12,0,0)),c=sum(v,p(0,-.08,0)),d=sum(v,p(-.12,0,0));
    const e=sum(v,p(0,0,.12)),f=sum(v,p(0,0,-.12));
    return [[a,b,e],[a,e,d],[a,d,f],[a,f,b],[c,b,e],[c,e,d],[c,d,f],[c,f,b]].map(points=>({points,color,emissive:true}));
  });
}
