const assert = require('node:assert/strict');
const { test } = require('node:test');
const engine = import('../../src/services/activities/sovereign/scenario.mjs');

function next(advance,state,action) {
  const update=advance(state,action);
  assert.equal(update.ok,true,JSON.stringify({update,action,month:state.month}));
  return update.state;
}
const agenda = [
  { type:'build',building:'terrace' }, { type:'aid',partner:'deln' },
  { type:'build',building:'clinic' }, { type:'aid',partner:'marrowmere' },
  { type:'offer',partner:'deln',treaty:'market' }, { type:'build',building:'depot' },
  { type:'offer',partner:'marrowmere',treaty:'market' },
  { type:'aid',partner:'deln' }, { type:'aid',partner:'marrowmere' },
  { type:'offer',partner:'deln',treaty:'mutualAid' }, { type:'offer',partner:'marrowmere',treaty:'mutualAid' },
];
function agendaRun(create,advance,seed,turns=agenda.length) {
  let state=create({seed});
  for (const action of agenda.slice(0,turns)) state=next(advance,state,action);
  return state;
}

test('loads a reciprocal fictional atlas and validates player input without consuming a month',async()=>{
  const { ATLAS,createScenario,advanceScenario,previewAction }=await engine;
  for(const [id,region] of Object.entries(ATLAS)) {
    assert.ok(region.land.length>4);
    assert.ok(region.land.every(([x,y])=>x>=0&&x<=100&&y>=0&&y<=100));
    assert.ok(region.neighbors.every(other=>other!==id&&ATLAS[other].neighbors.includes(id)));
  }
  assert.ok(Object.isFrozen(ATLAS.ivesh.land[0]));
  for(const seed of [undefined,0x100000000,-1,1.3,'4']) assert.throws(()=>createScenario({seed}),RangeError);
  const start=createScenario({seed:0});
  const bad=[
    [{type:'offer',partner:'ivesh',treaty:'market'},'NOT_NEIGHBORS'],
    [{type:'build',building:'constructor'},'UNKNOWN_BUILDING'],
    [{type:'produce',building:'terrace'},'INVALID_ACTION'],
    [{type:'trade',partner:'deln',quantity:1,direction:'buy'},'INVALID_TRADE'],
    [{type:'trade',partner:'deln',quantity:11,direction:'buy'},'SHIPMENT_LIMIT'],
    [{type:'offer',partner:'deln',treaty:'market'},'OFFER_DECLINED'],
    [{type:'offer',partner:'deln',treaty:'mutualAid'},'MARKET_REQUIRED'],
  ];
  for(const [action,code] of bad){
    assert.deepEqual(previewAction(start,action),{ok:false,code});
    assert.deepEqual(advanceScenario(start,action),{ok:false,code});
  }
  assert.equal(start.month,0);
  assert.deepEqual(start.log,[]);
});

test('construction charges coin, occupies real time, updates the harvest forecast and supports population',async()=>{
  const {BUILDINGS,createScenario,advanceScenario,projectScenario}=await engine;
  const start=createScenario({seed:10});
  const staffed=next(advanceScenario,start,{type:'build',building:'terrace'});
  assert.equal(staffed.regions.ivesh.coin,start.regions.ivesh.coin-BUILDINGS.terrace.cost+staffed.regions.ivesh.lastIncome);
  assert.deepEqual(staffed.regions.ivesh.project,{building:'terrace',remaining:1});
  assert.deepEqual(staffed.regions.ivesh.buildings,[]);
  assert.deepEqual(advanceScenario(staffed,{type:'build',building:'depot'}),{ok:false,code:'CONSTRUCTION_BUSY'});
  const forecast=projectScenario(staffed).nextHarvest;
  const complete=next(advanceScenario,staffed,{type:'wait'});
  assert.equal(complete.regions.ivesh.lastHarvest,forecast);
  assert.ok(complete.regions.ivesh.buildings.includes('terrace'));
  assert.ok(complete.report.some(row=>row.code==='completed'&&row.id==='ivesh'));
  const withClinic=agendaRun(createScenario,advanceScenario,10,5);
  assert.ok(withClinic.regions.ivesh.buildings.includes('clinic'));
  assert.ok(withClinic.regions.ivesh.population>=start.regions.ivesh.population+7);
  assert.deepEqual(start.regions.ivesh.buildings,[]);
});

