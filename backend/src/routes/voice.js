// Voice and video routes.
//
// Every route asks the feature question at the service layer too, so a client that has
// not yet learned the flag is off still gets a consistent refusal rather than a 404 about
// a session that could never have existed.
//
// The provider is chosen in the service layer, not here: a route says what a member
// wants to do and the service decides which media path carries it. The routes at the
// bottom are the administrative ones - the console asks them what the providers are,
// what they are missing, and whether the other end answers.

const express = require('express');
const { randomUUID } = require('node:crypto');
const { fail, wrap } = require('../errors');
const limit = require('../middleware/ratelimit');
const auth = require('../middleware/auth');
const adminGuard = require('../middleware/adminGuard');
const requireVerified = auth.requireVerified;
const voice = require('../services/voice');
const adapters = require('../services/voice/adapters');
const voiceConfig = require('../services/voice/config');
const diagnostics = require('../services/voice/diagnostics');
const permissions = require('../services/permissions');
const db = require('../db');
const { iceAddress } = require('../services/voice/address');

const router = express.Router();

// Whether the instance's own relay answers.
//
// The relay's address is public - it is in the ICE configuration the clients
// are given - and whether it answers is a fact about the instance, so the
// answer needs no session. The status page asks it, so a reader can see
// whether calls will work without being an administrator.
router.get('/relay', limit({ windowMs: 60000, max: 30, key: 'voice-relay' }), wrap(async (req, res) => {
  const relay = require('../services/voice/config').inHouseRelay();
  const address = String(relay.advertised || '').trim();
  if (!address) {
    return res.json({
      ok: false,
      address: '',
      detail: 'The relay is published at no address a client can reach.',
    });
  }
  const target = iceAddress(address, relay.port);
  const probe = await require('../services/voice/relay').probeAddress('stun:' + target, 2500);
  res.json({
    ok: !!probe.ok,
    address: target,
    detail: probe.ok
      ? (probe.detail || 'The relay answers a binding request.')
      : 'The published relay did not answer a binding request from this host. '
        + 'This does not establish whether other clients can reach it through the router.',
  });
}));

router.use(auth);

// The refusals the voice services raise that the shared error map does not know
// about. Each one names what has to change, so it is sent as it is rather than
// as an internal error.
function voiceFailure(res, error) {
  if (!error || typeof error.code !== 'string') return false;
  if (error.code.startsWith('VOICE_')) {
    fail(res, error.code, error.message, error.status || 503);
    return true;
  }
  if (error.code === 'CAPACITY_EXCEEDED') {
    fail(res, 'ROOM_FULL', error.message, 429);
    return true;
  }
  if (error.code === 'FORBIDDEN') {
    fail(res, 'PERMISSION_DENIED', error.message, 403);
    return true;
  }
  return false;
}

// What this instance can do, and what it costs. Carries no credentials: the TURN URL is
// public by design, and its credential never appears here.
//
// The probe behind `voice.available()` opens a session with the provider on every call, so
// this is throttled like any other route that reaches a paid upstream: an unauthenticated
// loop against it would otherwise be a free way to spend the instance's provider budget.
router.get('/capabilities', limit({ windowMs: 60000, max: 30, key: 'voice-capabilities' }), wrap(async (req, res) => {
  const f = require('../features').current;
  res.set('Cache-Control', 'no-store').json({
    voiceVideo: await voice.available(),
    features: require('../features').capabilities(f),
    activities: activities(f.voiceVideo.enabled),
  });
}));

const sketch = require('../services/voice/sketch');
const relayLobbies = require('../services/voice/relay-lobby').createRelayLobbyStore();
const relayLive = require('../services/voice/relay-live');
const {options:relayTeamTagRuleOptions}=require('../services/voice/relay-team-tag-rules');
const {allowedDifficulties:relayBotDifficulties}=require('../services/voice/relay-bot-difficulty');
const { physicsFor } = require('../services/voice/relay-physics');
const quickPlay = require('../services/voice/relay-quick-play');
const activityCatalogue = require('../services/activities/catalogue');
const quickEnabled = () => activityCatalogue.modeAvailable(activityCatalogue.quickPlayMode, settings.read, false);
const relayBotFallback=()=>settings.read('activities.relayBotFallback',false)===true;
const relayLobbyBots=()=>settings.read('activities.relayLobbyBots',false)===true;
const relayRounds=()=>settings.read('activities.relayRounds',false)===true;
const relayLoadoutStats=()=>settings.read('activities.relayLoadoutStats',true)===true;
const relayPhysics = () => physicsFor(settings.read('activities.relayPhysics', 'auto'));
const enforcement = require('../services/enforcement');
const settings = require('../services/settings');
function activities(voiceEnabled = require('../features').current.voiceVideo.enabled) {
  return activityCatalogue.availability(settings.read, voiceEnabled);
}
const sketchEnabled = () => activities().sketch;

