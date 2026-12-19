const {createRoundSeries,purchaseRoundTagger,setRoundInput,tickRoundSeries,roundSnapshot}=require('./relay-rounds');
const { createMatch, setInput, stepMatch, matchSnapshot } = require('./relay-match');
const { randomUUID } = require('node:crypto');
const { createSessionBudget } = require('../activities/session-budget');

const active = new Map();
const budget = createSessionBudget({ activities: { relay: { sessions: 16,
  expensiveSessions: 8, botSessions: 4, bots: 18 } } });
const TICK_MS = 125;
const ENHANCED_TICK_MS = 60;
const WATCH_RECHECK_MS = 10000;
const BUFFER_LIMIT = 65536;
const open = ws => ws.readyState === 1;
function send(ws, payload) {
  if (open(ws) && ws.bufferedAmount < BUFFER_LIMIT) {
    try { ws.send(JSON.stringify(payload)); } catch {}
  }
}
function frame(record, channel, userId, snapshot=matchSnapshot(record.game)) {
  const rounds=record.series&&roundSnapshot(record.series,userId);
  if(rounds){
    const {match,phase,phaseEndsAt,scores,winner,...economy}=rounds;
    snapshot={...match,endsAt:phaseEndsAt,scores,winner,phase:phase==='finished'?'finished':phase==='active'?'playing':'staging'};
    rounds.display={...economy,phase:record.started?phase:'waiting',phaseEndsAt};
  }
  const ownPlayer=record.game.players.get(userId);
  const ack=ownPlayer?.appliedSeq;
  const serverTime=Date.now();
  // This is private to the receiving seat; do not add timing to public player rows.
  const recharge=ownPlayer&&ownPlayer.tagCycleMs&&ownPlayer.nextTagAt>serverTime
    ? {remainingMs:ownPlayer.nextTagAt-serverTime,cycleMs:ownPlayer.tagCycleMs}
    : {remainingMs:0,cycleMs:0};
  const players=record.anonymous||record.bots.size?snapshot.players.map(p=>{
    const bot=record.bots.has(p.id);
    return {...p,...(record.anonymous&&p.id!==userId?{id:'opponent-'+p.team}:{}),...(bot?{bot:true}:{})};
  }):snapshot.players;
  let standings;
  if(record.bots.size && !rounds && snapshot.phase==='finished'){
    const seats=[0,0];
    standings=[...record.game.players.values()].map(({id,team,eliminations,defeats})=>({
      team,slot:++seats[team],bot:record.bots.has(id),you:id===userId,eliminations,defeats,
    }));
  }
  return {type:'relay:state',channelId:channel,matchId:record.id,tick:record.tick,serverTime,
    ...(ownPlayer?{recharge,integrity:ownPlayer.integrity}:{}),
    ...(ack>=0?{inputAck:ack}:{}),...(rounds?{rounds:rounds.display}:{}),
    snapshot:{...snapshot, ...(record.started ? {} : {phase:'staging'}), ...(standings?{standings}:{}), players}};
}

