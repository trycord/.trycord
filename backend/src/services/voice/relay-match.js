'use strict';

const {defaults:defaultTeamTagRules,parseTeamTagRules}=require('./relay-team-tag-rules');
const maps = require('./relay-maps.json').map(({ id, name, accent, surface, width, height, walls }) =>
  ({ id, name, accent, surface, width, height, walls }));
const ARENA = maps[0];
const relief = require('./relay-maps.json').find(map=>map.id==='signal-ring').relief;
function getArena(id) { return maps.find(map => map.id === id); }
const PITCH_LIMIT = 1.15;
const PLAYER_RADIUS = 12;
const SPEED = 172;
const loadoutTable=require('./relay-loadouts.json');
const loadouts=Object.fromEntries(Object.entries(loadoutTable).map(([id,p])=>[id,{...p,aimDot:Math.cos(p.coneDegrees*Math.PI/180)}]));
const FULL_INTEGRITY = 100;
const RESPAWN_DELAY = 1400;
const RESPAWN_PROTECTION = 900;
const INPUT_TTL = 280;
const MAX_BOLTS = 16;
const IMPACT_TTL = 180;
const MAX_RECENT_IMPACTS = 8;
const TAG_CENTER_HEIGHT = 53;

function validPoint(arena, x, y) {
  return x >= PLAYER_RADIUS && x <= arena.width - PLAYER_RADIUS &&
    y >= PLAYER_RADIUS && y <= arena.height - PLAYER_RADIUS &&
    !arena.walls.some(w => x > w.x - PLAYER_RADIUS && x < w.x + w.w + PLAYER_RADIUS &&
      y > w.y - PLAYER_RADIUS && y < w.y + w.h + PLAYER_RADIUS);
}

function visible(arena, a, b) {
  // Intersect the tag segment with each wall using slab intervals.
  return !arena.walls.some(wall => {
    let lo = 0, hi = 1;
    for (const [start, delta, min, max] of [
      [a.x, b.x - a.x, wall.x, wall.x + wall.w],
      [a.y, b.y - a.y, wall.y, wall.y + wall.h],
    ]) {
      if (!delta) { if (start < min || start > max) return false; continue; }
      const one = (min - start) / delta, two = (max - start) / delta;
      lo = Math.max(lo, Math.min(one, two));
      hi = Math.min(hi, Math.max(one, two));
      if (lo > hi) return false;
    }
    return true;
  });
}

function createMatch(teams, now = Date.now(), mapId = ARENA.id, motion = null, elevated = false, loadoutStats = false, projectiles = null, teamTagRules = defaultTeamTagRules) {
  if (!Number.isFinite(now) || !Array.isArray(teams) || teams.length !== 2 ||
      teams.some(team => !Array.isArray(team) || team.length < 1 || team.length > 5) ||
      teams[0].length !== teams[1].length) throw new TypeError('Expected two equal teams of up to five players.');
  const rules=parseTeamTagRules(teamTagRules);
  if(!rules)throw new TypeError('Expected supported Relay match rules.');
  const base = getArena(mapId);
  const arena = elevated && motion && base?.id==='signal-ring' ? {...base,relief} : base;
  if (!arena) throw new TypeError('Unknown Relay map.');
  const ids = teams.flat();
  if (new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !id || id.length > 128))
    throw new TypeError('Expected unique player IDs.');
  const players = new Map(teams.flatMap((team, index) => team.map((id, slot) => {
    const spawn = { x: index ? arena.width - 54 : 54, y: arena.height / 2 + (slot - (team.length - 1) / 2) * 55 };
    return [id, { id, team: index, ...spawn, body:motion?.makeBody(spawn.x,spawn.y), pitch:0, tagger:'carbine', jump:false, jumpDown:false, spawn, yaw: index ? Math.PI : 0, respawnAt: null, integrity:FULL_INTEGRITY, protectedUntil: now, eliminations:0, defeats:0,
      nextTagAt: now, seq: -1, appliedSeq: -1, xInput: 0, yInput: 0, tag: false, inputAt: now }];
  })));
  return { arena, motion, loadoutStats, projectiles, bolts:[], boltImpacts:[], nextBoltId:0, phase: 'playing', endsAt: now + rules.durationSeconds*1000, scoreLimit:rules.scoreLimit, lastAt: now, scores: [0, 0], players, winner: null };
}