// The activity launcher only needs switches, not a media-provider session.
router.get('/activities', limit({ windowMs: 60000, max: 60, key: 'voice-activities' }), (req, res) => {
  res.set('Cache-Control', 'no-store').json(activities());
});

router.get('/activities/:activityId/:mode/entry', requireVerified,
  limit({ windowMs: 60000, max: 30, key: 'standalone-activity-entry' }), wrap(async (req,res) => {
    res.set('Cache-Control', 'no-store');
    const mode=activityCatalogue.standaloneMode(req.params.activityId,req.params.mode);
    if(!mode)return fail(res,'NOT_FOUND','That activity mode is not available here.',404);
    if(!activityCatalogue.modeAvailable(mode,settings.read,false))
      return fail(res,'FEATURE_DISABLED','That activity mode is off on this instance.',403);
    if(await enforcement.isRestricted(req.user.id,'VOICE'))
      return fail(res,'PERMISSION_DENIED','You do not have access to activities.',403);
    if(!activityCatalogue.modeAvailable(mode,settings.read,false))
      return fail(res,'FEATURE_DISABLED','That activity mode is off on this instance.',403);
    res.json({activity:req.params.activityId,mode:mode.id});
  }));

const relayPath = '/channels/:channelId/relay';
function relayTeamCap() {
  const n = Number(settings.read('activities.relayMaxTeamSize', 2));
  return Number.isInteger(n) ? Math.min(5, Math.max(1, n)) : 2;
}
async function mayUseRelay(channel, userId) {
  const available = await require('../util').visibleChannel(channel.id,userId);
  if (available?.type !== 'voice' || available.server_id !== channel.server_id) return false;
  const member = await db.get('SELECT timeout_expires_at FROM server_members WHERE server_id = ? AND user_id = ?', [channel.server_id,userId]);
  if (!member || (member.timeout_expires_at && new Date(member.timeout_expires_at).getTime() > Date.now())) return false;
  const ban = await db.get('SELECT expires_at FROM server_bans WHERE server_id = ? AND user_id = ?', [channel.server_id,userId]);
  if (ban && (!ban.expires_at || new Date(ban.expires_at).getTime() > Date.now())) return false;
  return !await enforcement.isRestricted(userId, 'VOICE')
    && await permissions.hasChannelPermission(userId,channel.server_id,channel.id,'CONNECT');
}
const defensePath='/channels/:channelId/relay-defense';
const defenseEnabled=()=>activities().relayDefense===true;
let defenseStore=null;
function defenseDisabled(res){
  defenseStore?.stopAll();
  return fail(res,'FEATURE_DISABLED','Beacon Hold is off on this instance.',403);
}
async function defenseOperation(req,res,action) {
  res.set('Cache-Control','no-store');
  if(!defenseEnabled())return defenseDisabled(res);
  const channel=await db.get('SELECT id, server_id, type FROM channels WHERE id = ?', [req.params.channelId]);
  if(channel?.type!=='voice'||!await mayUseRelay(channel,req.user.id)){
    if(channel)defenseStore?.remove(channel.id,req.user.id);
    return fail(res,'PERMISSION_DENIED','You cannot access Beacon Hold in this voice channel.',403);
  }
  if(!defenseEnabled())return defenseDisabled(res);
  const store=defenseStore??=require('../services/voice/relay-defense-lobby');
  const actor={id:req.user.id,name:(req.user.display_name||req.user.username||'Member').slice(0,64)};
  let checked=null;
  try {
    if(action==='start'){
      checked=store.roster(channel.id,actor.id);
      if(checked.id!==req.body.lobbyId)return fail(res,'NOT_FOUND','That defense lobby no longer exists.',404);
      const allowed=await Promise.all(checked.ids.map(id=>mayUseRelay(channel,id)));
      if(allowed.some(value=>!value))return fail(res,'CONFLICT','A crew member no longer has access to this voice channel.',409);
    }
    if(!defenseEnabled())return defenseDisabled(res);
    const data=action==='read'?store.get(channel.id,actor.id):store.act(channel.id,actor,req.body,Date.now(),checked);
    return res.json({...data,serverId:channel.server_id});
  }catch(error){
    const status={CONFLICT:409,NOT_FOUND:404,PERMISSION_DENIED:403,VALIDATION_ERROR:400}[error?.code];
    if(status)return fail(res,error.code,error.message,status);
    throw error;
  }
}
router.get(defensePath,requireVerified,limit({windowMs:1000,max:12,key:'relay-defense-read'}),wrap((req,res)=>defenseOperation(req,res,'read')));
router.post(defensePath,requireVerified,limit({windowMs:1000,max:16,key:'relay-defense-write'}),wrap((req,res)=>{
  const action=req.body?.action;
  if(!['create','join','start','leave','input'].includes(action))return fail(res,'VALIDATION_ERROR','Choose a Beacon Hold action.',400);
  return defenseOperation(req,res,action);
}));