function stop(channel, reason) {
  const match=active.get(channel);
  if (!match) return;
  active.delete(channel);
  match.reservation.release();
  clearInterval(match.interval);
  for (const ws of match.watchers.keys()) {
    send(ws,{type:'relay:closed',channelId:channel,matchId:match.id,reason});
  }
  match.watchers.clear();
}
function stopAll({channelOnly=false}={}) { for (const [channel,record] of active) if(!channelOnly||!record.anonymous) stop(channel,'Relay Versus is disabled.'); }
function neutral(record,userId) {
  const player=record?.game.players.get(userId);
  if(!player)return;
  player.xInput=0;player.yInput=0;player.tag=false;player.jump=false;player.jumpDown=false;
}
function leaveSocket(ws,scope) {
  const previous=ws.relayWatch,pending=ws.relayPending;
  const matches=seat=>seat&&seat.channel===scope.channelId&&seat.id===scope.matchId;
  if(scope&&!matches(previous)&&!matches(pending))return;
  ws.relayGeneration=(ws.relayGeneration||0)+1;
  ws.relayPending=null;
  if(previous&&(!scope||matches(previous))){
    const record=active.get(previous.channel),owner=record?.watchers.get(ws);
    if(owner&&record.id===previous.id){neutral(record,owner.userId);record.watchers.delete(ws);}
    ws.relayWatch=null;
  }
}
function currentWatcher(ws,userId,data,now=Date.now()){
  const watch=ws.relayWatch;
  if(!watch||watch.channel!==data.channelId||watch.id!==data.matchId)return null;
  const record=active.get(watch.channel),audience=record?.watchers.get(ws);
  return record&&record.id===watch.id&&audience?.userId===userId&&now<=audience.validUntil?record:null;
}
// Put only this already authorized, match-owned input on its own capped lane.
// All other traffic still goes through the gateway's existing flood control.
function admitFastInput(ws,userId,data,now){
  if(data?.type!=='relay:input'||!currentWatcher(ws,userId,data,now))return null;
  const recent=(ws.relayInputTimes??[]).filter(at=>now-at<1000);
  ws.relayInputTimes=recent;
  if(recent.length>=18)return false;
  recent.push(now);
  return true;
}
function start(channel, lobby, canWatch, enabled, onEnd, motion = null,
  {anonymous=false,elevated=false,loadoutStats=false,botId=null,botIds=[],botDifficulty,projectiles=null,roundMode=false} = {}) {
  const bots=new Set(botId?[botId]:botIds);
  if(active.has(channel)||roundMode&&(anonymous||bots.size))return null;
  const teams=['ember','frost'].map(team=>lobby.players.filter(row=>row.team===team).map(row=>row.id));
  const roster=teams.flat();
  if(bots.size>=roster.length||[...bots].some(id=>!roster.includes(id))||
      (anonymous&&(roster.length!==2||bots.size>1)))return null;
  const reservation=budget.reserve('relay',{humans:roster.length-bots.size,bots:bots.size,expensive:Boolean(motion)});
  if(!reservation)return null;
  let game,controlBots,record;
  try {
    const series=roundMode?createRoundSeries(teams,Date.now(),lobby.mapId,motion,elevated,projectiles):null;
    game=series?.match??createMatch(teams,Date.now(),lobby.mapId,motion,elevated,loadoutStats,projectiles,lobby.teamTagRules);
    controlBots=[...bots].map((id,slot)=>require('./relay-bot-controller').createRelayBot(id,slot,bots,botDifficulty));
    record={tick:0,anonymous,bots,series,started:!(anonymous||roundMode),id:randomUUID(),lobbyId:lobby.id,game,watchers:new Map(),canWatch,enabled,onEnd,lastViewerAt:Date.now(),reservation};
  } catch (error) {
    reservation.release();
    throw error;
  }
  active.set(channel,record);
  record.interval=setInterval(()=>{
    if (!enabled()) { stop(channel,'Relay Versus is disabled.'); onEnd(); return; }
    const now=Date.now();
    const audience=[...record.watchers].filter(([ws,peer])=>open(ws)&&peer.validUntil>now).length;
    if (audience >= (roundMode?roster.length:anonymous&&!bots.size?2:1)) {
      record.lastViewerAt=now;
      if(!record.started){
        if(record.series){
          record.series=createRoundSeries(teams,now,lobby.mapId,motion,elevated,projectiles);
          record.game=game=record.series.match;
        }
        game.endsAt=now+(game.endsAt-game.lastAt);
        game.lastAt=now;record.started=true;
      }
    }
    if (now-record.lastViewerAt>15000) { stop(channel,anonymous?'A player did not stay in Quick Play.':'No players stayed in the match.'); onEnd(); return; }
    if(record.started){
      if(audience>0){for(const control of controlBots)control(game,now);}
      else for(const id of bots)neutral(record,id);
      if(record.series){tickRoundSeries(record.series,now);record.game=game=record.series.match;}
      else stepMatch(game,now);
    }
    record.tick++;
    const snapshot=matchSnapshot(game);
    for(const [ws,watcher] of record.watchers) {
      if (!open(ws)) { record.watchers.delete(ws); continue; }
      if (now>=watcher.validUntil) {
        if (!watcher.checking) {
          watcher.checking=true;
          void canWatch(watcher.userId).then(allowed=>{
            if(!allowed && active.get(channel)===record) { stop(channel,'A player no longer has access.'); onEnd(); }
            else watcher.validUntil=Date.now()+WATCH_RECHECK_MS;
          }).catch(()=>{if(active.get(channel)===record) { stop(channel,'Player access could not be verified.'); onEnd(); }})
            .finally(()=>{watcher.checking=false;});
        }
        continue;
      }
      send(ws,frame(record,channel,watcher.userId,snapshot));
    }
    if (record.series?record.series.phase==='finished':snapshot.phase!=='playing') {
      clearInterval(record.interval);
      // A late viewer can still retrieve the result; no tick continues meanwhile.
      const timeout=setTimeout(()=>{if(active.get(channel)===record) { stop(channel,'The round is over.'); onEnd(); }},8000);
      timeout.unref();
    }
  },motion ? ENHANCED_TICK_MS : TICK_MS);
  record.interval.unref();
  return record.id;
}
async function watch(ws,userId,data) {
  const channel=typeof data.channelId==='string' ? data.channelId : '';
  const record=active.get(channel);
  if (!record || !record.enabled() || record.id!==data.matchId ||
      !record.game.players.has(userId) || record.bots.has(userId)) return;
  const current=record.watchers.get(ws);
  if(current?.userId===userId && current.validUntil>Date.now()) {
    send(ws,frame(record,channel,userId));
    return;
  }
  const now=Date.now();
  if ((ws.lastRelayWatch||0)+750>now) return;
  ws.lastRelayWatch=now;
  const generation=(ws.relayGeneration||0)+1;
  ws.relayGeneration=generation;
  ws.relayPending={channel,id:record.id};
  let accepted=false;
  try { accepted=await record.canWatch(userId); }
  finally { if(ws.relayGeneration===generation)ws.relayPending=null; }
  if (!accepted || ws.relayGeneration!==generation || !open(ws) || active.get(channel)!==record) return;
  if(record.game.arena.relief && data.terrainVersion!==1){
    send(ws,{type:'relay:closed',channelId:channel,matchId:record.id,reason:'Update Trycord to play on an elevated arena.'});
    return;
  }
  leaveSocket(ws);
  // One socket owns a player's controls at a time.
  for (const [other,info] of record.watchers) {
    if(info.userId!==userId) continue;
    neutral(record,userId);record.watchers.delete(other);
    other.relayWatch=null;
    send(other,{type:'relay:closed',channelId:channel,matchId:record.id,reason:'Opened from another tab.'});
  }
  ws.relayWatch={channel,id:record.id};
  record.watchers.set(ws,{userId,validUntil:Date.now()+WATCH_RECHECK_MS,checking:false});
  send(ws,frame(record,channel,userId));
}
function input(ws,userId,data) {
  const record=currentWatcher(ws,userId,data);
  if(!record||!record.started||!record.enabled())return;
  return record.series?setRoundInput(record.series,userId,data):setInput(record.game,userId,data);
}
function purchase(channel,matchId,userId,round,tagger){
  const record=active.get(channel);
  return Boolean(record?.series&&record.started&&record.enabled()&&record.id===matchId&&record.series.round===round&&
    purchaseRoundTagger(record.series,userId,tagger,Date.now()));
}
module.exports={start,stop,stopAll,watch,input,leaveSocket,admitFastInput,purchase,
  matchId: channel => active.get(channel)?.id || null,
  opponentKind: channel => active.get(channel)?.bots.size?'bot':'human',
};