function setInput(match, id, input) {
  const player = match.players.get(id);
  if (match.phase !== 'playing' || !player || !input || !Number.isSafeInteger(input.seq) ||
      input.seq < 0 || input.seq <= player.seq || !Number.isFinite(input.x) || !Number.isFinite(input.y) ||
      Math.abs(input.x) > 1 || Math.abs(input.y) > 1 ||
      (input.yaw !== undefined && (!Number.isFinite(input.yaw) || Math.abs(input.yaw) > Math.PI)) ||
      (input.pitch !== undefined && (!Number.isFinite(input.pitch) || Math.abs(input.pitch) > PITCH_LIMIT)) ||
      (input.jump !== undefined && typeof input.jump !== 'boolean') ||
      (input.tag !== undefined && typeof input.tag !== 'boolean') ||
      (input.tagger!==undefined&&(typeof input.tagger!=='string'||!Object.hasOwn(loadouts,input.tagger)))) return false;
  player.seq = input.seq;
  if (input.yaw !== undefined) player.yaw = input.yaw;
  if (match.motion && input.pitch !== undefined) player.pitch=input.pitch;
  if (match.loadoutStats && input.tagger!==undefined) player.tagger=input.tagger;
  if (player.respawnAt !== null) return true;
  if (match.motion) {
    player.jump ||= input.jump === true && !player.jumpDown;
    player.jumpDown = input.jump === true;
  }
  const length = Math.max(1, Math.hypot(input.x, input.y));
  player.xInput = input.x / length;
  player.yInput = input.y / length;
  player.tag ||= input.tag === true;
  player.inputAt = match.lastAt;
  return true;
}

function endMatch(match) {
  match.phase = 'finished';
  match.bolts.length=0;
  match.winner = match.scores[0] === match.scores[1] ? null : Number(match.scores[1] > match.scores[0]);
}

function tagCenter(p) {
  return {x:p.x,y:p.y,z:TAG_CENTER_HEIGHT+(p.body?.lift??0)};
}

function damageTarget(match, target, damage, team, defeated, shooterId) {
  target.integrity=Math.max(0,target.integrity-damage);
  if(target.integrity>0)return;
  defeated.add(target);
  match.scores[team]++;
  target.defeats++;
  const shooter=match.players.get(shooterId);
  if(shooter)shooter.eliminations++;
}

function moveBolts(match, players, origin, now, seconds, tagged) {
  const active=[];
  // Team and target eligibility are evaluated at impact, not trusted to the
  // sending client and not snapshotted from an earlier trigger press.
  for(const bolt of match.bolts){
    const targets=players.filter(p=>p.team!==bolt.team&&!tagged.has(p)&&p.respawnAt===null&&p.protectedUntil<=now)
      .map(p=>({id:p.id,...tagCenter(p),from:origin?.get(p.id),radius:PLAYER_RADIUS,halfHeight:26}));
    const moved=match.projectiles.advanceRelayBolt(match.arena,bolt,seconds,targets);
    if(moved.bolt)active.push(moved.bolt);
    if(moved.impact)match.boltImpacts.push({...moved.impact,expiresAt:now+IMPACT_TTL});
    if(moved.hitId!==undefined)damageTarget(match,match.players.get(moved.hitId),bolt.damage??loadouts.carbine.damage,bolt.team,tagged,bolt.shooterId);
  }
  match.bolts=active;
  if(match.boltImpacts.length>MAX_RECENT_IMPACTS)match.boltImpacts=match.boltImpacts.slice(-MAX_RECENT_IMPACTS);
}