// Bridge shares the existing authenticated voice-channel access checks. The
// runtime is loaded only for a Bridge request and all member operations recheck
// current channel permissions. A disabled new-launch switch drains members
// who already joined rather than dropping the in-progress mission.
const bridgeNewCrew=()=>activities().bridgeMultiplayer===true;
let bridgeRuntime;
function bridgeSessions(){
  if(!bridgeRuntime)bridgeRuntime=import('../services/activities/bridge/sessions.mjs').then(({createBridgeSessions})=>
    createBridgeSessions({maxSessions:4,maxPerScope:1,maxPerUser:2,canAccess:async (scope,user)=>{
      if(!require('../features').current.voiceVideo.enabled)return false;
      const channel=await db.get('SELECT id, server_id, type FROM channels WHERE id = ?', [scope]);
      return channel?.type==='voice' && await mayUseRelay(channel,user);
    }})).catch(error=>{bridgeRuntime=undefined;throw error;});
  return bridgeRuntime;
}
const bridgeResults={
  'not-found':['NOT_FOUND','That Bridge crew session is not available.',404],
  'draining':['FEATURE_DISABLED','Bridge is draining existing missions.',403],
  'host-only':['PERMISSION_DENIED','Only the session host can do that.',403],
  'wrong-station':['PERMISSION_DENIED','Your station cannot send that order.',403],
  'capacity':['ROOM_FULL','Bridge has reached its session or crew limit.',429],
  'rate-limit':['RATE_LIMIT','Wait before sending another order.',429],
  'invalid-seat':['VALIDATION_ERROR','Choose a crew member and a valid station.',400],
  'invalid-action':['VALIDATION_ERROR','That Bridge order is invalid.',400],
};
function bridgeResponse(res,result){
  if(result.ok)return res.json(result);
  return fail(res,...(bridgeResults[result.code]??['BRIDGE_STATE_CHANGED','That action is not available in the current crew session.',409]));
}
const bridgeVoicePath='/channels/:channelId/bridge';
router.get(bridgeVoicePath,requireVerified,limit({windowMs:60000,max:40,key:'bridge-discover'}),wrap(async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!bridgeNewCrew())return fail(res,'FEATURE_DISABLED','New Bridge lobbies are off on this instance.',403);
  const sessions=await bridgeSessions();
  return bridgeResponse(res,await sessions.discover(req.params.channelId,req.user.id));
}));
router.post(bridgeVoicePath,requireVerified,limit({windowMs:60000,max:12,key:'bridge-create'}),wrap(async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!bridgeNewCrew())return fail(res,'FEATURE_DISABLED','New Bridge lobbies are off on this instance.',403);
  if(req.body?.action!=='create')return fail(res,'VALIDATION_ERROR','Unknown Bridge lobby action.',400);
  const sessions=await bridgeSessions();
  // Recheck after a cold import. Access is checked again by the session store.
  if(!bridgeNewCrew())return fail(res,'FEATURE_DISABLED','New Bridge lobbies are off on this instance.',403);
  return bridgeResponse(res,await sessions.create(req.params.channelId,req.user.id,bridgeNewCrew));
}));
const bridgeSessionPath='/bridge/sessions/:sessionId';
router.get(bridgeSessionPath,requireVerified,limit({windowMs:60000,max:100,key:'bridge-state'}),wrap(async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!bridgeRuntime)return fail(res,'NOT_FOUND','That Bridge crew session is not available.',404);
  const sessions=await bridgeRuntime;
  return bridgeResponse(res,await sessions.view(req.params.sessionId,req.user.id));
}));
router.post(bridgeSessionPath,requireVerified,limit({windowMs:60000,max:70,key:'bridge-action'}),wrap(async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!bridgeRuntime)return fail(res,'NOT_FOUND','That Bridge crew session is not available.',404);
  const sessions=await bridgeRuntime;
  const id=req.params.sessionId,actor=req.user.id,body=req.body??{};
  switch(body.action){
    case 'join': {
      if(!bridgeNewCrew())return fail(res,'FEATURE_DISABLED','New crew members cannot join while Bridge is draining.',403);
      return bridgeResponse(res,await sessions.join(id,actor,bridgeNewCrew));
    }
    case 'assign': return bridgeResponse(res,await sessions.assign(id,actor,body.station,body.userId));
    case 'start': {
      if(!bridgeNewCrew())return fail(res,'FEATURE_DISABLED','Bridge is not starting new missions while draining.',403);
      return bridgeResponse(res,await sessions.start(id,actor,bridgeNewCrew));
    }
    case 'act': return bridgeResponse(res,await sessions.act(id,actor,body.input,body.sequence));
    case 'leave': return bridgeResponse(res,sessions.leave(id,actor));
    default: return fail(res,'VALIDATION_ERROR','Unknown Bridge crew action.',400);
  }
}));

