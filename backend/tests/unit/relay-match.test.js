'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createMatch, setInput, stepMatch, matchSnapshot } = require('../../src/services/voice/relay-match');

test('only equal, unique bounded rosters can play; outsiders, stale and invalid input cannot move', () => {
  assert.throws(() => createMatch([['a'], ['a']], 0));
  assert.throws(() => createMatch([['a'], ['b','c']], 0));
  const game = createMatch([['a'], ['b']], 0);
  assert.equal(setInput(game, 'x', { seq: 1, x: 1, y: 0 }), false);
  assert.equal(setInput(game, 'a', { seq: Infinity, x: 1, y: 0 }), false);
  assert.equal(setInput(game, 'a', { seq: 0, x: 1, y: NaN }), false);
  assert.equal(setInput(game, 'a', { seq: 1, x: 1, y: 1 }), true);
  assert.equal(setInput(game, 'a', { seq: 1, x: -1, y: -1 }), false);
  stepMatch(game, 100);
  const a = matchSnapshot(game).players[0];
  assert.ok(Math.abs(Math.hypot(a.x - 54, a.y - 216) - 17.2) < 0.0001);
  stepMatch(game, 10_000);
  assert.deepEqual(matchSnapshot(game).players[0], a);
});

test('walls prevent movement and tagging through a corner; real tags score and respawn', () => {
  const game = createMatch([['a'], ['b']], 0);
  const a = game.players.get('a'), b = game.players.get('b');
  Object.assign(a, { x: 188, y: 100 });
  Object.assign(b, { x: 217, y: 70 });
  setInput(game, 'a', { seq: 1, x: 1, y: 0, tag: true });
  stepMatch(game, 100);
  assert.equal(a.x, 188);
  assert.deepEqual(game.scores, [0, 0]);
  Object.assign(b, { x: 160, y: 100 });
  stepMatch(game, 650);
  setInput(game, 'a', { seq: 2, x: 0, y: 0, yaw: Math.PI, tag: true });
  stepMatch(game, 700);
  assert.deepEqual(game.scores,[0,0]);
  assert.equal(b.integrity,66);
  assert.equal(b.respawnAt,null);
  for(const [seq,time] of [[3,1250],[4,1800]]){
    stepMatch(game,time-20);
    setInput(game,'a',{seq,x:0,y:0,yaw:Math.PI,tag:true,damage:10000});
    stepMatch(game,time);
  }
  assert.deepEqual(game.scores,[1,0]);
  assert.equal(b.integrity,0);
  assert.equal(b.respawnAt,3200);
  stepMatch(game,3200);
  assert.equal(b.integrity,100);
  assert.equal(b.respawnAt, null);
  assert.equal(b.x, b.spawn.x);
});

test('score limit and elapsed server time finish without further input', () => {
  const game = createMatch([['a'], ['b']], 0);
  Object.assign(game.players.get('a'), { x: 54,y: 200 });
  Object.assign(game.players.get('b'), { x: 70,y: 200,integrity:1 });
  game.scores[0] = 11;
  setInput(game, 'a', { seq: 1, x: 0, y: 0, tag: true });
  stepMatch(game, 50);
  assert.equal(matchSnapshot(game).phase, 'finished');
  assert.equal(matchSnapshot(game).winner, 0);
  assert.equal(setInput(game, 'a', { seq: 2, x: 1, y: 0 }), false);
  const tied = createMatch([['a'], ['b']], 0);
  stepMatch(tied, tied.endsAt);
  assert.equal(matchSnapshot(tied).phase, 'finished');
  assert.equal(matchSnapshot(tied).winner, null);
});

test('server uses heading for tags and preserves normalized facing in snapshots', () => {
  const match = createMatch([['a'], ['b']], 0);
  Object.assign(match.players.get('b'), { x: 28, y: 216,integrity:1 });
  assert.equal(setInput(match, 'a', { seq: 0, x: 0, y: 0, yaw: 17 }), false);
  setInput(match, 'a', { seq: 1, x: 0, y: 0, yaw: 0, tag: true });
  stepMatch(match, 20);
  assert.deepEqual(match.scores, [0, 0]);
  stepMatch(match, 600);
  setInput(match, 'a', { seq: 2, x: 0, y: 0, yaw: Math.PI, tag: true });
  stepMatch(match, 620);
  assert.equal(matchSnapshot(match).players[0].yaw, Math.PI);
  assert.deepEqual(match.scores, [1, 0]);
});

