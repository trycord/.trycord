const assert = require('node:assert/strict');
const { test } = require('node:test');
const simulation = import('../../src/services/activities/andromeda/campaign.mjs');

const settings = { seed: 'Aster Reach', systemCount: 32, rivals: 0 };
function tick(advance, state, rounds) {
  while (rounds-- > 0) state = advance(state);
  return state;
}
function enqueue(submit, state, order) {
  const result = submit(state, order);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.state;
}

test('charges up front, queues independently, and pays out only at completion', async () => {
  const { createCampaign, advanceCampaign, projectCampaign, submitOrder } = await simulation;
  const start = createCampaign(settings);
  const production = { type: 'produce', item: 'colonyVessel' };
  const research = { type: 'research', technology: 'surveyNetwork' };
  let state = enqueue(submitOrder, start, production);
  assert.equal(projectCampaign(start).alloy, 90);
  assert.equal(projectCampaign(state).alloy, 38);
  assert.equal(projectCampaign(state).ships.colonyVessel, 1);
  assert.deepEqual(submitOrder(state, production), { ok: false, code: 'QUEUE_BUSY' });
  assert.deepEqual(submitOrder(state, { type: 'produce', item: '__proto__' }), { ok: false, code: 'UNKNOWN_PRODUCTION' });
  assert.deepEqual(submitOrder(state, { type: 'produce', item: 'foundry' }), { ok: false, code: 'TECHNOLOGY_REQUIRED' });
  assert.deepEqual(submitOrder(state, { type: 'research', technology: 'industrialEcology' }), { ok: false, code: 'TECHNOLOGY_REQUIRED' });
  state = enqueue(submitOrder, state, research);
  assert.equal(projectCampaign(state).alloy, 26);
  assert.equal(projectCampaign(state).science, 0);
  state = tick(advanceCampaign, state, 2);
  assert.equal(projectCampaign(state).ships.colonyVessel, 1);
  assert.deepEqual(projectCampaign(state).technology, []);
  state = advanceCampaign(state);
  assert.equal(projectCampaign(state).ships.colonyVessel, 2);
  assert.deepEqual(projectCampaign(state).technology, ['surveyNetwork']);
  assert.deepEqual(submitOrder(state, research), { ok: false, code: 'ALREADY_RESEARCHED' });
});

test('scouting reveals only the frontier, records distant charts without disclosing ownership, and gates colonies', async () => {
  const { createCampaign, advanceCampaign, projectCampaign, submitOrder } = await simulation;
  let state = createCampaign(settings);
  let view = projectCampaign(state);
  const home = view.systems.find(system => system.owner === 'player').id;
  const first = view.systems.find(system => system.visibility === 'frontier').id;
  const hidden = state.galaxy.systems.find(({ id }) => !view.systems.some(system => system.id === id)).id;
  assert.ok(view.systems.length < state.galaxy.systemCount);
  assert.ok(view.lanes.every(lane => lane.from === home || lane.to === home));
  assert.equal(view.systems.find(system => system.id === first).owner, undefined);
  assert.deepEqual(submitOrder(state, { type: 'explore', systemId: hidden }), { ok: false, code: 'NOT_ON_FRONTIER' });
  assert.deepEqual(submitOrder(state, { type: 'colonize', systemId: first }), { ok: false, code: 'NOT_COLONIZABLE' });
  state = enqueue(submitOrder, state, { type: 'explore', systemId: first });
  assert.equal(projectCampaign(state).ships.surveyor, 0);
  state = tick(advanceCampaign, state, 2);
  view = projectCampaign(state);
  assert.equal(view.systems.find(system => system.id === first).owner, null);
  const distant = view.systems.find(system => !state.adjacency[home].includes(system.id) && system.visibility === 'frontier').id;
  state = enqueue(submitOrder, state, { type: 'explore', systemId: distant });
  state = tick(advanceCampaign, state, 2);
  assert.equal(projectCampaign(state).systems.find(system => system.id === distant).visibility, 'charted');
  assert.equal(projectCampaign(state).systems.find(system => system.id === distant).owner, undefined);
  assert.deepEqual(submitOrder(state, { type: 'colonize', systemId: distant }), { ok: false, code: 'NOT_COLONIZABLE' });
  state = enqueue(submitOrder, state, { type: 'colonize', systemId: first });
  const queued = projectCampaign(state);
  assert.equal(queued.ships.colonyVessel, 0);
  assert.equal(queued.systems.find(system => system.id === first).owner, null);
  state = tick(advanceCampaign, state, 3);
  assert.equal(projectCampaign(state).systems.find(system => system.id === first).owner, 'player');
  assert.equal(projectCampaign(state).ships.colonyVessel, 0);
  assert.equal(projectCampaign(state).alloy - queued.alloy, 32);
  assert.ok(projectCampaign(state).messages.some(event => event.kind === 'colonized' && event.value === first));
});

test('research speeds surveying and unlocks actual continued foundry income', async () => {
  const { createCampaign, advanceCampaign, projectCampaign, submitOrder } = await simulation;
  let state = enqueue(submitOrder, createCampaign(settings), { type: 'research', technology: 'surveyNetwork' });
  state = tick(advanceCampaign, state, 12);
  const target = projectCampaign(state).systems.find(system => system.visibility === 'frontier').id;
  state = enqueue(submitOrder, state, { type: 'explore', systemId: target });
  state = enqueue(submitOrder, state, { type: 'research', technology: 'industrialEcology' });
  const surveyRound = state.round;
  state = advanceCampaign(state);
  assert.equal(projectCampaign(state).jobs.mission, null);
  assert.ok(projectCampaign(state).messages.some(event => event.kind === 'explored' && event.round === surveyRound + 1));
  assert.deepEqual(submitOrder(state, { type: 'produce', item: 'foundry' }), { ok: false, code: 'TECHNOLOGY_REQUIRED' });
  state = tick(advanceCampaign, state, 3);
  state = enqueue(submitOrder, state, { type: 'produce', item: 'foundry' });
  state = tick(advanceCampaign, state, 3);
  const completed = projectCampaign(state);
  assert.equal(completed.foundries, 1);
  assert.equal(projectCampaign(advanceCampaign(state)).alloy - completed.alloy, 16);
});

