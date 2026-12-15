'use strict';

const { setInput } = require('./relay-match');

const CLEARANCE = 12; // Match player radius in fictional arena units.
const CORNER_OFFSET = 20;
const PLAN_MS = 650;
const REACTION_MS = 450;
const TAG_MS = 960;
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
function createRelayBot(virtualId, slot=0) {
  if (typeof virtualId !== 'string' || !virtualId) throw new TypeError('Expected a virtual Relay player.');
  let current = null, targetPoint = null, targetId = null;
  let planAt = 0, visibleSince = null, nextTag = 0;

  return (match, now) => {
    if (match?.phase !== 'playing' || !Number.isFinite(now) || match.players.size > 10) return;
    if (current !== match) {
      current=match;targetPoint=targetId=visibleSince=null;planAt=now+slot*57;nextTag=now;
    }
    const bot = match.players.get(virtualId);
    if (!bot) return;
    const arena=match.arena;
    let target,rank=Infinity;
    for(const enemy of match.players.values()){
      if(enemy.team===bot.team||enemy.respawnAt!==null||enemy.protectedUntil>now)continue;
      // Keep attention on the same opponent unless a meaningfully better
      // option comes into view. Different seats plan on different ticks.
      const cost=distance(bot,enemy)+(segmentOpen(arena,bot,enemy,0)?0:160)-(enemy.id===targetId?23:0);
      if(cost<rank){rank=cost;target=enemy;}
    }
    if((target?.id??null)!==targetId){
      if(targetId!==null)planAt=now;
      targetId=target?.id??null;visibleSince=null;targetPoint=null;
    }
    if (bot.respawnAt !== null || !target) {
      visibleSince = null;
      // Break contact instead of waiting beside the re-entry point. Use the
      // normal waypoint planner and authoritative movement to fall back.
      let movement={x:0,y:0};
      if(bot.respawnAt===null){
        if(now>=planAt){
          targetPoint=segmentOpen(arena,bot,bot.spawn)?bot.spawn:waypoint(arena,bot,bot.spawn);
          planAt=now+PLAN_MS;
        }
        const gap=targetPoint?distance(bot,targetPoint):0;
        if(gap>1){
          const speed=Math.min(.68,gap/26)/gap;
          movement={x:(targetPoint.x-bot.x)*speed,y:(targetPoint.y-bot.y)*speed};
        }
      } else targetPoint=null;
      setInput(match, virtualId, { seq: bot.seq + 1, ...movement });
      return;
    }
    const gap = distance(bot, target);
    const inSight = segmentOpen(arena, bot, target, 0);
    const canApproach = segmentOpen(arena, bot, target);
    const inTagRange = inSight && gap >= MIN_TAG_DISTANCE && gap <= MAX_TAG_DISTANCE;
    if (inTagRange) visibleSince ??= now;
    else visibleSince = null;

    let destination = target;
    if (!canApproach && !(inSight && gap <= COMFORT_DISTANCE)) {
      if (now >= planAt) {
        targetPoint = waypoint(arena, bot, target);
        planAt = now + PLAN_MS;
      }
      destination = targetPoint;
    }
    const journey = destination ? distance(bot, destination) : 0;
    const advance = journey > 1 && !(inSight && gap <= COMFORT_DISTANCE);
    const direction = inSight ? target : destination;
    let yaw = bot.yaw;
    if (direction) {
      const desired = Math.atan2(direction.y - bot.y, direction.x - bot.x);
      const turn = Math.max(-.32, Math.min(.32, wrap(desired - yaw)));
      yaw = wrap(yaw + turn);
    }
    const aim = Math.atan2(target.y - bot.y, target.x - bot.x);
    const ready = visibleSince !== null && now - visibleSince >= REACTION_MS + slot%4*55 && now >= nextTag
      && now >= target.protectedUntil && Math.abs(wrap(aim - yaw)) < .20;
    const speed = advance ? Math.min(.68, journey / 26) : 0;
    let x=advance?speed*(destination.x-bot.x)/journey:0;
    let y=advance?speed*(destination.y-bot.y)/journey:0;
    for(const ally of match.players.values()){
      if(ally===bot||ally.team!==bot.team||ally.respawnAt!==null)continue;
      const gap=distance(bot,ally);
      if(gap>0&&gap<26){const separation=.32*(1-gap/26)/gap;x+=(bot.x-ally.x)*separation;y+=(bot.y-ally.y)*separation;}
    }
    const magnitude=Math.max(1,Math.hypot(x,y));x/=magnitude;y/=magnitude;
    const pitch = match.motion ? Math.max(-1.15, Math.min(1.15,
      Math.atan2((target.body?.lift ?? 0) - (bot.body?.lift ?? 0), Math.max(1, gap)))) : undefined;
    if (setInput(match, virtualId, { seq: bot.seq + 1, x, y, yaw, pitch, tag: ready }) && ready) nextTag = now + TAG_MS;
  };
}

module.exports = { createRelayBot };