test('all mapped spawns can reach both lanes, with authoritative collision for each map', () => {
  const maps = require('../../src/services/voice/relay-maps.json');
  assert.equal(new Set(maps.map(map => map.id)).size, maps.length);
  assert.ok(maps.some(map=>map.id==='meridian-array'));
  assert.throws(() => createMatch([['a'], ['b']], 0, 'not-a-map'));
  for (const map of maps) {
    const game = createMatch([['a','a2','a3','a4','a5'],['b','b2','b3','b4','b5']], 0, map.id);
    assert.deepEqual(matchSnapshot(game).arena.walls, map.walls);
    const open = (x,y) => x >= 12 && y >= 12 && x <= map.width-12 && y <= map.height-12 &&
      !map.walls.some(r => x > r.x-12 && x < r.x+r.w+12 && y > r.y-12 && y < r.y+r.h+12);
    const reachable = new Set(), queue = [[54,216]];
    for (let i=0;i<queue.length;i++) {
      const [x,y]=queue[i], key=x+':'+y;
      if (!open(x,y)||reachable.has(key)) continue;
      reachable.add(key);
      queue.push([x+4,y],[x-4,y],[x,y+4],[x,y-4]);
    }
    for (const {x,y} of game.players.values()) {
      assert.ok(open(x,y));
      assert.ok(reachable.has(x+':'+(216+Math.round((y-216)/4)*4)),map.id+' spawn');
    }
    for (const [x,y] of map.drones) {
      assert.ok(reachable.has((54+Math.round((x-54)/4)*4)+':'+(216+Math.round((y-216)/4)*4)),map.id+' drone');
    }
    const w=map.walls[0], a=game.players.get('a');
    Object.assign(a,{x:w.x-12,y:w.y+w.h/2});
    setInput(game,'a',{seq:0,x:1,y:0});
    stepMatch(game,100);
    assert.equal(a.x,w.x-12,map.id+' wall stops movement');
  }
});

test('enhanced 3D jumps, inertia and pitch are server-owned; lightweight rejects no old input', async () => {
  const motion=await import('../../src/services/voice/relay-motion.mjs');
  const game=createMatch([['a'],['b']],0,'ember-yard',motion);
  const a=game.players.get('a');
  assert.equal(setInput(game,'a',{seq:0,x:1,y:0,jump:'yes'}),false);
  assert.equal(setInput(game,'a',{seq:0,x:1,y:0,pitch:2}),false);
  assert.equal(setInput(game,'a',{seq:0,x:1,y:0,pitch:.7,jump:true,lift:9999}),true);
  stepMatch(game,125);
  assert.equal(matchSnapshot(game).physics,'enhanced');
  assert.ok(a.body.lift>0 && a.body.lift<28);
  assert.ok(a.x>54);
  const x=a.x;
  setInput(game,'a',{seq:1,x:0,y:0,jump:true});
  for(let t=250;t<=1125;t+=125){
    setInput(game,'a',{seq:t,x:0,y:0,jump:true});
    stepMatch(game,t);
  }
  assert.ok(a.x>x,'airborne players carry horizontal velocity');
  assert.equal(a.body.lift,0,'held jump does not retrigger on landing');

  Object.assign(a,{x:188,y:100,body:motion.makeBody(188,100)});
  setInput(game,'a',{seq:1126,x:0,y:0,jump:false});
  stepMatch(game,1250);
  setInput(game,'a',{seq:1127,x:1,y:0,jump:true});
  stepMatch(game,1375);
  assert.equal(a.x,188,'jumping cannot bypass walls');
  assert.ok(a.body.lift>0);

  const flat=createMatch([['a'],['b']],0);
  assert.equal(setInput(flat,'a',{seq:0,x:0,y:0,jump:true}),true);
  stepMatch(flat,100);
  assert.equal(matchSnapshot(flat).physics,'lightweight');
  assert.equal('lift' in matchSnapshot(flat).players[0],false);
});

test('enhanced aim tests elevation as well as bearing', async () => {
  const motion=await import('../../src/services/voice/relay-motion.mjs');
  const game=createMatch([['a'],['b']],0,'ember-yard',motion);
  const b=game.players.get('b');
  Object.assign(b,{x:72,y:216,body:motion.makeBody(72,216),integrity:1});
  b.body.lift=27;
  setInput(game,'a',{seq:0,x:0,y:0,pitch:-.8,tag:true});
  stepMatch(game,15);
  assert.deepEqual(game.scores,[0,0]);
  stepMatch(game,600);
  b.body.lift=26;
  setInput(game,'a',{seq:1,x:0,y:0,pitch:.85,tag:true});
  stepMatch(game,625);
  assert.deepEqual(game.scores,[1,0]);
});

