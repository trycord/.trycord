const assert = require('node:assert/strict');
const { test } = require('node:test');
const engine = import('../../src/services/activities/containment/scenario.mjs');

function next(advance, state, orders) {
  const update = advance(state, orders);
  assert.equal(update.ok, true, JSON.stringify(update));
  return update.state;
}

const station = (state, code) => state.report.find(event => event.code === code);

test('validates station ownership and never overrides a staffed input', async () => {
  const { createScenario, advanceScenario, projectScenario } = await engine;
  for (const seed of [undefined, -1, 0x100000000, NaN, 1.5, '8']) assert.throws(() => createScenario({ seed }), RangeError);
  for (const staffed of ['echo', [undefined], ['prism','prism'], ['constructor'], Array(1)]) {
    assert.throws(() => createScenario({ seed: 0, staffed }), RangeError);
  }
  const start = createScenario({ seed: 23, staffed: ['prism'] });
  assert.deepEqual(advanceScenario(start, { echo: 'hush', prism: 'shade' }), { ok: false, code: 'INVALID_STATION' });
  assert.deepEqual(advanceScenario(start, { prism: 'constructor' }), { ok: false, code: 'INVALID_ACTION' });
  assert.deepEqual(advanceScenario(start, {}), { ok: false, code: 'INVALID_ACTION' });
  assert.equal(start.round, 0);
  const state = next(advanceScenario, start, { prism: 'shade' });
  assert.equal(state.round, 1);
  assert.deepEqual(station(state, 'prism').action, 'shade');
  assert.equal(station(state, 'prism').assistant, false);
  assert.deepEqual(station(state, 'echo').action, 'hush');
  assert.equal(station(state, 'echo').assistant, true);
  assert.equal(state.glow, 73 + projectScenario(start).forecast.glow - 14 + 1);
  const echoPlayer = next(advanceScenario, createScenario({ seed: 23, staffed: ['echo'] }), { echo: 'listen' });
  assert.equal(station(echoPlayer, 'echo').action, 'listen');
  assert.equal(station(echoPlayer, 'prism').assistant, true);
});

test('bad input yields a readable multi-station cause-and-effect chain and a terminal loss', async () => {
  const { createScenario, advanceScenario, projectScenario } = await engine;
  let state = createScenario({ seed: 44, staffed: ['prism', 'echo'] });
  state = next(advanceScenario, state, { prism: 'weave', echo: 'wait' });
  assert.deepEqual(state.report.map(row => row.code), ['disturbance', 'prism', 'echo', 'spill', 'misweave']);
  assert.equal(state.lattice, 17);
  let sawFracture = false;
  while (state.result === 'running') {
    state = next(advanceScenario, state, { prism: 'wait', echo: 'wait' });
    sawFracture ||= !!station(state, 'fracture');
  }
  assert.ok(sawFracture);
  assert.equal(state.result, 'lost');
  assert.equal(state.failure, 'fractured');
  assert.equal(state.fracture, 100);
  assert.equal(projectScenario(state).forecast, null);
  assert.deepEqual(advanceScenario(state, { prism: 'shade', echo: 'hush' }), { ok: false, code: 'SCENARIO_COMPLETE' });
});

test('rule-based vacant stations adapt and complete every staged objective within the budget', async () => {
  const { createScenario, advanceScenario, ROUND_LIMIT } = await engine;
  for (const seed of [0, 1, 23, 44, 893, 0xffffffff]) {
    const phases = new Set();
    const actions = new Set();
    let state = createScenario({ seed, staffed: [] });
    while (state.result === 'running') {
      phases.add(state.phase);
      state = next(advanceScenario, state, {});
      for (const event of [station(state, 'prism'), station(state, 'echo')]) {
        assert.equal(event.assistant, true);
        actions.add(event.action);
      }
    }
    assert.deepEqual([...phases], ['balance','weave','hold']);
    assert.ok(actions.has('shade') && actions.has('weave') && actions.has('hush') && actions.has('align'));
    assert.equal(state.result, 'won');
    assert.equal(state.streak, 4);
    assert.ok(state.round < ROUND_LIMIT);
  }
});