function stepMatch(match, now = Date.now()) {
  if (match.phase !== 'playing' || !Number.isFinite(now) || now <= match.lastAt) return;
  if (now >= match.endsAt) { endMatch(match); return; }
  const elapsed = Math.min(match.motion ? 150 : 100, now - match.lastAt);
  match.lastAt = now;
  if(match.boltImpacts.length)match.boltImpacts=match.boltImpacts.filter(event=>event.expiresAt>now);
  const players = [...match.players.values()];
  const origin=match.bolts.length?new Map(players.map(p=>[p.id,tagCenter(p)])):null;
  for (const p of players) {
    p.appliedSeq=p.seq;
    if (p.respawnAt !== null) {
      if (now < p.respawnAt) continue;
      Object.assign(p, p.spawn, { body:match.motion?.makeBody(p.spawn.x,p.spawn.y), respawnAt: null, integrity:FULL_INTEGRITY, protectedUntil: now + RESPAWN_PROTECTION });
    }
    if (now - p.inputAt > INPUT_TTL) { p.xInput = p.yInput = 0; p.tag = false; p.jump=false; p.jumpDown=false; }
    if (match.motion) {
      match.motion.moveBody(p.body, elapsed/1000,p.xInput,p.yInput,p.jump,(x,y)=>validPoint(match.arena,x,y),match.arena.relief);
      p.x=p.body.x; p.y=p.body.y; p.jump=false;
      continue;
    }
    const distance = SPEED * elapsed / 1000;
    const nx = p.x + p.xInput * distance, ny = p.y + p.yInput * distance;
    if (validPoint(match.arena, nx, p.y)) p.x = nx;
    if (validPoint(match.arena, p.x, ny)) p.y = ny;
  }
  const tagged = new Set();
  if(match.projectiles&&match.bolts.length)moveBolts(match,players,origin,now,elapsed/1000,tagged);
  for (const p of players) {
    if (!p.tag || p.respawnAt !== null || tagged.has(p)) continue;
    p.tag = false; // a new packet is required for another attempt
    if (p.nextTagAt > now) continue;
    const profile=loadouts[match.loadoutStats?p.tagger:'carbine'];
    p.nextTagAt=now+profile.cycleMs;
    p.tagCycleMs=profile.cycleMs;
    if(profile.delivery==='melee'){
      // Do not reinterpret a blade as an instant ranged attack if a legacy
      // host/test did not inject the shared contact resolver.
      if(!match.projectiles?.resolveRelayMelee)continue;
      const eligible=players.filter(target=>p.team!==target.team&&!tagged.has(target)&&
        target.respawnAt===null&&target.protectedUntil<=now).map(target=>({id:target.id,...tagCenter(target)}));
      const cut=match.projectiles.resolveRelayMelee(match.arena,{
        id:++match.nextBoltId,team:p.team,
        eye:{x:p.x,y:p.y,z:(match.motion?.eyeHeight??62)+(p.body?.lift??0)},
        yaw:p.yaw,pitch:match.motion?p.pitch:0,range:profile.range,coneDegrees:profile.coneDegrees,
      },eligible);
      if(cut.hitId!==undefined)damageTarget(match,match.players.get(cut.hitId),profile.damage,p.team,tagged,p.id);
      if(cut.impact){
        match.boltImpacts.push({...cut.impact,expiresAt:now+IMPACT_TTL});
        if(match.boltImpacts.length>MAX_RECENT_IMPACTS)match.boltImpacts.shift();
      }
      continue;
    }
    if(match.projectiles){
      if(!tagged.has(p)&&match.bolts.length<MAX_BOLTS){
        const shot=match.projectiles.launchRelayBolt(match.arena,{
          id:++match.nextBoltId,team:p.team,
          eye:{x:p.x,y:p.y,z:(match.motion?.eyeHeight??62)+(p.body?.lift??0)},
          yaw:p.yaw,pitch:match.motion?p.pitch:0,range:profile.range,damage:profile.damage,boltSpeed:profile.boltSpeed,radius:match.projectiles.relayBoltRadius(profile.coneDegrees),
        });
        if(shot.bolt)match.bolts.push({...shot.bolt,shooterId:p.id});
        if(shot.impact){
          match.boltImpacts.push({...shot.impact,expiresAt:now+IMPACT_TTL});
          if(match.boltImpacts.length>MAX_RECENT_IMPACTS)match.boltImpacts.shift();
        }
      }
      continue;
    }
    const [lookX,lookY,lookZ]=match.motion?match.motion.sight(p.yaw,p.pitch):[Math.cos(p.yaw),Math.sin(p.yaw),0];
    let nearest=null,range=profile.range;
    for (const target of players) {
      if (p.team === target.team || tagged.has(target) || target.respawnAt !== null || target.protectedUntil > now) continue;
      const dx = target.x - p.x, dy = target.y - p.y;
      const dz=(target.body?.lift??0)-(p.body?.lift??0);
      const distance = Math.hypot(dx, dy, dz);
      const aim = lookX*dx + lookY*dy + lookZ*dz;
      if (distance <= range && aim >= distance * profile.aimDot && visible(match.arena, p, target) &&
        (!match.arena.relief || !match.motion.terrainOccludes(match.arena.relief,
          {x:p.x,y:p.y,z:match.motion.eyeHeight+p.body.lift},
          {x:target.x,y:target.y,z:match.motion.eyeHeight+target.body.lift}))) { nearest = target; range = distance; }
    }
    if (nearest) damageTarget(match,nearest,profile.damage,p.team,tagged,p.id);
  }
  for (const p of tagged) {
    p.respawnAt = now + RESPAWN_DELAY;
    p.xInput = p.yInput = 0; p.tag = false; p.jump = p.jumpDown = false;
  }
  if (Math.max(...match.scores) >= match.scoreLimit) endMatch(match);
}

