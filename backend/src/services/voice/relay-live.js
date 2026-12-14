const { createMatch, setInput, stepMatch, matchSnapshot } = require('./relay-match');
const { randomUUID } = require('node:crypto');

const active = new Map();
const MAX_MATCHES = 16;
const TICK_MS = 125;
const ENHANCED_TICK_MS = 60;
const MAX_ENHANCED_MATCHES = 8;
const WATCH_RECHECK_MS = 10000;
const BUFFER_LIMIT = 65536;
const open = ws => ws.readyState === 1;
function send(ws, payload) {
  if (open(ws) && ws.bufferedAmount < BUFFER_LIMIT) {
    try { ws.send(JSON.stringify(payload)); } catch {}
  }
}
function frame(record, channel, userId, snapshot=matchSnapshot(record.game)) {
  return {type:'relay:state',channelId:channel,matchId:record.id,snapshot:record.anonymous ? {
    ...snapshot, ...(record.started ? {} : {phase:'staging'}), players:snapshot.players.map(p=>p.id===userId?p:{...p,id:'opponent-'+p.team}),
  } : snapshot};
}
function stop(channel, reason) {
  const match=active.get(channel);
  if (!match) return;
  active.delete(channel);
  clearInterval(match.interval);
  for (const ws of match.watchers.keys()) {
    send(ws,{type:'relay:closed',channelId:channel,matchId:match.id,reason});
  }
  match.watchers.clear();
}
function stopAll({channelOnly=false}={}) { for (const [channel,record] of active) if(!channelOnly||!record.anonymous) stop(channel,'Relay Versus is disabled.'); }
function leaveSocket(ws) {
  ws.relayGeneration=(ws.relayGeneration||0)+1;
  const previous=ws.relayWatch;
  if (previous) active.get(previous.channel)?.watchers.delete(ws);
  ws.relayWatch=null;
}
function start(channel, lobby, canWatch, enabled, onEnd, motion = null, {anonymous=false,elevated=false,loadoutStats=false} = {}) {
  if (active.has(channel) || active.size>=MAX_MATCHES ||
      (motion && [...active.values()].filter(match=>match.game.motion).length>=MAX_ENHANCED_MATCHES)) return null;
  const teams=['ember','frost'].map(team=>lobby.players.filter(row=>row.team===team).map(row=>row.id));
  const game=createMatch(teams,Date.now(),lobby.mapId,motion,elevated,loadoutStats);
  const record={anonymous,started:!anonymous,id:randomUUID(),lobbyId:lobby.id,game,watchers:new Map(),canWatch,enabled,onEnd,lastViewerAt:Date.now()};
  active.set(channel,record);
  record.interval=setInterval(()=>{
    if (!enabled()) { stop(channel,'Relay Versus is disabled.'); onEnd(); return; }
    const now=Date.now();
    const audience=[...record.watchers].filter(([ws,peer])=>open(ws)&&peer.validUntil>now).length;
    if (audience >= (anonymous?2:1)) {
      record.lastViewerAt=now;
      if(!record.started){
        game.endsAt=now+(game.endsAt-game.lastAt);
        game.lastAt=now;record.started=true;
      }
    }
    if (now-record.lastViewerAt>15000) { stop(channel,anonymous?'A player did not stay in Quick Play.':'No players stayed in the match.'); onEnd(); return; }
    if(record.started)stepMatch(game,now);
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
    if (snapshot.phase !== 'playing') {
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
      !matchSnapshot(record.game).players.some(p=>p.id===userId)) return;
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
  if (!await record.canWatch(userId) || ws.relayGeneration!==generation || !open(ws) || active.get(channel)!==record) return;
  if(record.game.arena.relief && data.terrainVersion!==1){
    send(ws,{type:'relay:closed',channelId:channel,matchId:record.id,reason:'Update Trycord to play on an elevated arena.'});
    return;
  }
  leaveSocket(ws);
  // One socket owns a player's controls at a time.
  for (const [other,info] of record.watchers) {
    if(info.userId!==userId) continue;
    record.watchers.delete(other);
    other.relayWatch=null;
    send(other,{type:'relay:closed',channelId:channel,matchId:record.id,reason:'Opened from another tab.'});
  }
  ws.relayWatch={channel,id:record.id};
  record.watchers.set(ws,{userId,validUntil:Date.now()+WATCH_RECHECK_MS,checking:false});
  send(ws,frame(record,channel,userId));
}
function input(ws,userId,data) {
  const watch=ws.relayWatch;
  if(!watch || watch.channel!==data.channelId || watch.id!==data.matchId) return;
  const record=active.get(watch.channel), audience=record?.watchers.get(ws);
  if(!record || !record.started || record.id!==watch.id || !record.enabled() || audience?.userId!==userId || Date.now()>audience.validUntil) return;
  return setInput(record.game,userId,data);
}
module.exports={start,stop,stopAll,watch,input,leaveSocket,
  matchId: channel => active.get(channel)?.id || null,
};
