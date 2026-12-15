import type { RelayBoltImpact } from '../../../../backend/src/services/voice/relay-projectiles.mjs';
import type { Arena } from './relayMaps';
import type { Face, Vec } from './relayModels';

const MAX_EVENTS=18;
const MAX_SEEN=192;
const SCORCH_MS=2800;
const SPARK_MS=360;
// The server reports the bolt's center on contact, up to 6 arena units
// outside the solid. Do not cast through the arena to guess another surface.
const CONTACT_EPSILON=6.1;
const WALL_HEIGHT=102;
const p=(x:number,y:number,z:number):Vec=>({x,y,z});

export type ImpactWall={ axis:'x'|'y'; position:number; normal:-1|1; margin:number };

export function relayImpactWall(arena:Arena,impact:RelayBoltImpact):ImpactWall|undefined {
  if(impact.kind!=='cover'||impact.z<8)return;
  const nearby:{wall:ImpactWall;gap:number}[]=[];
  function side(axis:'x'|'y',position:number,sign:-1|1,min:number,max:number,height:number){
    const across=impact[axis==='x'?'y':'x'];
    const gap=(impact[axis]-position)*sign;
    const margin=Math.min(across-min,max-across,impact.z,height-impact.z);
    // Keep the entire mark on the face, rather than wrapping around a corner.
    if(gap>=-.025&&gap<=CONTACT_EPSILON&&margin>=3.5)
      nearby.push({wall:{axis,position,normal:sign,margin},gap});
  }
  side('x',0,1,0,arena.height,128);
  side('x',arena.width,-1,0,arena.height,128);
  side('y',0,1,0,arena.width,128);
  side('y',arena.height,-1,0,arena.width,128);
  for(const w of arena.walls){
    side('x',w.x,-1,w.y,w.y+w.h,WALL_HEIGHT);
    side('x',w.x+w.w,1,w.y,w.y+w.h,WALL_HEIGHT);
    side('y',w.y,-1,w.x,w.x+w.w,WALL_HEIGHT);
    side('y',w.y+w.h,1,w.x,w.x+w.w,WALL_HEIGHT);
  }
  nearby.sort((a,b)=>a.gap-b.gap);
  if(nearby[1]&&Math.abs(nearby[0]!.gap-nearby[1].gap)<.45)return;
  return nearby[0]?.wall;
}

type Seen={ impact:RelayBoltImpact; wall?:ImpactWall; born:number };

function seed(id:number,salt:number){
  return (Math.imul(id^(salt*37),1597334677)>>>0)/4294967296;
}

function scorch(entry:Seen,age:number,scale:number,reduced:boolean):Face[] {
  const {impact,wall}=entry;
  if(!wall)return [];
  const center=wall.axis==='x'
    ?p(wall.position*scale,impact.z*scale,impact.y*scale)
    :p(impact.x*scale,impact.z*scale,wall.position*scale);
  const normal=wall.axis==='x'?p(wall.normal,0,0):p(0,0,wall.normal);
  const radial=Math.min(wall.margin*scale*.86,.041+seed(impact.id,3)*.016);
  const shrink=reduced?1:Math.min(1,(SCORCH_MS-age)/420);
  const at=(theta:number,r:number,offset:number)=>{
    const u=Math.cos(theta)*r*radial*shrink;
    const v=Math.sin(theta)*r*radial*shrink;
    // A small outward offset makes the superficial mark visible even on the
    // older painter without moving the wall, hit point or projectile.
    return wall.axis==='x'?p(center.x+normal.x*offset,center.y+v,center.z+u)
      :p(center.x+u,center.y+v,center.z+normal.z*offset);
  };
  const n=9;
  const ring=Array.from({length:n},(_,i)=>seed(impact.id,i+4)*.26+.78);
  const border=ring.map((r,i)=>at(i*Math.PI*2/n,r,.008));
  const inside=ring.map((r,i)=>at(i*Math.PI*2/n,r*.57,.011));
  const hot=!reduced&&age<215;
  const warm=impact.team===0;
  const faces:Face[]=[{points:inside,color:hot?(warm?'#431e16':'#182d35'):'#161619',normal}];
  for(let i=0;i<n;i++){
    const j=(i+1)%n;
    faces.push({points:[inside[i]!,inside[j]!,border[j]!,border[i]!],
      color:hot&&i===2?(warm?'#a95b37':'#45778b'):(i%2?'#292427':'#332723'),normal});
  }
  return faces;
}