test('rivals explore, research, expand and build from legal budgets, reproducibly', async () => {
  const { createCampaign, advanceCampaign, projectCampaign } = await simulation;
  for (const shape of ['spiral', 'ring', 'elliptical', 'clusters']) {
    const options = { ...settings, shape, rivals: 2 };
    const setup = createCampaign(options);
    assert.equal(new Set(setup.factions.map(faction => faction.home)).size, 3);
    const end = tick(advanceCampaign, setup, 70);
    assert.deepEqual(end, tick(advanceCampaign, createCampaign(options), 70));
    for (const faction of end.factions.slice(1)) {
      assert.ok(faction.revealed.length > 1);
      assert.ok(end.owners.filter(owner => owner === faction.id).length > 1);
      assert.deepEqual(faction.technology, ['surveyNetwork', 'industrialEcology']);
      assert.ok(faction.foundries >= 1);
      assert.ok(faction.alloy >= 0 && faction.science >= 0);
    }
    const view = projectCampaign(end);
    assert.equal(view.messages.length, 0);
    assert.ok(!JSON.stringify(view).includes('playerLog'));
    assert.ok(!view.systems.some(system => system.visibility === 'frontier' && 'owner' in system));
  }
});

test('replays save state with pending jobs, derived rivals and identical future rounds', async () => {
  const { createCampaign, advanceCampaign, projectCampaign, submitOrder, saveCampaign, loadCampaign } = await simulation;
  let state = createCampaign({ ...settings, rivals: 3 });
  const target = projectCampaign(state).systems.find(system => system.visibility === 'frontier').id;
  state = enqueue(submitOrder, state, { type: 'explore', systemId: target });
  state = enqueue(submitOrder, state, { type: 'research', technology: 'surveyNetwork' });
  state = tick(advanceCampaign, state, 2);
  state = enqueue(submitOrder, state, { type: 'colonize', systemId: target });
  const save = JSON.parse(JSON.stringify(saveCampaign(state)));
  save.owners = ['player'];
  save.factions = [{ alloy: 9999 }];
  const restored = loadCampaign(save);
  assert.deepEqual(restored, state);
  assert.deepEqual(tick(advanceCampaign, restored, 40), tick(advanceCampaign, state, 40));
  for (const patch of [
    { version: 99 }, { galaxyVersion: 99 }, { round: Infinity }, { round: -1 }, { round: 801 },
    { orders: [null] }, { orders: [{ ...save.orders[0], round: 8 }] }, { orders: [...save.orders].reverse() },
    { orders: [{ round: 0, order: { type: 'colonize', systemId: target } }] }, { options: { ...settings, rivals: 5 } },
  ]) assert.throws(() => loadCampaign({ ...save, ...patch }), RangeError);
});

test('ends within the documented round bound and bounds the largest accepted order log', async () => {
  const { CAMPAIGN_LIMITS, createCampaign, advanceCampaign, submitOrder, projectCampaign, saveCampaign, loadCampaign } = await simulation;
  const start = createCampaign({ ...settings, systemCount: 384 });
  const before = tick(advanceCampaign, start, CAMPAIGN_LIMITS.maxRounds - 1);
  assert.deepEqual(submitOrder(before, { type: 'produce', item: 'colonyVessel' }), { ok: false, code: 'TOO_LATE' });
  const end = advanceCampaign(before);
  assert.equal(projectCampaign(end).complete, true);
  assert.equal(advanceCampaign(end), end);
  assert.deepEqual(submitOrder(end, { type: 'produce', item: 'surveyor' }), { ok: false, code: 'CAMPAIGN_COMPLETE' });
  assert.deepEqual(loadCampaign(saveCampaign(end)), end);
  assert.throws(() => loadCampaign({ ...saveCampaign(start), orders: Array(5).fill(null) }), /save envelope/);
});

test('spare surveyors can independently chart two systems, reject duplicate work, and replay in a save', async () => {
  const { createCampaign, advanceCampaign, projectCampaign, submitOrder, saveCampaign, loadCampaign } = await simulation;
  let state = createCampaign(settings);
  const targets = projectCampaign(state).systems.filter(system => system.visibility === 'frontier');
  assert.ok(targets.length >= 2);
  const survey = target => ({ type:'explore', systemId:target.id });
  state = enqueue(submitOrder, state, {type:'produce',item:'surveyor'});
  state = tick(advanceCampaign, state, 2);
  state = enqueue(submitOrder, state, survey(targets[0]));
  assert.deepEqual(submitOrder(state, survey(targets[0])), {ok:false,code:'SURVEY_IN_PROGRESS'});
  state = enqueue(submitOrder, state, survey(targets[1]));
  const view = projectCampaign(state);
  assert.equal(view.ships.surveyor, 0);
  assert.equal(view.jobs.mission.order.systemId, targets[0].id);
  assert.equal(view.jobs.survey.order.systemId, targets[1].id);
  assert.deepEqual(projectCampaign(loadCampaign(saveCampaign(state))), view);
  state = tick(advanceCampaign, loadCampaign(saveCampaign(state)), 2);
  const complete = projectCampaign(state);
  assert.equal(complete.ships.surveyor, 2);
  assert.equal(complete.jobs.survey, null);
  assert.equal(complete.messages.filter(entry => entry.kind === 'explored').length, 2);
});
