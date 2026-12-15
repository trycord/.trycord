'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRelayBot } = require('../../src/services/voice/relay-bot-controller');
const { createMatch, stepMatch, matchSnapshot } = require('../../src/services/voice/relay-match');

const teams = [['human'], ['virtual']];

test('the local bot only submits canonical input for its bound virtual player in a playing duel', () => {
  const match = createMatch(teams, 0, 'signal-ring');
  const bot = createRelayBot('virtual');
  const virtual = match.players.get('virtual');
  const human = match.players.get('human');
  assert.equal(bot(match, 125), undefined, 'no bot ID or output is returned');
  assert.equal(virtual.seq, 0);
  assert.equal(human.seq, -1);
  assert.deepEqual(match.scores, [0, 0], 'only stepMatch can award points');
  createRelayBot('missing')(match, 250);
  assert.equal(virtual.seq, 0);
  match.phase = 'finished';
  bot(match, 500);
  assert.equal(virtual.seq, 0);
});

test('the same arena and input times produce identical results; all arena walls remain authoritative', () => {
  function simulate(arenaId) {
    const match = createMatch(teams, 0, arenaId);
    const bot = createRelayBot('virtual');
    const virtual = match.players.get('virtual');
    for (let at = 125; at < 24000; at += 125) {
      bot(match, at);
      assert.ok(Math.hypot(virtual.xInput, virtual.yInput) <= .681);
      stepMatch(match, at);
      assert.ok(!match.arena.walls.some(w => virtual.x > w.x - 12 && virtual.x < w.x + w.w + 12
        && virtual.y > w.y - 12 && virtual.y < w.y + w.h + 12), 'the virtual player stays outside walls');
    }
    assert.ok(match.scores[1] > 0, arenaId + ' is traversable and canonical tags work');
    return matchSnapshot(match);
  }
  for (const mapId of ['signal-ring', 'switchback', 'ember-yard'])
    assert.deepEqual(simulate(mapId), simulate(mapId));
});

test('visible in-range targets get reaction time, no score before step, and no score during respawn or protection', () => {
  const match = createMatch(teams, 0, 'signal-ring');
  const virtual = match.players.get('virtual');
  const human = match.players.get('human');
  Object.assign(virtual, { x: 100, y: 210, yaw: 0 });
  Object.assign(human, { x: 153, y: 210, integrity:34 });
  const bot = createRelayBot('virtual');
  for (const at of [125, 250, 375, 500]) {
    bot(match, at); stepMatch(match, at);
    assert.deepEqual(match.scores, [0, 0]);
  }
  bot(match, 625);
  assert.deepEqual(match.scores, [0, 0]);
  stepMatch(match, 625);
  assert.deepEqual(match.scores, [0, 1]);
  assert.ok(human.respawnAt > 625);
  for (const at of [750,875,1000,1125,1250,1375,1500,1625,1750,1875,2000,2125,2250,2375,2500,2625,2750,2875,3000]) {
    bot(match, at); stepMatch(match, at);
    assert.deepEqual(match.scores, [0, 1]);
  }
});

test('enhanced game mode uses the same canonical simulation and can complete a tag', async () => {
  const motion = await import('../../src/services/voice/relay-motion.mjs');
  const match = createMatch(teams, 0, 'signal-ring', motion);
  const bot = createRelayBot('virtual');
  for (let at = 60; at < 16000; at += 60) { bot(match, at); stepMatch(match, at); }
  assert.ok(match.scores[1] > 0);
  assert.ok(match.players.get('virtual').body);
});

test('after a defeat the bot leaves spawn and cannot preload its reaction during protection', () => {
  const match=createMatch(teams,0,'ember-yard');
  const bot=createRelayBot('virtual');
  const virtual=match.players.get('virtual'), human=match.players.get('human');
  Object.assign(virtual,{x:103,y:216,yaw:Math.PI});
  Object.assign(human,{respawnAt:400,integrity:0});
  for(let t=100;t<=1300;t+=100){
    bot(match,t);
    assert.equal(virtual.tag,false);
    stepMatch(match,t);
  }
  assert.ok(virtual.x>120,'the bot moved away instead of aiming at the fixed spawn');
  Object.assign(virtual,{x:109,y:216,yaw:Math.PI});
  for(let t=1400;t<=1700;t+=100){
    bot(match,t);
    stepMatch(match,t);
    assert.equal(human.integrity,100,'no instant fire when the respawn shield expires');
  }
  for(let t=1800;t<=2200;t+=100){bot(match,t);stepMatch(match,t);}
  assert.ok(human.integrity<100,'normal combat resumes after reacquisition');
});

test('bots patrol rather than track live positions behind a wall', () => {
  function inputs(x,y) {
    const m=createMatch(teams,0,'ember-yard'), c=createRelayBot('virtual');
    const bot=m.players.get('virtual');
    Object.assign(bot,{x:188,y:100,yaw:0});
    Object.assign(m.players.get('human'),{x,y});
    c(m,100);
    return [bot.xInput,bot.yInput,bot.yaw,bot.tag];
  }
  assert.deepEqual(inputs(221,75),inputs(235,80));
  assert.equal(inputs(221,75)[3],false);
});

test('bots give nearby friendly human players space', () => {
  const m=createMatch([['human','friendly'],['opponent','opponent2']],0,'ember-yard');
  const bot=m.players.get('friendly');
  Object.assign(bot,{x:101,y:216,yaw:0});
  Object.assign(m.players.get('opponent'),{x:151,y:216});
  Object.assign(m.players.get('opponent2'),{x:618,y:216});
  Object.assign(m.players.get('human'),{x:115,y:216});
  createRelayBot('friendly',0,new Set(['friendly']))(m,100);
  assert.ok(bot.xInput<0,'friendly bot makes room rather than stacking on the human');
  assert.equal(bot.tag,false,'the initial reaction interval still applies');
});

test('mixed 5v5 stays playable on the large arena while the human remains at spawn', async()=>{
  const projectiles=await import('../../src/services/voice/relay-projectiles.mjs');
  const ids=Array.from({length:9},(_,i)=>'virtual:'+i), botIds=new Set(ids);
  const match=createMatch([['human',...ids.slice(0,4)],ids.slice(4)],0,'meridian-array',null,false,true,projectiles);
  const controllers=ids.map((id,i)=>createRelayBot(id,i,botIds));
  for(let t=50;t<=24000;t+=50){
    for(const ctrl of controllers)ctrl(match,t);
    stepMatch(match,t);
  }
  assert.ok(match.scores.every(score=>score>0),'both teams reach and score through ordinary simulation');
});