async function relayAccess(req,res,next) {
  res.set('Cache-Control','no-store');
  if (!activities().relayVersus) { relayLobbies.clear(); relayLive.stopAll({channelOnly:true}); return fail(res,'FEATURE_DISABLED','Relay Versus is off on this instance.',403); }
  const channel = await db.get('SELECT id, server_id, type FROM channels WHERE id = ?', [req.params.channelId]);
  if (channel?.type!=='voice' || !await mayUseRelay(channel,req.user.id)) {
    return fail(res,'PERMISSION_DENIED','You cannot access this voice channel’s relay lobby.',403);
  }
  req.relayChannel = channel;
  next();
}
router.get(relayPath+'/entry', requireVerified, limit({windowMs:60000,max:30,key:'relay-entry'}), wrap(async(req,res)=>{
  res.set('Cache-Control','no-store');
  const mode=req.query.mode, flags=activities();
  if (!((mode==='practice'&&flags.relayPractice)||(mode==='versus'&&flags.relayVersus)))
    return fail(res,'FEATURE_DISABLED','That Relay mode is off on this instance.',403);
  const channel=await db.get('SELECT id, server_id, type FROM channels WHERE id = ?', [req.params.channelId]);
  if(channel?.type!=='voice'||!await mayUseRelay(channel,req.user.id))
    return fail(res,'PERMISSION_DENIED','You cannot access Relay in this voice channel.',403);
  const current=activities();
  if (!((mode==='practice'&&current.relayPractice)||(mode==='versus'&&current.relayVersus)))
    return fail(res,'FEATURE_DISABLED','That Relay mode is off on this instance.',403);
  res.json({serverId:channel.server_id});
}));

router.post('/relay/quick-play', requireVerified, limit({windowMs:60000,max:28,key:'relay-quick-play'}), wrap(async(req,res)=>{
  res.set('Cache-Control','no-store');
  const action=req.body?.action;
  if (!['join','status','leave'].includes(action)) return fail(res,'VALIDATION_ERROR','Choose a Quick Play action.',400);
  const result=await quickPlay.run(req.user.id,action,quickEnabled,relayPhysics,relayLoadoutStats,relayBotFallback);
  if(result.error)return fail(res,'RELAY_QUEUE_UNAVAILABLE',result.error,409);
  res.json(result);
}));

const elevationEnabled=()=>settings.read('activities.relayElevatedArenas',false)===true;
function relayView(channelId, userId) {
  const physics=relayPhysics();
  const view=relayLobbies.view(channelId,userId,relayTeamCap());
  if(view.lobby?.mapId==='signal-ring'&&physics==='enhanced'&&elevationEnabled()&&relayLobbies.snapshot(channelId)?.terrainReady){
    view.lobby.elevated=true;
  }
  return {...view, teamTagRuleOptions:relayTeamTagRuleOptions, ...(relayRounds()?{allowRounds:true}:{}), ...(relayLobbyBots()?{allowBots:true,botDifficulties:relayBotDifficulties}:{}), matchId:relayLive.matchId(channelId), physics};
}
router.get(relayPath, requireVerified, limit({windowMs:60000,max:30,key:'relay-lobby-read'}), wrap(relayAccess), (req,res) =>
  res.json(relayView(req.relayChannel.id,req.user.id)));
