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
  assert.equal(projectCampaign(state).alloy - queued.alloy, 26);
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
    { version: 99 }, { galaxyVersion: 99 }, { round: Infinity }, { round: -1 }, { round: 11000 },
    { orders: [null] }, { orders: [{ ...save.orders[0], round: 8 }] }, { orders: [...save.orders].reverse() },
    { orders: [{ round: 0, order: { type: 'colonize', systemId: target } }] }, { options: { ...settings, rivals: 5 } },
  ]) assert.throws(() => loadCampaign({ ...save, ...patch }), RangeError);
});

test('ends within the documented round bound and bounds the largest accepted order log', async () => {
  const { CAMPAIGN_LIMITS, createCampaign, advanceCampaign, submitOrder, projectCampaign, saveCampaign, loadCampaign } = await simulation;
  const start = createCampaign({ ...settings, systemCount: 384, victoryYear:0 });
  const before = tick(advanceCampaign, start, CAMPAIGN_LIMITS.maxRounds - 1);
  assert.deepEqual(submitOrder(before, { type: 'produce', item: 'colonyVessel' }), { ok: false, code: 'TOO_LATE' });
  const end = advanceCampaign(before);
  assert.equal(projectCampaign(end).complete, true);
  assert.equal(advanceCampaign(end), end);
  assert.deepEqual(submitOrder(end, { type: 'produce', item: 'surveyor' }), { ok: false, code: 'CAMPAIGN_COMPLETE' });
  assert.deepEqual(loadCampaign(saveCampaign(end)), end);
  assert.throws(() => loadCampaign({ ...saveCampaign(start), orders: Array(6).fill(null) }), /save envelope/);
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

test('calendar advances days, months and years without paying monthly systems early', async () => {
  const {createCampaign,advanceCampaignDay,campaignDate,projectCampaign}=await simulation;
  const start=createCampaign(settings);
  assert.deepEqual(campaignDate(start),{year:2120,month:1,day:1,era:'early'});
  const day30=tick(advanceCampaignDay,start,29);
  assert.deepEqual(campaignDate(day30),{year:2120,month:1,day:30,era:'early'});
  assert.equal(day30.factions,start.factions);
  const month2=advanceCampaignDay(day30);
  assert.deepEqual(campaignDate(month2),{year:2120,month:2,day:1,era:'early'});
  assert.equal(projectCampaign(month2).alloy,projectCampaign(start).alloy+8);
  assert.deepEqual(campaignDate(tick(advanceCampaignDay,start,360)),{year:2121,month:1,day:1,era:'early'});
});

test('saves mid-month and migrates legacy rounds without changing their economy', async () => {
  const {createCampaign,advanceCampaign,advanceCampaignDay,campaignDate,projectCampaign,saveCampaign,loadCampaign}=await simulation;
  const start=tick(advanceCampaign,createCampaign(settings),3);
  const middle=tick(advanceCampaignDay,start,11);
  const save=saveCampaign(middle);
  assert.deepEqual(loadCampaign(save),middle);
  assert.deepEqual(campaignDate(loadCampaign(save)),{year:2120,month:4,day:12,era:'early'});
  const legacy={...save,version:1};delete legacy.dayOfMonth;
  assert.equal(loadCampaign(legacy).dayOfMonth,0);
  assert.equal(loadCampaign(legacy).options.ruleset,'classic');
  assert.deepEqual(projectCampaign(loadCampaign(legacy)),projectCampaign(tick(advanceCampaign,createCampaign({...settings,ruleset:'classic'}),3)));
  assert.throws(()=>loadCampaign({...save,dayOfMonth:30}),/save date/);
  assert.throws(()=>loadCampaign({...save,dayOfMonth:-1}),/save date/);
  assert.throws(()=>loadCampaign({...save,dayOfMonth:2.5}),/save date/);
});

test('the 2399 rollover enters midgame without triggering the campaign cap', async () => {
  const {createCampaign,advanceCampaign,advanceCampaignDay,campaignDate,projectCampaign,saveCampaign,loadCampaign}=await simulation;
  const start=createCampaign(settings);
  const before=tick(advanceCampaignDay,tick(advanceCampaign,start,3359),29);
  assert.deepEqual(campaignDate(before),{year:2399,month:12,day:30,era:'early'});
  const midgame=advanceCampaignDay(before);
  assert.deepEqual(campaignDate(midgame),{year:2400,month:1,day:1,era:'midgame'});
  assert.equal(projectCampaign(midgame).complete,false);
  assert.deepEqual(loadCampaign(saveCampaign(midgame)),midgame);
  assert.throws(()=>loadCampaign({...saveCampaign(midgame),version:1}),/save envelope/);
});

test('owned colonies build paid districts, grow into food and housing, and survive deterministic save replay',async()=>{
  const {createCampaign,advanceCampaign,submitOrder,projectCampaign,saveCampaign,loadCampaign}=await simulation;
  const start=createCampaign(settings), home=projectCampaign(start).colonies[0].systemId;
  assert.equal(projectCampaign(start).colonies[0].population,8);
  assert.deepEqual(submitOrder(start,{type:'buildDistrict',systemId:home,district:'industry'}),{ok:false,code:'TECHNOLOGY_REQUIRED'});
  assert.deepEqual(submitOrder(start,{type:'buildDistrict',systemId:home+1,district:'housing'}),{ok:false,code:'COLONY_REQUIRED'});
  const building=enqueue(submitOrder,start,{type:'buildDistrict',systemId:home,district:'agriculture'});
  assert.equal(projectCampaign(building).alloy,72);
  assert.equal(projectCampaign(building).colonies[0].food,10);
  assert.equal(projectCampaign(tick(advanceCampaign,building,2)).colonies[0].food,14);
  let mature=tick(advanceCampaign,building,36);
  const old=projectCampaign(mature).colonies[0];
  assert.equal(old.population,12);
  assert.equal(old.housing,12);
  mature=tick(advanceCampaign,enqueue(submitOrder,mature,{type:'buildDistrict',systemId:home,district:'housing'}),30);
  assert.equal(projectCampaign(mature).colonies[0].housing,16);
  assert.equal(projectCampaign(mature).colonies[0].population,14);
  assert.deepEqual(loadCampaign(saveCampaign(mature)),mature);
});

test('industrial supply can create a food deficit and actual decline',async()=>{
  const {createCampaign,advanceCampaign,submitOrder,projectCampaign}=await simulation;
  let state=createCampaign(settings);
  const home=projectCampaign(state).colonies[0].systemId;
  state=tick(advanceCampaign,enqueue(submitOrder,state,{type:'research',technology:'surveyNetwork'}),12);
  state=tick(advanceCampaign,enqueue(submitOrder,state,{type:'research',technology:'industrialEcology'}),4);
  state=tick(advanceCampaign,state,24);
  assert.equal(projectCampaign(state).colonies[0].population,10);
  const built=tick(advanceCampaign,enqueue(submitOrder,state,{type:'buildDistrict',systemId:home,district:'industry'}),3);
  const after=projectCampaign(built).colonies[0];
  assert.equal(after.districts.industry,1);
  assert.equal(after.population,9);
  assert.ok(after.alloy>projectCampaign(state).colonies[0].alloy);
});

test('late game, configured score victory, and sandbox follow separate limits',async()=>{
  const {createCampaign,advanceCampaign,campaignDate,projectCampaign,saveCampaign,loadCampaign}=await simulation;
  const base={...settings,endgameYear:2600};
  assert.throws(()=>createCampaign({...base,victoryYear:2599}),/campaign years/);
  const run=createCampaign({...base,victoryYear:2601});
  const late=loadCampaign({...saveCampaign(run),round:(2600-2120)*12});
  assert.equal(campaignDate(late).era,'late');
  assert.equal(projectCampaign(late).complete,false);
  const won=tick(advanceCampaign,late,12), result=projectCampaign(won).result;
  assert.equal(result.reason,'victoryYear');assert.equal(result.winner,'player');assert.equal(advanceCampaign(won),won);
  const sandbox=createCampaign({...base,victoryYear:0});
  assert.equal(projectCampaign(loadCampaign({...saveCampaign(sandbox),round:6000})).complete,false);
});

test('energy and minerals fund actual orders and replenish only at month boundaries', async () => {
  const {createCampaign,projectCampaign,submitOrder,advanceCampaign,advanceCampaignDay,saveCampaign,loadCampaign}=await simulation;
  const start=createCampaign(settings);
  const production={type:'produce',item:'colonyVessel'};
  const research={type:'research',technology:'surveyNetwork'};
  const charged=enqueue(submitOrder,enqueue(submitOrder,start,production),research);
  const view=projectCampaign(charged);
  assert.equal(view.energy,18);
  assert.equal(view.minerals,12);
  assert.equal(projectCampaign(advanceCampaignDay(charged)).minerals,12);
  const next=projectCampaign(advanceCampaign(charged));
  assert.equal(next.energy,18+view.income.energy);
  assert.equal(next.minerals,12+view.income.minerals);
  const empty=createCampaign(settings);
  empty.factions[0].minerals=0;
  assert.equal(submitOrder(empty,production).code,'INSUFFICIENT_RESOURCES');
  empty.factions[0].energy=0;
  assert.equal(submitOrder(empty,research).code,'INSUFFICIENT_RESOURCES');
  assert.deepEqual(loadCampaign(saveCampaign(charged)),charged);
});

test('V3 colony saves keep their original economy and replay their orders unchanged', async () => {
  const {createCampaign,submitOrder,advanceCampaign,saveCampaign,loadCampaign}=await simulation;
  const start=createCampaign({...settings,expandedEconomy:false});
  const old=advanceCampaign(enqueue(submitOrder,start,{type:'produce',item:'colonyVessel'}));
  const save={...saveCampaign(old),version:3};
  delete save.options.expandedEconomy;
  const restored=loadCampaign(save);
  assert.deepEqual(restored,old);
  assert.deepEqual(loadCampaign(saveCampaign(restored)),old);
});

test('orbital mines charge construction costs, protect ownership and produce after completion', async () => {
  const {createCampaign,projectCampaign,submitOrder,advanceCampaign,saveCampaign,loadCampaign,CAMPAIGN_RULES}=await simulation;
  const start=createCampaign({...settings,rivals:1,orbitalMining:false});
  const systemId=start.factions[0].home;
  const command={type:'buildMiningStation',systemId};
  assert.deepEqual(submitOrder(start,{...command,systemId:start.factions[1].home}),{ok:false,code:'COLONY_REQUIRED'});
  assert.deepEqual(submitOrder(start,{...command,systemId:0.2}),{ok:false,code:'COLONY_REQUIRED'});
  const building=enqueue(submitOrder,start,command);
  const template=CAMPAIGN_RULES.miningStation;
  assert.equal(building.factions[0].alloy,start.factions[0].alloy-template.alloy);
  assert.equal(building.factions[0].energy,start.factions[0].energy-template.energy);
  assert.equal(building.factions[0].minerals,start.factions[0].minerals-template.minerals);
  assert.equal(submitOrder(building,command).code,'QUEUE_BUSY');
  const pending=advanceCampaign(building);
  assert.deepEqual(projectCampaign(pending).miningStations,[]);
  const finished=advanceCampaign(pending);
  assert.deepEqual(projectCampaign(finished).miningStations,[{systemId,minerals:template.output,energy:template.upkeep,online:true,enabled:true,depositId:null}]);
  assert.deepEqual(projectCampaign(finished,'rival-1').miningStations,[]);
  assert.equal(finished.factions[0].minerals,pending.factions[0].minerals+projectCampaign(pending).income.minerals+template.output);
  assert.equal(finished.factions[0].energy,pending.factions[0].energy+projectCampaign(pending).income.energy-template.upkeep);
  assert.equal(submitOrder(finished,command).code,'MINING_STATION_EXISTS');
  assert.deepEqual(loadCampaign(saveCampaign(building)),building);
  assert.deepEqual(loadCampaign(saveCampaign(finished)),finished);
  assert.deepEqual(loadCampaign({...saveCampaign(start),version:4}),start);
});

test('orbital mines stop output when energy cannot pay upkeep and restart on supply', async () => {
  const {createCampaign,projectCampaign,submitOrder,advanceCampaign}=await simulation;
  const start=createCampaign({...settings,orbitalMining:false}),systemId=start.factions[0].home;
  const command={type:'buildMiningStation',systemId};
  assert.equal(submitOrder(createCampaign({...settings,expandedEconomy:false}),command).code,'MINING_UNAVAILABLE');
  const state=tick(advanceCampaign,enqueue(submitOrder,start,command),2);
  state.development[systemId]={...state.development[systemId],population:1};
  state.factions[0].energy=0;
  const view=projectCampaign(state);
  assert.equal(view.miningStations[0].online,false);
  const exhausted=advanceCampaign(state);
  assert.equal(exhausted.factions[0].minerals,state.factions[0].minerals+view.income.minerals);
  assert.equal(exhausted.factions[0].energy,state.factions[0].energy+view.income.energy);
  exhausted.factions[0].energy=8;
  assert.equal(projectCampaign(exhausted).miningStations[0].online,true);
});

test('constructor surveys reveal deposits; the ship travels then builds at an owned belt', async () => {
  const {createCampaign,projectCampaign,submitOrder,advanceCampaign,saveCampaign,loadCampaign,CAMPAIGN_RULES}=await simulation;
  const start=createCampaign(settings), initial=projectCampaign(start);
  const target=initial.systems.find(s=>s.visibility==='frontier').id;
  assert.equal(initial.miningDeposits.length,1);
  assert.equal(initial.miningDeposits[0].systemId,initial.constructionShip.systemId);
  let state=enqueue(submitOrder,start,{type:'explore',systemId:target});
  assert.equal(projectCampaign(state).miningDeposits.some(d=>d.systemId===target),false);
  state=tick(advanceCampaign,state,2);
  const deposit=projectCampaign(state).miningDeposits.find(d=>d.systemId===target);
  assert.ok(deposit);
  const order={type:'constructMiningStation',systemId:target,depositId:deposit.id,shipId:'constructor-1'};
  assert.equal(submitOrder(state,order).code,'COLONY_REQUIRED');
  state=tick(advanceCampaign,enqueue(submitOrder,state,{type:'colonize',systemId:target}),3);
  assert.equal(submitOrder(state,{...order,depositId:'unknown'}).code,'DEPOSIT_REQUIRED');
  state=enqueue(submitOrder,state,order);
  const outbound=projectCampaign(state).constructionShip;
  assert.deepEqual(outbound.assignment,{systemId:target,depositId:deposit.id,phase:'travel',startedAt:state.round,arrivesAt:state.round+2,finishesAt:state.round+4});
  assert.notEqual(outbound.systemId,target);
  state=advanceCampaign(state);
  assert.equal(projectCampaign(state).constructionShip.systemId,target);
  assert.equal(projectCampaign(state).constructionShip.assignment.phase,'travel');
  state=advanceCampaign(state);
  assert.equal(projectCampaign(state).constructionShip.assignment.phase,'build');
  assert.deepEqual(projectCampaign(state).miningStations,[]);
  assert.deepEqual(loadCampaign(saveCampaign(state)),state);
  state=tick(advanceCampaign,state,2);
  const ready=projectCampaign(state);
  assert.deepEqual(ready.constructionShip,{id:'constructor-1',systemId:target,assignment:null});
  assert.equal(ready.miningStations[0].minerals,deposit.minerals);
  assert.equal(ready.miningStations[0].depositId,deposit.id);
  const home=initial.constructionShip.systemId;
  assert.equal(submitOrder(state,{...order,systemId:home,depositId:initial.miningDeposits[0].id,shipId:'forged'}).code,'CONSTRUCTION_SHIP_REQUIRED');
  state=enqueue(submitOrder,state,{type:'setMiningStationEnabled',systemId:target,enabled:false});
  assert.equal(projectCampaign(state).miningStations[0].online,false);
  assert.equal(projectCampaign(state).income.minerals,ready.income.minerals-deposit.minerals);
  assert.equal(projectCampaign(state).income.energy,ready.income.energy+CAMPAIGN_RULES.miningStation.upkeep);
  assert.equal(submitOrder(state,{type:'setMiningStationEnabled',systemId:target,enabled:true}).code,'STATION_POWER_CHANGED');
  assert.deepEqual(loadCampaign(saveCampaign(state)),state);
  assert.equal(projectCampaign(enqueue(submitOrder,advanceCampaign(state),{type:'setMiningStationEnabled',systemId:target,enabled:true})).miningStations[0].online,true);
});
