const { ARENA, getArena } = require('./relay-match');
const { defaults:defaultTeamTagRules,parseTeamTagRules } = require('./relay-team-tag-rules');
const { randomUUID } = require('node:crypto');
const { DEFAULT_BOT_DIFFICULTY, isBotDifficulty } = require('./relay-bot-difficulty');
const mapIds = require('./relay-maps.json').map(({id})=>id);

const MAX_LOBBIES = 128;
const IDLE_MS = 15 * 60_000;

function createRelayLobbyStore({ now = Date.now, capacity = MAX_LOBBIES, idleMs = IDLE_MS } = {}) {
  const rooms = new Map();
  const fail = (status, code, message) => ({ status, code, message });
  function get(channel) {
    const lobby = rooms.get(channel);
    if (lobby && now() - lobby.lastActivity >= idleMs) { rooms.delete(channel); return null; }
    return lobby || null;
  }
  function view(channel, viewerId, maxTeamSize) {
    const lobby = get(channel);
    return { maxTeamSize, viewerId, mapIds:[...mapIds], lobby: lobby ? {
      id: lobby.id, hostId: lobby.hostId, teamSize: lobby.teamSize, mapId: lobby.mapId, locked: lobby.locked, teamTagRules:lobby.teamTagRules,
      ...(lobby.locked&&lobby.withBots?{withBots:true,botDifficulty:lobby.botDifficulty}:{}),
      players: [...lobby.players.values()].map(({id, name, team}) => ({id, name, team})),
    } : null };
  }
  function counts(lobby) {
    const n = { ember: 0, frost: 0 };
    for (const player of lobby.players.values()) n[player.team]++;
    return n;
  }
  function drop(lobby, id) {
    if (!lobby.players.delete(id)) return;
    if (lobby.hostId===id) lobby.hostId = lobby.players.keys().next().value;
    // A seat opening invalidates a locked formation; do not pretend a match started.
    lobby.locked = false;
    lobby.withBots = false;
    delete lobby.botDifficulty;
    lobby.revision++;
  }
  function snapshot(channel) {
    const lobby = get(channel);
    return lobby ? { id:lobby.id, revision:lobby.revision, users:[...lobby.players.keys()], terrainReady:[...lobby.players.values()].every(player=>player.terrainReady) } : null;
  }
  function change(channel, actor, input, maxTeamSize, checkedRoster, allowBots=false) {
    const action = input?.action;
    const size = input?.teamSize;
    const lobby = get(channel);
    const ok = () => ({ data: view(channel, actor.id, maxTeamSize) });
    const allowed = Number.isInteger(size) && size >= 1 && size <= maxTeamSize;
    if (action === 'create') {
      const map = input.mapId === undefined ? ARENA : getArena(input.mapId);
      if (!map) return fail(400,'VALIDATION_ERROR','Choose a listed Relay map.');
      if (!allowed) return fail(400,'VALIDATION_ERROR','Choose a team size within the instance limit.');
      if (lobby) return fail(409,'RELAY_LOBBY_EXISTS','This voice channel already has a relay lobby.');
      for (const key of rooms.keys()) get(key);
      if (rooms.size >= capacity) return fail(429,'ROOM_FULL','This instance has reached its limit of relay lobbies.');
      rooms.set(channel,{ id:randomUUID(), hostId:actor.id, teamSize:size, mapId:map.id, locked:false, teamTagRules:{...defaultTeamTagRules}, lastActivity:now(), revision:0,
        players:new Map([[actor.id,{ id:actor.id, name:actor.name, team:'ember', terrainReady:input.terrainVersion===1 }]]) });
      return ok();
    }
    if (!['join','leave','format','map','rules','lock','unlock'].includes(action)) return fail(400,'VALIDATION_ERROR','Unknown relay lobby action.');
    if (!lobby || lobby.id !== input.lobbyId) return fail(404,'NOT_FOUND','That relay lobby no longer exists.');
    const present = lobby.players.has(actor.id);
    if (action === 'join') {
      if (present) return ok();
      if (lobby.locked) return fail(409,'RELAY_LOBBY_LOCKED','The host locked this lobby.');
      if (lobby.teamSize>maxTeamSize) return fail(409,'RELAY_FORMAT_CHANGED','The host must choose a format within the current instance limit.');
      const n = counts(lobby);
      const team = n.ember <= n.frost ? 'ember' : 'frost';
      if (n[team] >= lobby.teamSize) return fail(409,'ROOM_FULL','Both teams are full.');
      lobby.players.set(actor.id,{id:actor.id,name:actor.name,team,terrainReady:input.terrainVersion===1});
    } else if (action === 'leave') {
      if (!present) return ok();
      drop(lobby,actor.id);
      if (!lobby.players.size) { rooms.delete(channel); return ok(); }
    } else {
      if (lobby.hostId!==actor.id) return fail(403,'PERMISSION_DENIED','Only the current host can edit the lobby.');
      if (action === 'unlock') {lobby.locked = false; lobby.withBots = false; delete lobby.botDifficulty;}
      else {
        if (lobby.locked) return fail(409,'RELAY_LOBBY_LOCKED','Unlock the teams before making changes.');
        if (action==='format') {
          if (!allowed) return fail(400,'VALIDATION_ERROR','Choose a team size within the instance limit.');
          const n=counts(lobby);
          if (n.ember>size || n.frost>size) return fail(409,'ROOM_FULL','Too many players are already in the lobby for that format.');
          lobby.teamSize=size;
        } else if (action==='map') {
          const map = getArena(input.mapId);
          if (!map) return fail(400,'VALIDATION_ERROR','Choose a listed Relay map.');
          lobby.mapId = map.id;
        } else if(action==='rules'){
          const rules=parseTeamTagRules(input.teamTagRules);
          if(!rules)return fail(400,'VALIDATION_ERROR','Choose a listed time and score limit.');
          lobby.teamTagRules=rules;
        } else {
          if(input.withBots!==undefined&&typeof input.withBots!=='boolean')return fail(400,'VALIDATION_ERROR','Choose whether to fill empty seats with bots.');
          if(input.botDifficulty!==undefined&&(!input.withBots||!isBotDifficulty(input.botDifficulty)))return fail(400,'VALIDATION_ERROR','Choose a listed bot difficulty for an AI-filled lobby.');
          if(input.withBots&&!allowBots)return fail(403,'FEATURE_DISABLED','Training bots are off for this instance.');
          if (lobby.teamSize>maxTeamSize) return fail(409,'RELAY_FORMAT_CHANGED','Choose a format within the current instance limit.');
          if (!checkedRoster || checkedRoster.revision!==lobby.revision || checkedRoster.id!==lobby.id) {
            return fail(409,'RELAY_ROSTER_CHANGED','Refresh the lobby and try again.');
          }
          for (const id of lobby.players.keys()) if (!checkedRoster.users.has(id)) drop(lobby,id);
          if(!lobby.players.size)rooms.delete(channel);
          if(lobby.hostId!==actor.id || !lobby.players.has(actor.id))
            return fail(403,'PERMISSION_DENIED','The current host no longer has access to the lobby.');
          const n=counts(lobby);
          if (!input.withBots&&(n.ember!==lobby.teamSize || n.frost!==lobby.teamSize)) {
            return fail(409,'RELAY_TEAMS_INCOMPLETE','Both teams must be full before you lock them.');
          }
          lobby.withBots=input.withBots===true&&(n.ember<lobby.teamSize||n.frost<lobby.teamSize);
          if(lobby.withBots)lobby.botDifficulty=input.botDifficulty??DEFAULT_BOT_DIFFICULTY;
          lobby.locked=true;
        }
      }
    }
    lobby.lastActivity=now();
    lobby.revision++;
    return ok();
  }
  return { view, change, snapshot, clear: () => rooms.clear() };
}
module.exports={ createRelayLobbyStore };