router.post(relayPath, requireVerified, limit({windowMs:60000,max:30,key:'relay-lobby-write'}), wrap(relayAccess), wrap(async(req,res)=>{
  const channel=req.relayChannel, input=req.body||{};
  if(input.action==='purchase'){
    if(!relayRounds())return fail(res,'FEATURE_DISABLED','Relay Round Tag is off on this instance.',403);
    if(!relayLive.purchase(channel.id,input.matchId,req.user.id,input.round,input.tagger)){
      return fail(res,'RELAY_PURCHASE','That purchase is unavailable or the buy window is closed.',409);
    }
    return res.json({ok:true});
  }

  const account=await db.get('SELECT username, display_name FROM users WHERE id = ?', [req.user.id]);
  const current=relayView(channel.id,req.user.id);
  if (input.action==='start') {
    const roundMode=input.mode==='rounds';
    if(input.mode!==undefined&&!roundMode)return fail(res,'BAD_REQUEST','Unknown Relay mode.',400);
    if(roundMode&&!relayRounds())return fail(res,'FEATURE_DISABLED','Relay Round Tag is off on this instance.',403);
    const lobby=current.lobby;
    if (!lobby || lobby.id!==input.lobbyId) return fail(res,'NOT_FOUND','That relay lobby no longer exists.',404);
    if (lobby.hostId!==req.user.id) return fail(res,'PERMISSION_DENIED','Only the current host can start the match.',403);
    if (!lobby.locked || lobby.teamSize>current.maxTeamSize || current.matchId) {
      return fail(res,'RELAY_LOBBY_STATE','Lock eligible full teams before starting.',409);
    }
    const before=relayLobbies.snapshot(channel.id);
    const [allowed, motion, projectiles]=await Promise.all([Promise.all(lobby.players.map(p=>mayUseRelay(channel,p.id))),
      current.physics==='enhanced' ? import('../services/voice/relay-motion.mjs') : null,
      import('../services/voice/relay-projectiles.mjs')]);
    const after=relayLobbies.snapshot(channel.id);
    if (!after || after.id!==before?.id || after.revision!==before.revision || !allowed.every(Boolean)) {
      return fail(res,'RELAY_ROSTER_CHANGED','One or more players lost access. Unlock and refresh the teams.',409);
    }
    if (!activities().relayVersus || lobby.teamSize>relayTeamCap()) {
      return fail(res,'FEATURE_DISABLED','The instance no longer allows this setup.',403);
    }
    if(roundMode&&(!relayRounds()||lobby.withBots))return fail(res,'FEATURE_DISABLED','Round Tag needs eligible human teams and must be enabled.',403);
    if (relayPhysics()!==current.physics) return fail(res,'RELAY_RULES_CHANGED','Movement settings changed. Start the match again.',409);
    if(lobby.withBots&&!relayLobbyBots())return fail(res,'FEATURE_DISABLED','Training bots were disabled. Unlock the lobby first.',403);
    const botIds=[];
    const matchLobby={...lobby,players:[...lobby.players]};
    if(lobby.withBots){
      for(const team of ['ember','frost']){
        const filled=lobby.players.filter(row=>row.team===team).length;
        for(let slot=filled;slot<lobby.teamSize;slot++){
          const id='training-'+randomUUID();
          botIds.push(id);matchLobby.players.push({id,team});
        }
      }
    }
    const matchId=relayLive.start(channel.id,matchLobby,id=>mayUseRelay(channel,id),()=>activities().relayVersus&&(!roundMode||relayRounds()),()=>{
      relayLobbies.change(channel.id,{id:lobby.hostId},{action:'unlock',lobbyId:lobby.id},relayTeamCap());
    },motion,{elevated:lobby.elevated===true&&after.terrainReady&&elevationEnabled()&&input.terrainVersion===1,loadoutStats:relayLoadoutStats(),projectiles,botIds,botDifficulty:lobby.botDifficulty,roundMode});
    if (!matchId) return fail(res,'ROOM_FULL','No room for another match right now.',409);
    return res.json(relayView(channel.id,req.user.id));
  }
  if (current.matchId && !['leave','join'].includes(input.action)) {
    return fail(res,'RELAY_MATCH_RUNNING','Team setup is locked during the match.',409);
  }
  let checked=null;
  if (input.action==='lock') {
    const roster=relayLobbies.snapshot(channel.id);
    // Only the current host is allowed to fan out roster permission checks.
    const host=relayLobbies.view(channel.id,req.user.id,relayTeamCap()).lobby?.hostId;
    if (roster && roster.id===input.lobbyId && host===req.user.id) {
      const checks=await Promise.all(roster.users.map(async id => await mayUseRelay(channel,id) ? id : null));
      checked={id:roster.id,revision:roster.revision,users:new Set(checks.filter(Boolean))};
    }
  }
  if (!activities().relayVersus) { relayLobbies.clear(); relayLive.stopAll({channelOnly:true}); return fail(res,'FEATURE_DISABLED','Relay Versus is off on this instance.',403); }
  const result=relayLobbies.change(channel.id,{id:req.user.id,name:account?.display_name || account?.username || 'Member'},input,relayTeamCap(),checked,relayLobbyBots());
  if (!result.data) return fail(res,result.code,result.message,result.status);
  if (current.matchId && input.action==='leave' && current.lobby?.players.some(p=>p.id===req.user.id)) {
    relayLive.stop(channel.id,'A player left the match.');
  }
  res.json(relayView(channel.id,req.user.id));
}));

