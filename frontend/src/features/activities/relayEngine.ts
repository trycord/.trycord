import { relayOperativeCandidates } from './relayOperativeProjection';
import type { HybridRelayActor } from './relayWebGL';
import { relayDetailedOperatives } from './relayOperativeDetail';
import { newSignalMission, SIGNAL_GUARDS, SIGNAL_MAP, SIGNAL_TIME, signalObjectiveFaces, SIGNAL_OBJECTIVES, tickSignal, type SignalMission } from './relaySignalMission';
import { paintRelayWorld } from './relayWebGL';
import { relayBoltFaces, relayImpactFaces } from './relayBoltFaces';
import { RelayImpactEffects } from './relayImpactEffects';
import { advanceRelayBolt, launchRelayBolt, relayBoltRadius, resolveRelayMelee, type RelayBolt, type RelayBoltImpact } from '../../../../backend/src/services/voice/relay-projectiles.mjs';
import type { RelayPose } from './relayLocomotion';
import { loadoutProfile } from './relayLoadouts';
import { arenaPaint, arenaTheme } from './relayArenaSets';
import { eyeHeight, makeBody, moveBody, pitchLimit, sight, terrainHeight, terrainOccludes, type Body } from '../../../../backend/src/services/voice/relay-motion.mjs';
export { eyeHeight, pitchLimit, terrainHeight };
import { graphicsProfile, type RelayQuality } from './RelayGraphics';
import { defaultRelayMap, isRelayLocalMap, localRelayTimer, relayLocalSpawn, relayPracticeMap, type Arena } from './relayMaps';
export type { Arena } from './relayMaps';
import { detailedOperative, drawTagger, operative, relayRemoteEquipment, type Face, type Tagger, type TaggerMotion, type Vec } from './relayModels';
export type { Vec } from './relayModels';
type Target = Vec & { key?:string; hit: boolean; integrity?: number; frost?: boolean; modelYaw?: number; emitterPitch?:number; tagger?:Tagger; pose?:RelayPose };
export type RelayPracticeFormat = 'trial' | 'range' | 'explore';
type OpenPractice = {format:'range'|'explore';elapsed:number;hits:number;tags:number;resetAt:number[]};
export type State = { tactileSurfaces?:boolean; practice?:OpenPractice; mission?:SignalMission; bolts?:RelayBolt[]; pendingLaunchImpact?:RelayBoltImpact; anchoredLens?:boolean; boltImpacts?:RelayBoltImpact[]; impactEffects?:RelayImpactEffects; nextBoltId?:number; player: Vec; yaw: number; targets: Target[]; remaining: number; state: 'ready' | 'playing' | 'ended'; pulse: number; cooldown?:number; cooldownCycleMs?:number; arena?: Arena; pitch?: number; body?: Body; tagger?:Tagger; frost?:boolean; hideTagger?:boolean; quality?:RelayQuality; hideMinimap?:boolean; suppressFlash?:boolean; confirmTime?:number; preview?:boolean; taggerMotion?:TaggerMotion };
export const ROUND_SECONDS = 45;
export const DRONE_RADIUS = .43;
import { relayMetersPerTick } from './relayFoundryMap';
export const arenaScale = relayMetersPerTick;
export function newRound(mapId?: string, enhanced=false,format:RelayPracticeFormat='trial'): State {
  const map=relayPracticeMap(mapId);
  const useBody=enhanced||isRelayLocalMap(map.id);
  const arena=useBody?map:{...map,relief:undefined};
  const spawn=relayLocalSpawn(map.id)??{x:54,y:arena.height/2};
  return { arena,
    ...(format==='trial'?{}:{practice:{format,elapsed:0,hits:0,tags:0,resetAt:[]}}),
    impactEffects:new RelayImpactEffects(), pitch:0, body:useBody?makeBody(spawn.x,spawn.y):undefined, player:{x:spawn.x*arenaScale,y:eyeHeight*arenaScale,z:spawn.y*arenaScale}, yaw:Math.PI/2,
    targets:format==='explore'?[]:arena.drones.map(([x,z])=>({x:x!*arenaScale,y:(eyeHeight+terrainHeight(arena.relief,x!,z!))*arenaScale,z:z!*arenaScale,hit:false,integrity:100})),
    remaining:localRelayTimer(map.id)??ROUND_SECONDS,state:'ready',pulse:0 };
}
export function newSignalRound(enhanced=false):State{
  const state=newRound(SIGNAL_MAP,enhanced);
  state.mission=newSignalMission();
  state.remaining=SIGNAL_TIME;
  state.targets=SIGNAL_GUARDS.map(({x,z})=>({x:x*arenaScale,z:z*arenaScale,y:1.55,hit:false,integrity:66,frost:true}));
  return state;
}
function missionInterference(state:State){
  const from=state.player,arena=state.arena??defaultRelayMap;
  return state.targets.some(target=>{
    const distance=Math.hypot(target.x-from.x,target.z-from.z);
    if(target.hit||distance>2.65)return false;
    const cuts=Math.ceil(distance/.12);
    for(let i=1;i<cuts;i++){
      const t=i/cuts;
      if(solid(arena,from.x+(target.x-from.x)*t,from.z+(target.z-from.z)*t,0))return false;
    }
    return true;
  });
}
function stepMission(state:State,seconds:number){
  if(!state.mission||seconds<=0)return;
  tickSignal(state.mission,state.remaining,seconds,state.player,state.remaining>0&&missionInterference(state));
  if(state.mission.outcome){state.state='ended';state.bolts=[];}
}
function solid(arena: Arena, x:number,z:number,margin:number) {
  x/=arenaScale; z/=arenaScale; margin/=arenaScale;
  return x<margin || z<margin || x>arena.width-margin || z>arena.height-margin ||
    arena.walls.some(r=>x>r.x-margin && x<r.x+r.w+margin && z>r.y-margin && z<r.y+r.h+margin);
}
export function step(state: State, seconds: number, forward: number, side: number, turn: number, tilt=0, jump=false) {
  if (state.state !== 'playing') return;
  const dt = Math.min(.08, Math.max(0, seconds));
  const practice=state.practice;
  if(practice){
    practice.elapsed+=dt;
    if(practice.format==='range')state.targets.forEach((target,i)=>{
      if(target.hit&&practice.resetAt[i]!<=practice.elapsed){target.hit=false;target.integrity=100;}
    });
  }else state.remaining = Math.max(0, state.remaining-dt);
  state.pulse = Math.max(0,state.pulse-dt);
  state.cooldown=Math.max(0,(state.cooldown??0)-dt);
  state.confirmTime=Math.max(0,(state.confirmTime??0)-dt);
  state.boltImpacts=state.pendingLaunchImpact?[state.pendingLaunchImpact]:[];
  state.pendingLaunchImpact=undefined;
  if (!practice&&!state.remaining) { stepMission(state,dt); state.state='ended'; state.bolts=[];return; }
  if(dt>0)advancePracticeBolts(state,dt);
  if(!practice&&(!state.remaining||(!state.mission&&state.targets.every(t=>t.hit)))){state.state='ended';state.bolts=[];return;}
  state.yaw = (state.yaw+turn+Math.PI*2)%(Math.PI*2);
  if(state.body){
    state.pitch=Math.max(-pitchLimit,Math.min(pitchLimit,(state.pitch??0)+tilt));
    const a=Math.sin(state.yaw), b=Math.cos(state.yaw);
    moveBody(state.body,dt,a*forward+b*side,b*forward-a*side,jump,
      (x,z)=>!solid(state.arena??defaultRelayMap,x*arenaScale,z*arenaScale,.29),state.arena?.relief);
    state.player.x=state.body.x*arenaScale;
    state.player.z=state.body.y*arenaScale;
    state.player.y=(eyeHeight+state.body.lift)*arenaScale;
    stepMission(state,dt);
    return;
  }
  const a=Math.sin(state.yaw), b=Math.cos(state.yaw), speed=3.55*dt/Math.max(1,Math.hypot(forward,side));
  const dx=(a*forward+b*side)*speed,dz=(b*forward-a*side)*speed;
  if (!solid(state.arena??defaultRelayMap,state.player.x+dx,state.player.z,.29)) state.player.x+=dx;
  if (!solid(state.arena??defaultRelayMap,state.player.x,state.player.z+dz,.29)) state.player.z+=dz;
  stepMission(state,dt);
}
export function relayTouchAimSpeed(state:State) {
  // Practice-only friction: no snapping, tracking, wider hit ray, or extra damage.
  const [vx,vz,vy]=sight(Math.PI/2-state.yaw,state.pitch??0);
  const a=state.player,arena=state.arena??defaultRelayMap;
  const heightPoint=(v:Vec)=>({x:v.x/arenaScale,y:v.z/arenaScale,z:v.y/arenaScale});
  for(const target of state.targets){
    if(target.hit)continue;
    const dx=target.x-a.x,dy=target.y-a.y,dz=target.z-a.z,dist=Math.hypot(dx,dy,dz);
    if(!dist||dist>13||(dx*vx+dy*vy+dz*vz)/dist<Math.cos(.115))continue;
    if(terrainOccludes(arena.relief,heightPoint(a),heightPoint(target)))continue;
    const cuts=Math.ceil(dist/.12);
    let blocked=false;
    for(let i=1;i<cuts;i++){
      const t=i/cuts;
      if(a.y+dy*t<2.55&&solid(arena,a.x+dx*t,a.z+dz*t,0)){blocked=true;break;}
    }
    if(!blocked)return .58;
  }
  return 1;
}