test('server chooses range and cooldown from the equipped weapon, never from input stats',()=>{
  const game=createMatch([['a'],['b']],0,'ember-yard',null,false,true);
  const a=game.players.get('a'),b=game.players.get('b');
  Object.assign(a,{x:54,y:216});
  Object.assign(b,{x:154,y:216});
  assert.equal(setInput(game,'a',{seq:0,x:0,y:0,tagger:'unlisted',tag:true}),false);
  assert.equal(setInput(game,'a',{seq:1,x:0,y:0,yaw:0,tagger:'sidearm',tag:true,range:99_999}),true);
  stepMatch(game,20);
  assert.deepEqual(game.scores,[0,0]);
  assert.equal(a.nextTagAt,415);
  assert.equal(setInput(game,'a',{seq:2,x:0,y:0,yaw:0,tagger:'scout',tag:true}),true);
  stepMatch(game,220);
  assert.deepEqual(game.scores,[0,0],'swapping does not bypass cycle time');
  setInput(game,'a',{seq:3,x:0,y:0,yaw:0,tag:true});
  stepMatch(game,420);
  assert.deepEqual(game.scores,[0,0]);
  assert.equal(b.integrity,48);
  assert.equal(a.nextTagAt,1300);
  stepMatch(game,1280);
  setInput(game,'a',{seq:4,x:0,y:0,yaw:0,tag:true});
  stepMatch(game,1300);
  assert.equal(b.integrity,0);
  assert.deepEqual(game.scores,[1,0]);
  assert.equal(matchSnapshot(game).players[0].tagger,'scout');
  assert.equal(matchSnapshot(game).loadoutStats,true);

  const legacy=createMatch([['a'],['b']],0);
  Object.assign(legacy.players.get('b'),{x:154,y:216});
  setInput(legacy,'a',{seq:1,x:0,y:0,yaw:0,tagger:'scout',tag:true});
  stepMatch(legacy,20);
  assert.deepEqual(legacy.scores,[0,0]);
  assert.equal(matchSnapshot(legacy).players[0].tagger,undefined);
});

test('a projectile uses launch-time profile damage, ignores client damage and can finish only on a later hit',async()=>{
  const projectiles=await import('../../src/services/voice/relay-projectiles.mjs');
  const match=createMatch([['a'],['b']],0,'ember-yard',null,false,true,projectiles);
  const a=match.players.get('a'),b=match.players.get('b');
  Object.assign(a,{x:54,y:216});
  Object.assign(b,{x:123,y:216});
  assert.equal(setInput(match,'a',{seq:0,x:0,y:0,yaw:0,tag:true,tagger:'scout',damage:10000}),true);
  stepMatch(match,20);
  assert.equal(b.integrity,100);
  assert.equal('damage' in matchSnapshot(match).bolts[0],false);
  setInput(match,'a',{seq:1,x:0,y:0,yaw:0,tagger:'sidearm'});
  stepMatch(match,120);
  assert.equal(b.integrity,48);
  assert.equal(b.respawnAt,null);
  assert.deepEqual(match.scores,[0,0]);
  assert.ok(matchSnapshot(match).players.every(player=>!('integrity' in player)));
  stepMatch(match,880);
  setInput(match,'a',{seq:2,x:0,y:0,yaw:0,tag:true,tagger:'scout'});
  stepMatch(match,900);
  stepMatch(match,1000);
  assert.equal(b.integrity,0);
  assert.equal(b.respawnAt,2400);
  assert.deepEqual(match.scores,[1,0]);
  stepMatch(match,2400);
  assert.equal(b.integrity,100);
});

test('private Team Tag time and score caps are server-owned and remain bounded',()=>{
  const roster=[['ally'],['rival']];
  const m=createMatch(roster,100,'ember-yard',null,false,false,null,{durationSeconds:60,scoreLimit:6});
  assert.equal(m.endsAt,60100);
  m.scores[0]=5;
  stepMatch(m,200);
  assert.equal(m.phase,'playing');
  m.scores[0]=6;
  stepMatch(m,300);
  assert.equal(m.phase,'finished');
  assert.equal(m.winner,0);
  assert.throws(()=>createMatch(roster,0,'ember-yard',null,false,false,null,{durationSeconds:10000,scoreLimit:6}),TypeError);
  const standard=createMatch(roster,0);
  assert.equal(standard.endsAt,90000);
  assert.equal(standard.scoreLimit,12);
});