async function sketchSeat(req, res, next) {
  const channelId = req.params.channelId;
  if (!sketchEnabled()) return fail(res, 'FEATURE_DISABLED', 'Activities are off on this instance.', 403);
  const channel = await db.get('SELECT id, server_id, type FROM channels WHERE id = ?', [channelId]);
  const userId = req.user.id;
  const seat = channel?.type === 'voice' ? await voice.liveSession(channelId, userId) : null;
  const member = seat && await db.get('SELECT timeout_expires_at FROM server_members WHERE server_id = ? AND user_id = ?', [channel.server_id, userId]);
  if (!seat || !member || await require('../services/enforcement').isRestricted(userId, 'VOICE')
    || !await permissions.hasChannelPermission(userId, channel.server_id, channelId, 'CONNECT')) {
    return fail(res, 'PERMISSION_DENIED', 'Join a voice channel you can access to use Activities.', 403);
  }
  const ban = await db.get('SELECT expires_at FROM server_bans WHERE server_id = ? AND user_id = ?', [channel.server_id, userId]);
  if (ban && (!ban.expires_at || new Date(ban.expires_at).getTime() > Date.now())) {
    return fail(res, 'PERMISSION_DENIED', 'Join a voice channel you can access to use Activities.', 403);
  }
  const writing = req.body?.stroke !== undefined || req.body?.undo === true;
  if (writing && ((member.timeout_expires_at && new Date(member.timeout_expires_at).getTime() > Date.now())
    || !await permissions.hasChannelPermission(userId, channel.server_id, channelId, 'SEND_MESSAGES'))) {
    return fail(res, 'SKETCH_DRAW_RESTRICTED', 'You don’t have permission to draw in this channel.', 403);
  }
  res.set('Cache-Control', 'no-store');
  if (!sketchEnabled()) return fail(res, 'FEATURE_DISABLED', 'Activities are off on this instance.', 403);
  req.sketchSeat = seat.session_id + ':' + seat.joined_at;
  next();
}
const sketchPath = '/channels/:channelId/sketch';
router.get(sketchPath, requireVerified, limit({ max: 30, key: 'voice-sketch-availability' }), wrap(async (req, res, next) => {
  if (!sketchEnabled()) return res.json({ enabled: false });
  await sketchSeat(req, res, next);
}), (req, res) => res.json({ enabled: true }));
router.post(sketchPath + '/join', requireVerified, limit({ max: 20, key: 'voice-sketch-join' }),
  wrap(sketchSeat), wrap(async (req, res) => {
    const rows = await db.all('SELECT user_id, session_id, joined_at FROM voice_participants WHERE channel_id = ? AND left_at IS NULL', [req.params.channelId]);
    const liveSeats = new Map(rows.map(row => [row.user_id, row.session_id + ':' + row.joined_at]));
    if (!sketchEnabled()) return fail(res, 'FEATURE_DISABLED', 'Activities are off on this instance.', 403);
    if (liveSeats.get(req.user.id) !== req.sketchSeat) return fail(res, 'PERMISSION_DENIED', 'Your voice seat ended.', 403);
    const board = sketch.join(req.params.channelId, req.user.id, req.sketchSeat, liveSeats);
    if (!board) return fail(res, 'ROOM_FULL', 'There is no room for another sketch participant.', 429);
    res.json(board);
  }));
router.post(sketchPath + '/sync', requireVerified, limit({ max: 100, key: 'voice-sketch-sync' }),
  wrap(sketchSeat), wrap(async (req, res) => {
    const input = req.body || {};
    const board = sketch.sync(req.params.channelId, req.user.id, req.sketchSeat, input);
    if (!board) return fail(res, 'NOT_FOUND', 'Your sketch session ended. Join the board again.', 404);
    if (board.invalid) return fail(res, 'VALIDATION_ERROR', 'That stroke does not fit the sketch board.', 400);
    if (board.full) return fail(res, 'ROOM_FULL', 'The board is full. Undo one of your strokes before adding more.', 409);
    res.json(board);
  }));
router.post(sketchPath + '/leave', limit({ max: 30, key: 'voice-sketch-leave' }), wrap(async (req, res) => {
  sketch.leave(req.params.channelId, req.user.id, req.body?.lease);
  res.status(204).end();
}));

// ---- the administrative surface ---------------------------------------------

// Every provider, its own settings, and what state it is in.
//
// This is what the console renders: the provider in force, the shared controls,
// and each provider's fields with its secrets reported as set or not set.
router.get('/providers', adminGuard, wrap(async (req, res) => {
  res.json(await diagnostics.report());
}));

// One provider's connectivity, checked for real.
//
// The check reaches the other end: it opens a session on the SFU, it asks the
// media server whether it is there, or it sends a binding request to the relay
// the mesh hands to its peers.
router.post('/providers/:providerId/check', adminGuard, limit({ windowMs: 60000, max: 20, key: 'voice-provider-check' }), wrap(async (req, res) => {
  const providerId = String(req.params.providerId || '').toLowerCase();
  if (!voiceConfig.isProvider(providerId)) {
    return fail(res, 'NOT_FOUND', 'No such provider.', 404);
  }
  const check = await diagnostics.runCheck(providerId, { force: true });
  res.json({
    provider: providerId,
    ok: check.ok,
    detail: check.detail,
    checkedAt: check.at,
    missing: voiceConfig.missing(providerId),
  });
}));

// ---- the session ------------------------------------------------------------