test('trade debits both sides and negotiated market terms change capacity and freight',async()=>{
  const {createScenario,advanceScenario,previewAction}=await engine;
  const start=createScenario({seed:1});
  const trade={type:'trade',partner:'deln',direction:'buy',quantity:8};
  assert.deepEqual(previewAction(start,trade),{ok:true,trade:{paid:20,earned:16,shipmentLimit:10}});
  const baseline=next(advanceScenario,start,{type:'wait'});
  const exchanged=next(advanceScenario,start,trade);
  // NPC Deln's first construction is the same in both runs. Compare against
  // the idle month to separate the trade from regular provisions and income.
  assert.equal(exchanged.regions.ivesh.coin,baseline.regions.ivesh.coin-20);
  assert.equal(exchanged.regions.ivesh.grain,baseline.regions.ivesh.grain+8);
  assert.equal(exchanged.regions.deln.coin,baseline.regions.deln.coin+16);
  assert.equal(exchanged.regions.deln.grain,baseline.regions.deln.grain-8);
  assert.equal(start.relations['deln:ivesh'].trust,48);
  assert.equal(exchanged.relations['deln:ivesh'].trust,52);
  const gift=next(advanceScenario,start,{type:'aid',partner:'deln'});
  assert.deepEqual(advanceScenario(gift,{type:'aid',partner:'deln'}),{ok:false,code:'AID_COOLDOWN'});
  const accord=next(advanceScenario,gift,{type:'offer',partner:'deln',treaty:'market'});
  assert.deepEqual(previewAction(accord,trade),{ok:true,trade:{paid:16,earned:16,shipmentLimit:16}});
  assert.equal(accord.relations['deln:ivesh'].market,true);
  assert.ok(!accord.relations['deln:ivesh'].mutualAid);
});

test('active mutual aid delivers real provisions while protecting the donor buffer',async()=>{
  const {createScenario,advanceScenario}=await engine;
  const established=agendaRun(createScenario,advanceScenario,44);
  assert.equal(established.relations['deln:ivesh'].mutualAid,true);
  const clone=structuredClone(established);
  clone.regions.ivesh.grain=0;
  const state=next(advanceScenario,clone,{type:'wait'});
  const transfer=state.report.find(entry=>entry.code==='pactShipment'&&entry.partner==='ivesh');
  assert.ok(transfer&&transfer.amount>0);
  const noPact=structuredClone(clone);
  for (const relation of Object.values(noPact.relations)) relation.mutualAid=false;
  const comparison=next(advanceScenario,noPact,{type:'wait'});
  assert.ok(state.regions.ivesh.grain>comparison.regions.ivesh.grain);
  assert.ok(state.regions[transfer.id].grain >= Math.ceil(state.regions[transfer.id].population/12)-1);
});

test('active neighbors build and bargain, but cannot spend or trade on the human player’s behalf',async()=>{
  const {createScenario,advanceScenario,TURN_LIMIT}=await engine;
  let state=createScenario({seed:44});
  let npcMarket=false,npcPact=false,npcExchange=false;
  for(let turn=0;turn<TURN_LIMIT&&state.result==='running';turn++){
    state=next(advanceScenario,state,{type:'wait'});
    for(const entry of state.report){
      if(entry.code==='accord'&&entry.amount==='market')npcMarket=true;
      if(entry.code==='accord'&&entry.amount==='mutualAid')npcPact=true;
      if(entry.code==='trade')npcExchange=true;
      assert.ok(entry.code!=='trade'||(entry.id!=='ivesh'&&entry.partner!=='ivesh'));
    }
  }
  assert.ok(npcMarket&&npcPact&&npcExchange);
  assert.ok(state.regions.osk.buildings.length>=3);
  assert.equal(state.result,'lost');
  assert.equal(state.failure,'deadline');
  assert.equal(state.month,TURN_LIMIT);
  assert.deepEqual(advanceScenario(state,{type:'wait'}),{ok:false,code:'SCENARIO_COMPLETE'});
});