const practiceTargets=(state:State)=>state.targets.flatMap((t,id)=>t.hit?[]:[{
  id:String(id),x:t.x/arenaScale,y:t.z/arenaScale,z:t.y/arenaScale,radius:DRONE_RADIUS/arenaScale,
}]);

function damagePracticeTarget(state:State,id:string,damage:number){
  const n=Number(id),target=state.targets[n];
  if(!target||target.hit)return;
  target.integrity=Math.max(0,(target.integrity??100)-damage);
  target.hit=target.integrity===0;
  if(state.practice?.format==='range'){
    state.practice.hits++;
    if(target.hit){
      state.practice.tags++;
      state.practice.resetAt[n]=state.practice.elapsed+1.25;
    }
  }
  state.confirmTime=.19;
}

function advancePracticeBolts(state:State,seconds:number) {
  if(!state.bolts?.length)return;
  const targets=practiceTargets(state);
  const pending:RelayBolt[]=[];
  for(const previous of state.bolts){
    const flight=advanceRelayBolt(state.arena??defaultRelayMap,previous,seconds,targets.filter(t=>!state.targets[Number(t.id)]?.hit));
    if(flight.impact)state.boltImpacts?.push(flight.impact);
    if(flight.hitId!==undefined)damagePracticeTarget(state,flight.hitId,previous.damage??loadoutProfile(undefined).damage);
    if(flight.bolt)pending.push(flight.bolt);
  }
  state.bolts=pending;
}