// The ICE configuration for a session that already exists.
//
// The credential travels here and nowhere else: this route is behind the
// verification gate and only answers for a session that belongs to the caller.
router.post('/credentials', requireVerified, limit({ windowMs: 60000, max: 20 }), wrap(async (req, res) => {
  const blocked = await gate();
  if (blocked) return fail(res, blocked.code, blocked.message, blocked.status);

  const { sessionId } = req.body || {};
  if (!sessionId) return fail(res, 'VALIDATION_ERROR', 'a session id is required');

  // The session must belong to this user, or a credential is being asked for someone
  // else's media session.
  const row = await db.get(
    'SELECT id, channel_id FROM voice_participants WHERE session_id = ? AND user_id = ? AND left_at IS NULL',
    [sessionId, req.user.id]
  );
  if (!row) return fail(res, 'NOT_FOUND', 'that session is not yours');

  res.json({ iceServers: await adapters.iceServersForChannel(row.channel_id, req.user.id) });
}));

// Join a voice channel. Authorization is the service's job, so this route stays thin.
router.post('/channels/:channelId/join', requireVerified, limit({ windowMs: 60000, max: 30 }), wrap(async (req, res) => {
  try {
    if (await require('../services/enforcement').isRestricted(req.user.id, 'VOICE')) {
      return fail(res, 'FEATURE_RESTRICTED', 'voice is restricted on your account', 403,
        { feature: 'VOICE' });
    }
    res.status(201).json(await adapters.join(req.params.channelId, req.user.id));
  } catch (e) {
    if (!voiceFailure(res, e)) throw e;
  }
}));

router.post('/channels/:channelId/leave', requireVerified, wrap(async (req, res) => {
  res.json(await adapters.leave(req.params.channelId, req.user.id));
}));

router.post('/channels/:channelId/negotiate', requireVerified, limit({ windowMs: 60000, max: 60 }), wrap(async (req, res) => {
  const blocked = await gate();
  if (blocked) return fail(res, blocked.code, blocked.message, blocked.status);

  const { tracks, sessionDescription } = req.body || {};
  try {
    res.json(await adapters.negotiate(req.params.channelId, req.user.id, { tracks: tracks || [], sessionDescription }));
  } catch (e) {
    if (!voiceFailure(res, e)) throw e;
  }
}));

router.post('/channels/:channelId/answer', requireVerified, limit({ windowMs: 60000, max: 60 }), wrap(async (req, res) => {
  const blocked = await gate();
  if (blocked) return fail(res, blocked.code, blocked.message, blocked.status);

  try {
    res.json(await adapters.answer(req.params.channelId, req.user.id, {
      sessionDescription: req.body && req.body.sessionDescription,
    }));
  } catch (e) {
    if (!voiceFailure(res, e)) throw e;
  }
}));

// Screen sharing is a separate publish because it is a separate permission, and the
// master flag has to permit it as well.
router.post('/channels/:channelId/screen', requireVerified, limit({ windowMs: 60000, max: 20 }), wrap(async (req, res) => {
  const blocked = await gate();
  if (blocked) return fail(res, blocked.code, blocked.message, blocked.status);

  const verdict = await voice.authorizeVoice(req.params.channelId, req.user.id, { screen: true });
  if (!verdict.ok) return fail(res, verdict.code, verdict.message, verdict.status);

  try {
    res.status(201).json(await adapters.publishScreenShare(req.params.channelId, req.user.id));
  } catch (e) {
    if (!voiceFailure(res, e)) throw e;
  }
}));

router.put('/channels/:channelId/state', requireVerified, wrap(async (req, res) => {
  const blocked = await gate();
  if (blocked) return fail(res, blocked.code, blocked.message, blocked.status);

  res.json(await voice.setSelfState(req.params.channelId, req.user.id, req.body || {}));
}));

router.get('/channels/:channelId/participants', wrap(async (req, res) => {
  res.json(await voice.participants(req.params.channelId, req.user.id));
}));

// The provider's view of one session, for a moderator diagnosing a connection.
router.get('/channels/:channelId/session', wrap(async (req, res) => {
  const blocked = await gate();
  if (blocked) return fail(res, blocked.code, blocked.message, blocked.status);

  try {
    res.json(await adapters.sessionState(req.params.channelId, req.user.id));
  } catch (e) {
    if (!voiceFailure(res, e)) throw e;
  }
}));

// A moderator may force a mute, a deafen, or a disconnect.
router.post('/channels/:channelId/moderate/:userId', requireVerified, limit({ windowMs: 60000, max: 30 }), wrap(async (req, res) => {
  try {
    res.json(await adapters.moderate(req.params.channelId, req.user.id, req.params.userId, req.body || {}));
  } catch (e) {
    if (!voiceFailure(res, e)) throw e;
  }
}));

// Stage channels: an audience member asks to speak, and a moderator grants it.
router.post('/channels/:channelId/request-speak', requireVerified, limit({ windowMs: 60000, max: 30, key: 'voice-request-speak' }), wrap(async (req, res) => {
  res.json(await voice.requestSpeak(req.params.channelId, req.user.id));
}));