test('a peaceful civic win requires actual infrastructure, reserves, population and two sustained pacts',async()=>{
  const {createScenario,advanceScenario,projectScenario,VICTORY}=await engine;
  for(const seed of [0,1,44,0xffffffff]){
    let state=agendaRun(createScenario,advanceScenario,seed);
    assert.equal(state.result,'running');
    while(state.result==='running')state=next(advanceScenario,state,{type:'wait'});
    assert.equal(state.result,'won');
    const view=projectScenario(state);
    assert.equal(view.goals.infrastructure,true);
    assert.equal(view.goals.aidPacts,true);
    assert.equal(view.goals.aidPactCount,2);
    assert.equal(view.goals.stableTurns,VICTORY.stableTurns);
    assert.ok(view.regions.ivesh.population>=VICTORY.population);
    assert.ok(view.regions.ivesh.grain>=VICTORY.grain);
    assert.ok(view.regions.ivesh.coin>=VICTORY.treasury);
    assert.ok(view.reports.some(entry=>entry.code==='won'));
  }
});

test('versioned save replay recreates budgets, negotiations, and opponents without trusting forged totals',async()=>{
  const {createScenario,advanceScenario,saveScenario,loadScenario,projectScenario,TURN_LIMIT}=await engine;
  const state=agendaRun(createScenario,advanceScenario,23,10);
  const save=JSON.parse(JSON.stringify(saveScenario(state)));
  save.regions={ivesh:{coin:999999}};
  const loaded=loadScenario(save);
  assert.deepEqual(loaded,state);
  assert.deepEqual(next(advanceScenario,loaded,agenda.at(-1)),next(advanceScenario,state,agenda.at(-1)));
  const view=projectScenario(loaded);
  assert.ok(!('log' in view));
  view.regions.ivesh.coin=42;
  view.relations['deln:ivesh'].trust=-1;
  assert.notEqual(loaded.regions.ivesh.coin,42);
  assert.notEqual(loaded.relations['deln:ivesh'].trust,-1);
  for(const patch of [
    {version:2},{scenario:'nope'},{seed:-1},{orders:[null]},{orders:[{type:'offer',partner:'deln',treaty:'mutualAid'}]},
    {orders:Array(TURN_LIMIT+1).fill({type:'wait'})},{orders:[...agenda,...Array(TURN_LIMIT-agenda.length).fill({type:'wait'})]},
  ])assert.throws(()=>loadScenario({...save,...patch}),RangeError);
});

test('food conservation spends coin, saves provisions, and pauses growth for exactly three months',async()=>{
  const {createScenario,advanceScenario,previewAction,projectScenario,CONSERVATION,saveScenario,loadScenario}=await engine;
  const start=createScenario({seed:0});
  const ordinary=next(advanceScenario,start,{type:'wait'});
  const conserved=next(advanceScenario,start,{type:'conserve'});
  assert.equal(conserved.regions.ivesh.coin,ordinary.regions.ivesh.coin-CONSERVATION.cost);
  assert.equal(conserved.regions.ivesh.population,start.regions.ivesh.population);
  assert.ok(ordinary.regions.ivesh.population>start.regions.ivesh.population);
  assert.equal(conserved.regions.ivesh.conservation,CONSERVATION.turns-1);
  assert.equal(conserved.regions.ivesh.lastProvision,ordinary.regions.ivesh.lastProvision-3);
  assert.equal(conserved.regions.ivesh.grain,ordinary.regions.ivesh.grain+3);
  assert.equal(projectScenario(conserved).ordinaryDemand,12);
  assert.equal(projectScenario(conserved).nextDemand,9);
  assert.deepEqual(previewAction(conserved,{type:'conserve'}),{ok:false,code:'CONSERVATION_ACTIVE'});
  const resumed=loadScenario(JSON.parse(JSON.stringify(saveScenario(conserved))));
  assert.deepEqual(resumed,conserved);
  const mid=next(advanceScenario,resumed,{type:'wait'});
  const final=next(advanceScenario,mid,{type:'wait'});
  assert.equal(final.regions.ivesh.population,start.regions.ivesh.population);
  assert.equal(final.regions.ivesh.conservation,0);
  assert.equal(projectScenario(final).nextDemand,12);
  assert.ok(final.report.some(entry=>entry.code==='conservationEnded'));
  assert.ok(next(advanceScenario,final,{type:'wait'}).regions.ivesh.population>start.regions.ivesh.population);
});
