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
  assert.deepEqual(game.scores, [1, 0]);
  assert.equal(b.respawnAt, 2100);
  stepMatch(game, 2100);
  assert.equal(b.respawnAt, null);
  assert.equal(b.x, b.spawn.x);
});

test('score limit and elapsed server time finish without further input', () => {
  const game = createMatch([['a'], ['b']], 0);
  Object.assign(game.players.get('a'), { x: 54,y: 200 });
  Object.assign(game.players.get('b'), { x: 70,y: 200 });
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
  Object.assign(match.players.get('b'), { x: 28, y: 216 });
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