router.get('/turn/credentials', requireVerified, wrap(async (req, res) => {
  const turn = require('../services/turn');
  res.json(turn.issueCredentials(req.user.id));
}));

router.get('/channels/:channelId/speak-requests', requireVerified, wrap(async (req, res) => {
  const blocked = await gate();
  if (blocked) return fail(res, blocked.code, blocked.message, blocked.status);

  const ch = await db.get('SELECT server_id FROM channels WHERE id = ?', [req.params.channelId]);
  if (!ch) return fail(res, 'NOT_FOUND', 'channel not found');
  const member = await db.get(
    'SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ?',
    [ch.server_id, req.user.id]
  );
  if (!member) return fail(res, 'NOT_A_MEMBER', 'you are not a member of this community', 403);
  if (!await permissions.hasPermission(req.user.id, ch.server_id, 'MUTE_MEMBERS')) {
    return fail(res, 'PERMISSION_DENIED', 'you cannot manage stage requests', 403);
  }

  const rows = await db.all(
    `SELECT r.id, r.user_id, r.created_at, u.username, u.display_name
       FROM voice_speak_requests r JOIN users u ON u.id = r.user_id
      WHERE r.channel_id = ? ORDER BY r.created_at`,
    [req.params.channelId]
  );
  res.json(rows.map((r) => ({
    id: r.id, userId: r.user_id, username: r.username,
    displayName: r.display_name, createdAt: r.created_at,
  })));
}));

// One refusal, asked once, so a disabled instance answers the same way on every route.
async function gate() {
  if (!require('../features').current.voiceVideo.enabled) {
    return { code: 'FEATURE_DISABLED', message: 'Voice and video are off on this instance.', status: 403 };
  }
  return null;
}

// In-house WebRTC mesh (self-hosted peer-to-peer) signaling. Room cleanup happens on
// leave and on disconnect (handled by services/voice-mesh.cleanupUser on WS close).
//
// The mesh join is the same join every other provider gets: the permission
// checks, the participant limit and the provider in force are all asked of the
// service layer, so a mesh seat is held to the same rules as an SFU session.
router.post('/channels/:channelId/mesh-join', requireVerified, wrap(async (req, res) => {
  try {
    if (await require('../services/enforcement').isRestricted(req.user.id, 'VOICE')) {
      return fail(res, 'FEATURE_RESTRICTED', 'voice is restricted on your account', 403,
        { feature: 'VOICE' });
    }
    res.status(201).json(await adapters.join(req.params.channelId, req.user.id));
  } catch (e) {
    if (!voiceFailure(res, e)) throw e;
  }
}));

router.post('/channels/:channelId/mesh-leave', requireVerified, wrap(async (req, res) => {
  res.json(await adapters.leave(req.params.channelId, req.user.id));
}));

router.get('/channels/:channelId/mesh-peers', requireVerified, wrap(async (req, res) => {
  const voiceMesh = require('../services/voice-mesh');
  const voice = require('../services/voice');
  const room = await voiceMesh.participants(req.params.channelId);
  // The peers and the people: the ids are what the mesh connects, and the
  // names are what the reader reads. Both, so a client does not have to
  // guess who is in the room from a list of ids.
  res.json(Object.assign({}, room, { camera: require('../features').current.voiceVideo.camera, people: await voice.occupants(req.params.channelId) }));
}));

router.post('/channels/:channelId/mesh-signal', requireVerified, limit({ windowMs: 60000, max: 600 }), wrap(async (req, res) => {
  const { to, kind, payload } = req.body || {};
  if (!to || typeof to !== 'string' && typeof to !== 'number') return fail(res, 'VALIDATION_ERROR', 'target peer id required', 400);
  if (!['offer', 'answer', 'ice', 'mute', 'leave'].includes(kind)) return fail(res, 'VALIDATION_ERROR', 'unknown signal kind', 400);
  if ((kind === 'offer' || kind === 'answer') && payload?.cameraStreamId !== undefined) {
    if (typeof payload.cameraStreamId !== 'string' || !/^[\w-]{1,128}$/.test(payload.cameraStreamId)) {
      return fail(res, 'VALIDATION_ERROR', 'invalid camera stream id', 400);
    }
    const ch = await db.get('SELECT id, server_id, type FROM channels WHERE id = ?', [req.params.channelId]);
    if (!require('../features').current.voiceVideo.camera || ch?.type !== 'voice' ||
        !await permissions.hasChannelPermission(req.user.id, ch.server_id, ch.id, 'STREAM')) {
      return fail(res, 'PERMISSION_DENIED', 'camera sharing is not available in this room', 403);
    }
  }
  const voiceMesh = require('../services/voice-mesh');
  if (!voiceMesh.relay(req.params.channelId, req.user.id, to, kind, payload)) {
    return fail(res, 'NOT_FOUND', 'target peer not in room', 404);
  }
  res.json({ ok: true });
}));

module.exports = router;