const roundBolt = n=>Math.round(n*100)/100;
function matchSnapshot(match) {
  return { phase: match.phase, integrityVersion:1, endsAt: match.endsAt, scores: [...match.scores], winner: match.winner, arena: match.arena, physics: match.motion ? 'enhanced' : 'lightweight',
    ...(match.loadoutStats?{loadoutStats:true}:{}),
    ...(match.loadoutStats&&!match.roundTag&&match.projectiles?.resolveRelayMelee?{equipmentVersion:2}:{}),
    ...(match.projectiles?{projectileVersion:1}:{}),
    ...(match.bolts.length?{bolts:match.bolts.map(({id,team,x,y,z,vx,vy,vz,remaining,radius,origin})=>({
      id,team,x:roundBolt(x),y:roundBolt(y),z:roundBolt(z),vx:roundBolt(vx),vy:roundBolt(vy),vz:roundBolt(vz),
      remaining:roundBolt(remaining),radius:roundBolt(radius),
      ...(origin?{origin:{x:roundBolt(origin.x),y:roundBolt(origin.y),z:roundBolt(origin.z)}}:{}),
    }))}:{}),
    ...(match.boltImpacts.length?{boltImpacts:match.boltImpacts.map(({id,team,kind,x,y,z})=>({
      id,team,kind,x:roundBolt(x),y:roundBolt(y),z:roundBolt(z),
    }))}:{}),
    players: [...match.players.values()].map(({ id, team, x, y, yaw, pitch, respawnAt, body,tagger }) => ({ id, team, x, y, yaw, respawnAt, ...(body ? { lift:body.lift,pitch } : {}),...(match.loadoutStats?{tagger}:{}) })) };
}

module.exports = { ARENA, getArena, createMatch, setInput, stepMatch, matchSnapshot };