export function fire(state: State) {
  if (state.state!=='playing'||(state.cooldown??0)>0) return false;
  const profile=loadoutProfile(state.tagger);
  state.cooldown=profile.cycleMs/1000;
  state.cooldownCycleMs=profile.cycleMs;
  state.pulse=.19;
  const id=(state.nextBoltId??0)+1;
  state.nextBoltId=id;
  const from=state.player,arena=state.arena??defaultRelayMap;
  const aim={id,team:0,eye:{x:from.x/arenaScale,y:from.z/arenaScale,z:from.y/arenaScale},
    yaw:Math.PI/2-state.yaw,pitch:state.pitch??0,range:profile.range};
  if(profile.delivery==='melee'){
    const cut=resolveRelayMelee(arena,{...aim,coneDegrees:profile.coneDegrees},practiceTargets(state));
    if(cut.hitId!==undefined)damagePracticeTarget(state,cut.hitId,profile.damage);
    if(cut.impact)state.pendingLaunchImpact=cut.impact;
    return true;
  }
  const shot=launchRelayBolt(arena,{...aim,damage:profile.damage,boltSpeed:profile.boltSpeed,radius:relayBoltRadius(profile.coneDegrees)});
  state.bolts??=[];
  if(state.bolts.length<8&&shot.bolt)state.bolts.push(shot.bolt);
  if(shot.impact)state.pendingLaunchImpact=shot.impact;
  return true;
}

