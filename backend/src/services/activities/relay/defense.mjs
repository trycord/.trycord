import { launchRelayBolt, advanceRelayBolt } from '../../voice/relay-projectiles.mjs';
export const RELAY_DEFENSE = Object.freeze({width:840,height:540,waves:4,beaconHp:120,playerHp:60,tickMs:50,limitMs:180000,waveCount:4,beacon:{x:420,y:270},chargeRadius:70});
const C=RELAY_DEFENSE;
const arena={width:C.width,height:C.height,walls:[]};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function createDefense(roster, now=Date.now()) {
  return {at:now,tick:0,phase:'active',outcome:null,wave:0,delay:0,serial:0,
    beacon:{x:C.width/2,y:C.height/2,hp:C.beaconHp,maxHp:C.beaconHp},
    players:roster.map((p,i)=>({...p,x:C.width/2+(i-1.5)*35,y:C.height/2+80,hp:C.playerHp,maxHp:C.playerHp,
      seq:-1,input:{},received:-100,nextPulse:0,nextRepair:0})), drones:[], bolts:[]};
}
export function inputDefense(s,id,body) {
  const p=s.players.find(player=>player.id===id);
  if (!p || s.phase!=='active' || !body || !Number.isSafeInteger(body.seq) || body.seq<=p.seq) return false;
  p.seq=body.seq;
  let x=Number.isFinite(body.x)?clamp(body.x,-1,1):0, y=Number.isFinite(body.y)?clamp(body.y,-1,1):0;
  const length=Math.max(1,Math.hypot(x,y));
  p.input={x:x/length,y:y/length,aim:Number.isFinite(body.aim)?body.aim:0,pulse:body.pulse===true,repair:body.repair===true};
  p.received=s.tick;
  return true;
}
export function stepDefense(s,now=Date.now()) {
  let n=Math.max(0,Math.floor((now-s.at)/C.tickMs));
  s.at+=n*C.tickMs;
  n=Math.min(n,80); // Limit work after server pauses; never catch up by teleporting.
  for(let i=0;i<n&&s.phase==='active';i++) tick(s);
}
function tick(s) {
  s.tick++;
  if(s.tick*C.tickMs>=C.limitMs){s.phase='finished';s.outcome='lost';return;}
  if(!s.drones.length && s.wave===C.waves){s.phase='finished';s.outcome='held';return;}
  if(!s.drones.length && s.tick>=s.delay){
    s.wave++; s.delay=s.tick+85;
    for(let i=0;i<s.wave+1;i++){
      const side=(i+s.wave)%4, off=60+((i*137+s.wave*67)%350);
      const hp=19+s.wave*4;
      s.drones.push({id:'drone-'+ ++s.serial,x:side===0?20:side===1?C.width-20:off,
        y:side===2?20:side===3?C.height-20:off,hp,maxHp:hp,nextAttack:0});
    }
  }
  for(const p of s.players) {
    if(p.hp<=0 || s.tick-p.received>12) continue;
    const {x,y,aim,pulse,repair}=p.input;
    p.input.pulse=false;p.input.repair=false;
    p.x=clamp(p.x+x*8,12,C.width-12);p.y=clamp(p.y+y*8,12,C.height-12);
    if(pulse&&s.tick>=p.nextPulse){
      p.nextPulse=s.tick+5;
      const {bolt}=launchRelayBolt(arena,{id:++s.serial,team:0,eye:{x:p.x,y:p.y,z:62},yaw:aim,range:470,damage:12});
      if(bolt)s.bolts.push({...bolt,ownerId:p.id});
    }
    if(repair&&s.tick>=p.nextRepair&&dist(p,s.beacon)<70){
      p.nextRepair=s.tick+10;s.beacon.hp=Math.min(s.beacon.maxHp,s.beacon.hp+2);
    }
  }
  s.bolts=s.bolts.flatMap(b=>{
    const targets=s.drones.filter(d=>d.hp>0).map(d=>({...d,z:48,radius:16,halfHeight:26}));
    const step=advanceRelayBolt(arena,b,C.tickMs/1000,targets);
    if(step.hitId){
      const target=s.drones.find(d=>d.id===step.hitId);
      if(target)target.hp=Math.max(0,target.hp-b.damage);
    }
    return step.bolt?[{...step.bolt,ownerId:b.ownerId}]:[];
  });
  s.drones=s.drones.filter(d=>d.hp>0);
  for(const d of s.drones){
    const target=s.players.find(p=>p.hp>0&&dist(d,p)<28)||s.beacon;
    const distance=dist(d,target);
    if(distance<24){
      if(s.tick>=d.nextAttack){target.hp=Math.max(0,target.hp-4);d.nextAttack=s.tick+12;}
    } else {d.x+=(target.x-d.x)/distance*2.7;d.y+=(target.y-d.y)/distance*2.7;}
  }
  if(s.beacon.hp===0 || !s.players.some(p=>p.hp>0)){s.phase='finished';s.outcome='lost';}
}
const actor=({id,name,x,y,hp,maxHp})=>({id,...(name===undefined?{}:{name}),x,y,hp,maxHp});
export function snapshotDefense(s,viewerId) {
  const who=s.players.find(p=>p.id===viewerId);
  return {tick:s.tick,elapsedMs:s.tick*C.tickMs,phase:s.phase,outcome:s.outcome,wave:s.wave,waves:C.waves,width:C.width,height:C.height,
    beaconIntegrity:s.beacon.hp/s.beacon.maxHp*100,beacon:{...s.beacon},players:s.players.map(p=>({...actor(p),connected:true,downUntil:p.hp<=0?C.limitMs:0})),drones:s.drones.map(d=>({...actor(d),kind:'rover'})),
    self:{id:who?.id||'',nextInputSequence:(who?.seq??-1)+1},
    bolts:s.bolts.map(b=>({...b,origin:b.origin?{...b.origin}:undefined}))};
}
