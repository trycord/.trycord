const {randomUUID,randomInt}=require('node:crypto');
const live=require('./relay-live');
const {isBlocked}=require('../privacy');
const {isRestricted,describeEffective}=require('../enforcement');
const db=require('../../db');
const maps=require('./relay-maps.json');

const waiting=new Map(), seats=new Map();
const TTL=15_000, CAPACITY=64, BOT_WAIT_MS=12_000;
let serial=Promise.resolve(), pending=0;

function cleanup(now=Date.now()){
  for(const [id,entry] of waiting)if(now-entry.seen>TTL)waiting.delete(id);
  for(const [id,room] of seats)if(!live.matchId(room))seats.delete(id);
}
function removeRoom(room){
  for(const [id,key] of seats)if(key===room)seats.delete(id);
}
async function mayPlay(id){
  const user=await db.get('SELECT enforcement_state, enforcement_expires_at FROM users WHERE id = ?', [id]);
  return !!user&&!describeEffective(user)&&!await isRestricted(id,'VOICE');
}
function state(id, botsEnabled) {
  const room=seats.get(id);
  return {viewerId:id,queued:waiting.has(id),room:room??null,matchId:room?live.matchId(room):null,
    ...(room?{opponentKind:live.opponentKind(room)}:{}), ...(botsEnabled()?{botFallback:true}:{})};
}
function run(id,action,enabled,physics,loadoutStats=()=>true,botsEnabled=()=>false) {
  if(pending>=64)return Promise.resolve({error:'Quick Play is busy. Try again shortly.'});
  pending++;
  const operation=serial.then(async()=>{
    cleanup();
    if(action==='leave'){
      waiting.delete(id);
      const room=seats.get(id);
      if(room){live.stop(room,'A player left Quick Play.');removeRoom(room);}
      return state(id,botsEnabled);
    }
    if(!enabled() || !await mayPlay(id) || !enabled())return {error:'Quick Play is unavailable.'};
    if(seats.has(id))return state(id,botsEnabled);
    const previous=waiting.get(id);
    if(!previous&&action!=='join')return state(id,botsEnabled);
    if(!previous&&waiting.size>=CAPACITY)return {error:'The queue is full. Try again shortly.'};
    const now=Date.now();
    const peers=[...waiting.keys()].filter(peer=>peer!==id);
    const cursor=peers.length?(previous?.cursor??0)%peers.length:0;
    waiting.set(id,{since:previous?.since??now,seen:now,cursor:cursor+8});
    const options=peers.slice(cursor).concat(peers.slice(0,cursor)).slice(0,8);
    let eligiblePeer=false;
    for(const peer of options){
      if(await isBlocked(id,peer)||!await mayPlay(peer))continue;
      eligiblePeer=true;
      const mode=physics();
      const [motion,projectiles]=await Promise.all([mode==='enhanced'?import('./relay-motion.mjs'):null,import('./relay-projectiles.mjs')]);
      cleanup();
      if(!enabled()||!waiting.has(id)||!waiting.has(peer)||physics()!==mode)break;
      const room='quick-'+randomUUID();
      const match=live.start(room,{id:room,mapId:maps[randomInt(maps.length)].id,players:[
        {id:peer,team:'ember'},{id,team:'frost'},
      ]},async player=>[id,peer].includes(player)&&await mayPlay(id)&&await mayPlay(peer)&&!await isBlocked(id,peer),
      enabled,()=>removeRoom(room),motion,{anonymous:true,loadoutStats:loadoutStats(),projectiles});
      if(!match)break;
      waiting.delete(id);waiting.delete(peer);
      seats.set(id,room);seats.set(peer,room);
      break;
    }
    if(!eligiblePeer&&options.length===peers.length&&!seats.has(id)&&previous&&now-previous.since>=BOT_WAIT_MS&&enabled()&&botsEnabled()){
      const mode=physics();
      const [motion,projectiles]=await Promise.all([mode==='enhanced'?import('./relay-motion.mjs'):null,import('./relay-projectiles.mjs')]);
      cleanup();
      if(waiting.has(id)&&enabled()&&botsEnabled()&&physics()===mode){
        const room='quick-'+randomUUID(),botId='training-'+randomUUID();
        const match=live.start(room,{id:room,mapId:maps[randomInt(maps.length)].id,players:[
          {id,team:'ember'},{id:botId,team:'frost'},
        ]},player=>player===id?mayPlay(id):Promise.resolve(false),()=>enabled()&&botsEnabled(),
        ()=>removeRoom(room),motion,{anonymous:true,botId,loadoutStats:loadoutStats(),projectiles});
        if(match){waiting.delete(id);seats.set(id,room);}
      }
    }
    return state(id,botsEnabled);
  }).finally(()=>{pending--;});
  serial=operation.catch(()=>{});
  return operation;
}
module.exports={run,mayPlay};
