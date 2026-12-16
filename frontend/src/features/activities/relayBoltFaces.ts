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
    // A longer, tapered emissive pulse reads as travel rather than a floating bead.
    // Clamp all geometry to the distance already travelled so it cannot predate the muzzle.
    const length=Math.min(distance,reduced?.78:1.55);
    const shoulders=[dir,vert,mul(dir,-1),mul(vert,-1)];
    const rings=[{at:.08,r:.064},{at:.44,r:.047},{at:.77,r:.025}].map(({at,r})=>{
      const center=sum(head,mul(forward,-length*at));
      return shoulders.map(v=>sum(center,mul(v,r)));
    });
    const tail=sum(head,mul(forward,-length));
    const colors=warm?['#fff5d5','#ffd197','#ff933d','#b74619']:['#edffff','#a9edff','#51c7f7','#246b9c'];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      mesh.push({points:[head,rings[0]![i]!,rings[0]![j]!],color:colors[0]!,emissive:true});
      for(let k=0;k<2;k++){
        mesh.push({points:[rings[k]![i]!,rings[k+1]![i]!,rings[k+1]![j]!,rings[k]![j]!],
          color:colors[k+1]!,emissive:true});
      }
      mesh.push({points:[rings[2]![i]!,tail,rings[2]![j]!],color:colors[3]!,emissive:true});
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
