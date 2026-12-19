'use strict';

const { setInput } = require('./relay-match');
const { DEFAULT_BOT_DIFFICULTY, profiles, isBotDifficulty, createAdaptiveProfile } = require('./relay-bot-difficulty');

const CLEARANCE = 12; // Match player radius in fictional arena units.
const CORNER_OFFSET = 20;
const MIN_TAG_DISTANCE = 4;
const MAX_TAG_DISTANCE = 66; // Bot uses the default Relay equipment.
const COMFORT_DISTANCE = 51;
const navCache = new WeakMap();

// This is only a cheap planner for the predefined game rectangles. The
// authoritative simulation still approves movement, collisions, and points.
function segmentOpen(arena, a, b, pad = CLEARANCE) {
  function within(p) {
    return p.x >= pad && p.x <= arena.width - pad
      && p.y >= pad && p.y <= arena.height - pad;
  }
  if (!within(a) || !within(b)) return false;
  for (const w of arena.walls) {
    let lo = 0, hi = 1;
    const minX = w.x - pad, maxX = w.x + w.w + pad;
    const minY = w.y - pad, maxY = w.y + w.h + pad;
    const dx = b.x - a.x, dy = b.y - a.y;
    if (dx) {
      const t1 = (minX - a.x) / dx, t2 = (maxX - a.x) / dx;
      lo = Math.max(lo, Math.min(t1, t2));
      hi = Math.min(hi, Math.max(t1, t2));
    } else if (a.x <= minX || a.x >= maxX) continue;
    if (dy) {
      const t1 = (minY - a.y) / dy, t2 = (maxY - a.y) / dy;
      lo = Math.max(lo, Math.min(t1, t2));
      hi = Math.min(hi, Math.max(t1, t2));
    } else if (a.y <= minY || a.y >= maxY) continue;
    if (lo < hi) return false;
  }
  return true;
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function navigation(arena) {
  const cached = navCache.get(arena);
  if (cached) return cached;
  const nodes = [];
  for (const wall of arena.walls) {
    for (const x of [wall.x - CORNER_OFFSET, wall.x + wall.w + CORNER_OFFSET]) {
      for (const y of [wall.y - CORNER_OFFSET, wall.y + wall.h + CORNER_OFFSET]) {
        const node = { x, y };
        if (segmentOpen(arena, node, node)) nodes.push(node);
      }
    }
  }
  const edges = nodes.map((node, i) => nodes.flatMap((other, j) =>
    i !== j && segmentOpen(arena, node, other) ? [[j, distance(node, other)]] : []));
  const graph = { nodes, edges };
  navCache.set(arena, graph);
  return graph;
}

// A bounded waypoint search, performed no more than once per planning period,
// not a pathfinder running every game tick. Fixed map connectivity is shared.
function waypoint(arena, bot, target) {
  const { nodes, edges } = navigation(arena);
  const cost = nodes.map(node => segmentOpen(arena, bot, node) ? distance(bot, node) : Infinity);
  const first = nodes.map((_, i) => i);
  const seen = new Uint8Array(nodes.length);
  const ends = nodes.map(node => segmentOpen(arena, node, target) ? distance(node, target) : Infinity);
  let nearest = null, best = Infinity;
  for (let count = 0; count < nodes.length; count++) {
    let chosen = -1, nextCost = best;
    for (let i = 0; i < nodes.length; i++) {
      if (!seen[i] && cost[i] < nextCost) { chosen = i; nextCost = cost[i]; }
    }
    if (chosen < 0) break;
    seen[chosen] = 1;
    if (nextCost + ends[chosen] < best) {
      best = nextCost + ends[chosen];
      nearest = nodes[first[chosen]];
    }
    for (const [j, span] of edges[chosen]) {
      if (nextCost + span < cost[j]) {
        cost[j] = nextCost + span;
        first[j] = first[chosen];
      }
    }
  }
  return nearest;
}

const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

// Fixed arena checkpoints, mirrored per team. They are never chosen from
// hidden opponent positions.
function patrolPoint(arena, bot, index) {
  const xs=[.29,.50,.70,.86], ys=[.25,.68,.44,.77,.31];
  for(let n=0;n<20;n++){
    const i=index+n, x=xs[i%4], y=ys[Math.floor(i/4)%5];
    const point={x:arena.width*(bot.team?1-x:x),y:arena.height*y};
    if(segmentOpen(arena,point,point))return point;
  }
  return bot.spawn;
}
function sees(arena,match,bot,enemy,profile) {
  const gap=distance(bot,enemy);
  const bearing=Math.atan2(enemy.y-bot.y,enemy.x-bot.x);
  const eye=p=>({x:p.x,y:p.y,z:match.motion.eyeHeight+(p.body?.lift??0)});
  return gap<=profile.view && (gap<36||Math.abs(wrap(bearing-bot.yaw))<Math.PI*profile.cone)
    && segmentOpen(arena,bot,enemy,0)
    && (!arena.relief||!match.motion?.terrainOccludes(arena.relief,eye(bot),eye(enemy)));
}
function createRelayBot(virtualId, slot=0, botIds=new Set([virtualId]), difficulty=DEFAULT_BOT_DIFFICULTY) {
  if (typeof virtualId !== 'string' || !virtualId) throw new TypeError('Expected a virtual Relay player.');
  if (!isBotDifficulty(difficulty)) throw new TypeError('Expected a supported Relay bot difficulty.');
  const adaptive=difficulty==='adaptive'?createAdaptiveProfile(botIds):null;
  let shots=0;
  let current=null, goal=null, waypointAt=null, memory=null, visibleSince=null;
  let planAt=0,nextTag=0,patrol=slot%5;
  return (match, now) => {
    if(match?.phase!=='playing'||!Number.isFinite(now)||match.players.size>10)return;
    const bot=match.players.get(virtualId);
    if(!bot)return;
    if(current!==match){
      current=match;goal=waypointAt=memory=visibleSince=null;planAt=now+slot*57;nextTag=now;shots=0;
    }
    const arena=match.arena, profile=adaptive ? adaptive(match,bot,now) : profiles[difficulty];
    let target=null, ally=null, rank=Infinity, threats=0;
    for(const player of match.players.values()){
      if(player===bot||player.respawnAt!==null)continue;
      if(player.team===bot.team){
        if(!botIds.has(player.id)&&(!ally||distance(bot,player)<distance(bot,ally)))ally=player;
        continue;
      }
      if(player.protectedUntil>now)continue;
      threats++;
      if(!sees(arena,match,bot,player,profile))continue;
      const cost=distance(bot,player)-(player.id===memory?.id?23:0);
      if(cost<rank){rank=cost;target=player;}
    }
    if(bot.respawnAt!==null||!threats)memory=null;
    if(target&&bot.respawnAt===null){
      if(memory?.id!==target.id)visibleSince=null;
      memory={id:target.id,at:now,point:{x:target.x,y:target.y}};
    }else if(memory&&now-memory.at>profile.memory)memory=null;
    const gap=target?distance(bot,target):Infinity;
    if(target&&gap>=MIN_TAG_DISTANCE&&gap<=MAX_TAG_DISTANCE)visibleSince??=now;
    else visibleSince=null;
    const patrolGoal=patrolPoint(arena,bot,patrol);
    if(distance(bot,patrolGoal)<24)patrol++;
    // Stay within reach of a friendly player if they get separated; otherwise
    // spread through different lanes. Never steer toward an unseen opponent.
    const regroup=ally&&distance(ally,ally.spawn)>82&&distance(bot,ally)>(goal==="ally"?72:140)&&segmentOpen(arena,bot,ally,0);
    const desired=!threats?bot.spawn:target||memory?.point||(regroup?ally:patrolPoint(arena,bot,patrol));
    const key=!threats?'return':target?'visible':memory?'memory':regroup?'ally':'patrol:'+patrol;
    if(goal!==key){goal=key;waypointAt=null;planAt=Math.min(planAt,now+87);}
    if(now>=planAt){
      waypointAt=segmentOpen(arena,bot,desired)?desired:waypoint(arena,bot,desired);
      planAt=now+profile.plan;
    }
    const destination=segmentOpen(arena,bot,desired)?desired:waypointAt;
    const journey=destination?distance(bot,destination):0;
    const advance=bot.respawnAt===null&&journey>1&&!(target&&gap<=COMFORT_DISTANCE);
    const direction=target||destination;
    const desiredYaw=direction?Math.atan2(direction.y-bot.y,direction.x-bot.x):bot.yaw;
    const yaw=wrap(bot.yaw+Math.max(-profile.turn,Math.min(profile.turn,wrap(desiredYaw-bot.yaw))));
    const error=profile.error*Math.sin((slot+1)*1.17+(shots+1)*2.39996323);
    const ready=bot.respawnAt===null&&!!target&&visibleSince!==null&&now-visibleSince>=profile.reaction+slot%4*55
      && now>=nextTag&&Math.abs(wrap(desiredYaw-yaw))<.20;
    const speed=advance?Math.min(.61,journey/26)/journey:0;
    let x=advance?speed*(destination.x-bot.x):0, y=advance?speed*(destination.y-bot.y):0;
    if(bot.respawnAt===null&&threats)for(const peer of match.players.values()){
      if(peer===bot||peer.team!==bot.team||peer.respawnAt!==null)continue;
      const d=distance(bot,peer);
      if(d>0&&d<28){const separate=profile.spacing*(1-d/28)/d;x+=(bot.x-peer.x)*separate;y+=(bot.y-peer.y)*separate;}
    }
    const scale=Math.max(1,Math.hypot(x,y)/.68);
    const pitch=match.motion&&target?Math.max(-1.15,Math.min(1.15,Math.atan2((target.body?.lift??0)-(bot.body?.lift??0),Math.max(1,gap)))):undefined;
    if(setInput(match,virtualId,{seq:bot.seq+1,x:x/scale,y:y/scale,yaw:ready?wrap(yaw+error):yaw,pitch,tag:ready})&&ready){
      nextTag=now+profile.cycle;
      shots++;
    }
  };
}

module.exports={createRelayBot};