test('a human input sequence can win from either station while its unused counterpart assists', async () => {
  const { createScenario, advanceScenario } = await engine;
  const seed = 44;
  let reference = createScenario({ seed, staffed: [] });
  const sequence = [];
  while (reference.result === 'running') {
    reference = next(advanceScenario, reference, {});
    sequence.push({ prism: station(reference, 'prism').action, echo: station(reference, 'echo').action });
  }
  for (const role of ['prism', 'echo']) {
    let state = createScenario({ seed, staffed: [role] });
    for (const actions of sequence) {
      if (state.result !== 'running') break;
      state = next(advanceScenario, state, { [role]: actions[role] });
    }
    assert.equal(state.result, 'won');
  }
});

test('a signal kept just outside target balance reaches a distinct round-limit loss', async () => {
  const { createScenario, advanceScenario, projectScenario, ROUND_LIMIT } = await engine;
  let state = createScenario({ seed: 893, staffed: ['prism','echo'] });
  while (state.result === 'running') {
    const guess = state.glow + projectScenario(state).forecast.glow + 1;
    const prism = guess > 82 ? 'shade' : guess - 6 > 67 ? 'focus' : 'wait';
    state = next(advanceScenario, state, { prism, echo: 'hush' });
  }
  assert.equal(state.round, ROUND_LIMIT);
  assert.equal(state.failure, 'outOfRounds');
  assert.ok(state.fracture < 100);
  assert.equal(projectScenario(state).remainingRounds, 0);
});

test('replays staffed choices deterministically and refuses malformed or trailing saves', async () => {
  const { createScenario, advanceScenario, projectScenario, saveScenario, loadScenario, ROUND_LIMIT } = await engine;
  let state = createScenario({ seed: 91, staffed: ['prism'] });
  for (const prism of ['shade', 'shade', 'focus']) state = next(advanceScenario, state, { prism });
  const snapshot = projectScenario(state);
  assert.ok(!('log' in snapshot));
  assert.deepEqual(snapshot.goal, { measure: 'lattice', current: state.lattice, target: 68 });
  snapshot.report[0].text = 'Changed locally';
  assert.notEqual(projectScenario(state).report[0].text, 'Changed locally');
  const save = JSON.parse(JSON.stringify(saveScenario(state)));
  save.glow = 900;
  const loaded = loadScenario(save);
  assert.deepEqual(loaded, state);
  assert.deepEqual(next(advanceScenario, loaded, { prism: 'focus' }), next(advanceScenario, state, { prism: 'focus' }));
  for (const patch of [
    { version: 2 }, { scenario: 'bogus' }, { staffed: undefined }, { orders: [null] },
    { orders: [{}] }, { orders: Array(ROUND_LIMIT + 1).fill({ prism: 'focus' }) },
    { orders: Array(ROUND_LIMIT).fill({ prism: 'wait' }) },
  ]) assert.throws(() => loadScenario({ ...save, ...patch }), RangeError);
});

test('Quiet Crossing forecasts periodic surges, remains beatable, and reloads the same chamber', async () => {
  const { createScenario, advanceScenario, projectScenario, saveScenario, loadScenario } = await engine;
  let state = createScenario({ seed: 42, scenario: 'quiet-crossing', staffed: [] });
  assert.equal(state.glow, 48);
  assert.notEqual(state.glow, createScenario({ seed: 42, staffed: [] }).glow);
  while (state.result === 'running') {
    const forecast = projectScenario(state).forecast;
    assert.ok((state.round + 1) % 4 === 0 ? forecast.glow >= 13 : forecast.glow <= 6);
    state = next(advanceScenario, state, {});
    assert.deepEqual(loadScenario(saveScenario(state)), state);
  }
  assert.equal(state.result, 'won');
  assert.throws(() => createScenario({ seed: 1, scenario: 'not-a-chamber' }), RangeError);
});