const p=(x:number,y:number,z:number):Vec=>({x,y,z});
function drone(t: Target,detailed:boolean):Face[] {
  if (t.hit) return [];
  const {x,y,z}=t,r=DRONE_RADIUS;
  if(t.modelYaw!==undefined)return detailed
    ? detailedOperative(x,y-1.55,z,t.modelYaw,!!t.frost,t.pose,t.emitterPitch,t.tagger??'carbine')
    : operative(x,y-1.55,z,t.modelYaw,!!t.frost,t.pose,t.emitterPitch);
  // Six-sided training drone. All visible pieces stay inside the existing
  // training hit volume; the optical band does not affect what counts as a tag.
  const sides=6;
  const ring=(radius:number,up:number)=>Array.from({length:sides},(_,i)=>{
    const angle=(i+.5)*Math.PI*2/sides;
    return p(x+Math.cos(angle)*radius,y+up,z+Math.sin(angle)*radius);
  });
  const a=ring(r*.68,r*.66),b=ring(r*.93,r*.17),c=ring(r*.93,-r*.17),d=ring(r*.68,-r*.66);
  const visor=t.frost?'#8be2ff':'#ffe6ad', shell=['#b5b4ab','#888d8f','#5b626a'];
  const faces:Face[]=[{points:a,color:'#c2c2b9',normal:p(0,1,0)},{points:d,color:'#414b54',normal:p(0,-1,0)}];
  const lerp=(i:Vec,j:Vec,t:number)=>p(i.x+(j.x-i.x)*t,i.y+(j.y-i.y)*t,i.z+(j.z-i.z)*t);
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides,n=p(Math.cos((i+1)*Math.PI*2/sides),0,Math.sin((i+1)*Math.PI*2/sides));
    const lower=c[i]!,lowerEnd=c[j]!,upper=b[i]!,upperEnd=b[j]!;
    faces.push(
      {points:[a[i]!,a[j]!,upperEnd,upper],color:shell[i%3]!,normal:p(n.x,.4,n.z)},
      {points:[lower,lowerEnd,upperEnd,upper],color:'#192530',normal:n,details:[
        {points:[lerp(lower,lowerEnd,.18),lerp(lower,lowerEnd,.82),lerp(upper,upperEnd,.82),lerp(upper,upperEnd,.18)],color:visor},
      ]},
      {points:[lower,lowerEnd,d[j]!,d[i]!],color:shell[(i+1)%3]!,normal:p(n.x,-.4,n.z)},
    );
  }
  return faces;
}
function clip(points: Vec[]) {
  const out:Vec[]=[]; const near=.14;
  for(let i=0;i<points.length;i++){
    const a=points[i]!,b=points[(i+1)%points.length]!;
    if(a.z>=near) out.push(a);
    if((a.z>=near)!==(b.z>=near)){
      const t=(near-a.z)/(b.z-a.z);
      out.push(p(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,near));
    }
  }
  return out;
}
export function arenaScene(arena:Arena){return arenaPaint(arena,arenaScale);}
const shades=new Map<string,string>();
function mist(color:string,fog:string,depth:number,lit:number){
  const level=Math.min(11,Math.max(0,Math.round((depth-2)*.65)));
  if(level===0&&lit===0)return color;
  const key=color+fog+':'+level+':'+lit;
  const cached=shades.get(key);if(cached)return cached;
  const from=Number.parseInt(color.slice(1),16),toward=Number.parseInt(fog.slice(1),16),opacity=level*.035;
  if(color.length!==7||!Number.isFinite(from))return color;
  const result='#'+[16,8,0].map(shift=>Math.max(0,Math.min(255,Math.round(
    ((from>>shift)&255)*(1-opacity)+((toward>>shift)&255)*opacity+lit,
  ))).toString(16).padStart(2,'0')).join('');
  if(shades.size>=4096)shades.clear();
  shades.set(key,result);return result;
}
export function outsideRelayView(points:Vec[],horizontal:number,above:number,below:number){
  // Cull only when every vertex is outside the same plane. Geometry that
  // straddles the near plane still reaches the clipper.
  return points.every(v=>v.z<.14)
    ||points.every(v=>v.x>v.z*horizontal)
    ||points.every(v=>v.x< -v.z*horizontal)
    ||points.every(v=>v.y>v.z*above)
    ||points.every(v=>v.y< -v.z*below);
}
function minimap(ctx:CanvasRenderingContext2D, state:State, arena:Arena, width:number,height:number) {
  const diameter=Math.round(Math.min(width*.17,height*.182));
  const size=diameter*.69,s=size/Math.max(arena.width,arena.height);
  const cx=Math.max(12,width*.018)+diameter*.5,cy=Math.max(12,height*.033)+diameter*.5;
  const w=arena.width*s,h=arena.height*s,x=cx-w*.5,y=cy-h*.5;
  ctx.save();
  ctx.beginPath();ctx.arc(cx,cy,diameter*.5,0,Math.PI*2);
  ctx.fillStyle='#0e151fed';ctx.fill();
  ctx.strokeStyle='#8194a7';ctx.lineWidth=1.5;ctx.stroke();ctx.clip();
  ctx.strokeStyle='#344052';ctx.lineWidth=.6;ctx.beginPath();
  for(let i=1;i<6;i++){ctx.moveTo(x+w*i/6,y);ctx.lineTo(x+w*i/6,y+h);}
  for(let i=1;i<4;i++){ctx.moveTo(x,y+h*i/4);ctx.lineTo(x+w,y+h*i/4);}
  ctx.stroke();
  ctx.fillStyle='#8997a8';
  for(const r of arena.walls) ctx.fillRect(x+r.x*s,y+r.y*s,r.w*s,r.h*s);
  if(arena.relief){const r=arena.relief;ctx.strokeStyle='#c2b9ec';ctx.strokeRect(x+r.x*s,y+r.y*s,r.w*s,r.h*s);}
  if(state.mission){
    const goal=SIGNAL_OBJECTIVES[state.mission.stage];
    if(goal){
      ctx.fillStyle='#ffcd85';ctx.beginPath();
      ctx.arc(x+goal.x*s,y+goal.z*s,Math.max(2.4,w*.024),0,Math.PI*2);ctx.fill();
    }
  }
  const a=x+state.player.x/arenaScale*s,b=y+state.player.z/arenaScale*s;
  ctx.translate(a,b);ctx.rotate(-state.yaw);
  ctx.fillStyle='#fff4e6';ctx.strokeStyle='#0e151f';ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(0,6);ctx.lineTo(-3.3,-3);ctx.lineTo(0,-1.7);ctx.lineTo(3.3,-3);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.restore();
}
// A small deterministic burst, generated from the UI's local event timer.
// No particle instances, GPU allocations, or additional network events.
function relayParticles(ctx:CanvasRenderingContext2D,state:State,width:number,height:number,detail:number,emitter:{x:number;y:number}){
  if(state.suppressFlash||detail===0)return;
  const pulse=state.pulse,confirmed=state.confirmTime??0;
  if(pulse<=0&&confirmed<=0)return;
  const unit=Math.max(.6,height/360);
  if(pulse>0&&state.tagger!=='arc-blade'){
    const t=1-Math.min(1,pulse/.19);
    const count=detail===1?4:detail===2?7:detail===3?10:14;
    ctx.fillStyle=state.frost?'#a6eafa':'#ffd192';
    ctx.globalAlpha=(1-t)*.65;
    for(let i=0;i<count;i++){
      const angle=i*2.399963,spread=(1+t*5)*unit;
      const x=emitter.x+Math.cos(angle)*spread;
      const y=emitter.y+Math.sin(angle)*spread;
      const size=(i%3+1)*unit*(1-t*.5);
      ctx.fillRect(x,y,size*1.9,size);
    }
  }
  if(confirmed>0){
    const t=1-Math.min(1,confirmed/.19);
    ctx.globalAlpha=(1-t)*.76;ctx.fillStyle='#ffe2ab';
    for(let i=0;i<5;i++){
      const angle=i*2.399963;
      const radius=(8+t*21)*unit;
      ctx.fillRect(width*.5+Math.cos(angle)*radius,height*.46+Math.sin(angle)*radius,2*unit,2*unit);
    }
  }
  ctx.globalAlpha=1;
}
export function render(ctx: CanvasRenderingContext2D, state: State, width: number, height: number, scene: Face[]=arenaScene(state.arena??defaultRelayMap)) {
  const player=state.player,c=Math.cos(state.yaw),s=Math.sin(state.yaw);
  const profile=graphicsProfile(state.quality),focal=width*.66,mid=height*.46;
  const horizontal=(width/2+2)/focal,above=(mid+2)/focal,below=(height-mid+2)/focal;
  const project=(point:Vec)=>[width/2+point.x/point.z*focal,mid-point.y/point.z*focal] as const;
  const sky=ctx.createLinearGradient(0,0,0,height*.68);
  const theme=arenaTheme(state.arena?.id);
  sky.addColorStop(0,theme.sky[0]);sky.addColorStop(1,theme.sky[1]);
  ctx.fillStyle=sky;ctx.fillRect(0,0,width,height);
  const cp=Math.cos(state.pitch??0), sp=Math.sin(state.pitch??0);
  const toCamera=(v:Vec)=>{
    const x=v.x-player.x,z=v.z-player.z,y=v.y-player.y,d=x*s+z*c;
    return p(x*c-z*s,y*cp-d*sp,d*cp+y*sp);
  };
  const hybrid:HybridRelayActor[]=[];
  const meshes=(()=>{
    if(profile.details<2)return state.targets.flatMap(target=>{
      const dx=target.x-player.x,dz=target.z-player.z;
      if((dx*s+dz*c)*cp+(target.y-player.y)*sp<-.85)return [];
      return drone(target,false);
    });
    const visibleTargets=state.targets.flatMap((target,index)=>{
      const dx=target.x-player.x,dz=target.z-player.z,d=dx*s+dz*c,dy=target.y-player.y;
      if(target.hit||d*cp+dy*sp<-.85)return [];
      const distanceSquared=dx*dx+dz*dz;
      // Keep coarse geometry if a model may still enter frame. Only hero-detail
      // eligibility is pared down here; silhouettes and visibility stay intact.
      const centerY=dy-.68,depth=d*cp+centerY*sp,x=dx*c-dz*s,y=centerY*cp-d*sp;
      const heroVisible=depth>0&&Math.abs(x)<depth*horizontal+.90&&
        y>-depth*below-.90&&y<depth*above+.90;
      return [{target,index,distanceSquared,heroVisible}];
    });
    const premium=relayDetailedOperatives(visibleTargets.filter(({target,distanceSquared,heroVisible})=>
      heroVisible&&target.modelYaw!==undefined&&distanceSquared<profile.robotRange**2),profile.details,
      ctx.canvas?.dataset?.renderer==='canvas2d');
    const selected=new Set(!state.preview&&ctx.canvas?.dataset?.renderer!=='canvas2d'
      ? relayOperativeCandidates(visibleTargets.flatMap(v=>v.heroVisible&&v.target.modelYaw!==undefined&&v.target.key
        ? [{...v,key:v.target.key}]:[]),profile.details).map(v=>v.index):[]);
    return visibleTargets.flatMap(({target,index,distanceSquared})=>{
      const fallback=drone(target,target.modelYaw===undefined?distanceSquared<profile.robotRange**2:premium.has(index));
      if(!selected.has(index)||target.modelYaw===undefined||!target.key)return fallback;
      const floor=target.y-eyeHeight*arenaScale;
      hybrid.push({actor:{key:target.key,x:target.x,y:floor,z:target.z,frost:!!target.frost,yaw:target.modelYaw,
        pitch:target.emitterPitch,pose:target.pose,tagger:target.tagger},
        fallback,equipment:()=>relayRemoteEquipment(target.x,floor,target.z,target.modelYaw!,!!target.frost,target.emitterPitch,target.tagger??'carbine')});
      return [];
    });
  })();
  if(state.mission)meshes.push(...signalObjectiveFaces(state.mission));
  if(!state.preview&&state.bolts?.length)meshes.push(...relayBoltFaces(state.bolts,arenaScale,state.suppressFlash));
  if(!state.preview){
    if(!state.suppressFlash&&state.boltImpacts?.length)
      meshes.push(...relayImpactFaces(state.boltImpacts.filter(impact=>impact.kind==='target'),arenaScale));
    if(state.impactEffects){
      const now=performance.now();
      if(state.boltImpacts?.length)state.impactEffects.observe(state.boltImpacts,state.arena??defaultRelayMap,now);
      meshes.push(...state.impactEffects.faces(player,now,arenaScale,profile.details,!!state.suppressFlash));
    }
  }
  const gpu=paintRelayWorld(ctx,state,scene,meshes,theme.fog,profile.details,width,height,state.preview||state.hideTagger?undefined:{
    id:state.tagger??'carbine',frost:!!state.frost,pulse:state.suppressFlash?0:state.pulse,motion:state.taggerMotion,anchoredLens:state.anchoredLens!==false,
  },undefined,hybrid,state.tactileSurfaces);
  if(!gpu){
    const seen:{view:Vec[];color:string;details?:Face[];depth:number;lit:number}[]=[];
    function gather(faces:Face[]){
      for(const {points,color,normal,details} of faces){
      const a=points[0]!;
      if(normal&&(player.x-a.x)*normal.x+(player.y-a.y)*normal.y+(player.z-a.z)*normal.z<=0) continue;
      const projected=points.map(toCamera);
      if(outsideRelayView(projected,horizontal,above,below))continue;
      const view=projected.every(v=>v.z>=.14)?projected:clip(projected);
      if(view.length<3)continue;
      const lit=normal&&profile.details>=2?normal.y>0?3:normal.y<0?-4:normal.z===-1?6:normal.x===1?-4:0:0;
      seen.push({view,color,details,depth:view.reduce((sum,v)=>sum+v.z,0)/view.length,lit});
      }
    }
    gather(scene);gather(meshes);for(const candidate of hybrid)gather(candidate.fallback);seen.sort((a,b)=>b.depth-a.depth);
    const polygon=(view:Vec[],color:string)=>{
      if(view.length<3)return;
      ctx.beginPath();
      view.forEach((v,i)=>{const [a,b]=project(v);
        if(i) ctx.lineTo(a,b);else ctx.moveTo(a,b);});
      ctx.closePath();ctx.fillStyle=color;ctx.fill();
    };
    for(const {view,color,depth,details,lit} of seen){
      polygon(view,mist(color,theme.fog,depth,lit));
      const detailsRange=profile.details===4?Infinity:profile.details===3?17:profile.details===2?12:profile.details===1?7:4;
      if(details&&depth<detailsRange)for(const detail of details){
        const face=detail.points.map(toCamera);
        if(outsideRelayView(face,horizontal,above,below))continue;
        polygon(face.every(v=>v.z>=.14)?face:clip(face),mist(detail.color,theme.fog,depth,lit));
        if(!detail.mark||face.some(point=>point.z<.24))continue;
        const left=project(face[3]!),right=project(face[2]!),base=project(face[0]!);
        const ax=right[0]-left[0], ay=right[1]-left[1], bx=base[0]-left[0], by=base[1]-left[1];
        if(Math.hypot(ax,ay)<25||Math.hypot(bx,by)<7)continue;
        ctx.save();
        ctx.transform(ax/100,ay/100,bx/24,by/24,left[0],left[1]);
        ctx.fillStyle='#efe6d6';ctx.font='700 13px monospace';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(detail.mark,50,12,88);ctx.restore();
      }
    }
  }
  if(state.preview)return;
  const x=width*.5,y=height*.46;
  if((state.confirmTime??0)>0){
    ctx.strokeStyle='#fff2d6';ctx.lineWidth=1.5;ctx.beginPath();
    for(const dx of [-1,1])for(const dy of [-1,1]){
      ctx.moveTo(x+dx*4,y+dy*4);ctx.lineTo(x+dx*9,y+dy*9);
    }
    ctx.stroke();
  }
  if(!state.hideTagger){
    const emitter=(gpu&&gpu.emitter)||drawTagger(ctx,width,height,state.tagger??'carbine',state.suppressFlash?0:state.pulse,!!state.frost,state.taggerMotion,state.anchoredLens!==false);
    relayParticles(ctx,state,width,height,profile.details,emitter);
  }
  if(!state.hideMinimap)minimap(ctx,state,state.arena??defaultRelayMap,width,height);
}