function sparks(entry:Seen,age:number,scale:number,detail:number):Face[] {
  const {impact,wall}=entry;
  if(!Number.isFinite(age)||age<0||age>=SPARK_MS)return [];
  const time=age/1000,decay=1-age/SPARK_MS;
  const origin=p(impact.x*scale,impact.z*scale,impact.y*scale);
  const faces:Face[]=[];
  const count=Math.max(3,Math.min(8,3+detail));
  for(let i=0;i<count;i++){
    const phase=i*2.399963+seed(impact.id,0)*Math.PI*2;
    const speed=.7+seed(impact.id,i+4)*1.8;
    const curl=speed*Math.cos(phase)*.72;
    const spread=speed*Math.sin(phase)*.78+.36;
    const jump=.7+seed(impact.id,i+5)*.8;
    let dx=curl,dz=spread;
    if(wall){
      if(wall.axis==='x'){dx=wall.normal*jump;dz=curl;}
      else {dx=curl;dz=wall.normal*jump;}
    }
    const at=(t:number)=>p(origin.x+dx*t,origin.y+spread*t-t*t*3.1,origin.z+dz*t);
    const head=at(time), tail=at(Math.max(0,time-.05*decay));
    const size=.018+decay*.029;
    const warm=impact.team===0;
    const color=i%3===0?(warm?'#ffd89e':'#c6f3ff'):(age>190?(warm?'#994d32':'#28677d'):(warm?'#f98b58':'#68c4e7'));
    faces.push({points:[tail,p(head.x-size,head.y,head.z),p(head.x,head.y+size,head.z+size),
      p(head.x+size,head.y,head.z-size)],color,emissive:true});
  }
  return faces;
}

// A renderer-local ledger. Retained hit packets dedupe by id; no action is
// sent back to the match and no impact can be inferred from a button press.
export class RelayImpactEffects {
  private entries:Seen[]=[];
  private remembered=new Set<number>();

  observe(impacts:readonly RelayBoltImpact[],arena:Arena,now:number) {
    if(!Number.isFinite(now))return;
    for(const impact of impacts.slice(0,16)){
      if(impact?.kind!=='cover'||!Number.isSafeInteger(impact.id)||impact.id<0||this.remembered.has(impact.id)||
        !Number.isFinite(impact.x)||!Number.isFinite(impact.y)||!Number.isFinite(impact.z))continue;
      this.remembered.add(impact.id);
      if(this.remembered.size>MAX_SEEN)this.remembered.delete(this.remembered.values().next().value!);
      const wall=relayImpactWall(arena,impact);
      this.entries.push({impact,wall,born:now});
    }
    if(this.entries.length>MAX_EVENTS)this.entries.splice(0,this.entries.length-MAX_EVENTS);
  }

  faces(player:Vec,now:number,scale:number,detail:number,reduced:boolean):Face[] {
    if(!Number.isFinite(now))return [];
    this.entries=this.entries.filter(e=>now-e.born<(e.wall?SCORCH_MS:SPARK_MS));
    const mesh:Face[]=[];
    for(const entry of this.entries){
      const {impact,born}=entry,age=now-born;
      if(age<0||Math.hypot(player.x-impact.x*scale,player.z-impact.y*scale)>14)continue;
      if(entry.wall)mesh.push(...scorch(entry,age,scale,reduced));
      if(!reduced)mesh.push(...sparks(entry,age,scale,detail));
    }
    return mesh;
  }
}
