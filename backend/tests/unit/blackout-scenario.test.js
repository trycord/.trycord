const assert = require('node:assert/strict');
const { test } = require('node:test');
const engine = import('../../src/services/activities/blackout/scenario.mjs');

const move=room=>({type:'move',room}), interact={type:'interact'}, hide={type:'hide'}, wait={type:'wait'};
const route=[
  move('rotunda'),move('locker'),interact,move('dynamo'),interact,move('stacks'),interact,
  move('antechamber'),move('lens'),interact,move('service'),move('dock'),interact,
];
function next(advance,state,action){
  const step=advance(state,action);
  assert.equal(step.ok,true,JSON.stringify({turn:state.turn,action,step}));
  return step.state;
}
function run(advance,state,actions){
  for(const action of actions)state=next(advance,state,action);
  return state;
}

test('authored rooms, cover and corridors are coherent; invalid inputs cost no turn',async()=>{
  const {ROOMS,LINKS,projectScenario,previewAction,createScenario,advanceScenario}=await engine;
  assert.ok(Object.keys(ROOMS).length>8);
  assert.ok(Object.isFrozen(ROOMS.dock));
  for(const edge of LINKS){
    assert.ok(Object.hasOwn(ROOMS,edge.from)&&Object.hasOwn(ROOMS,edge.to));
    assert.notEqual(edge.from,edge.to);
  }
  for(const seed of [undefined,0x100000000,-1,1.3,'2']) assert.throws(()=>createScenario({seed}),RangeError);
  assert.throws(()=>createScenario({seed:0,companion:'unknown'}),RangeError);
  const state=createScenario({seed:0});
  assert.equal(projectScenario(state).objective,'spindle');
  assert.deepEqual(projectScenario(state).exits.map(exit=>exit.room),['rotunda','service']);
  for(const [action,code] of [[move('lens'),'NOT_ADJACENT'],[move('constructor'),'UNKNOWN_ROOM'],[interact,'NOTHING_TO_USE'],[{type:'decoy',room:'lens'},'NOT_ADJACENT'],[{},'INVALID_ACTION']]){
    assert.deepEqual(advanceScenario(state,action),{ok:false,code});
    assert.deepEqual(previewAction(state,action),{ok:false,code});
  }
  assert.equal(state.turn,0);
  assert.deepEqual(advanceScenario(next(advanceScenario,state,move('rotunda')),hide),{ok:false,code:'NO_COVER'});
});

test('power, prism index, lens and extraction enforce their actual dependency graph',async()=>{
  const {createScenario,advanceScenario,projectScenario}=await engine;
  const start=createScenario({seed:0});
  const stacks=run(advanceScenario,start,[move('rotunda'),move('stacks')]);
  assert.deepEqual(advanceScenario(stacks,interact),{ok:false,code:'POWER_REQUIRED'});
  assert.deepEqual(advanceScenario(stacks,move('antechamber')),{ok:false,code:'SEAL_REQUIRED'});
  const spindleRoom=run(advanceScenario,start,[move('rotunda'),move('locker'),move('dynamo')]);
  assert.equal(projectScenario(spindleRoom).interaction.blocked,'SPINDLE_REQUIRED');
  assert.deepEqual(advanceScenario(spindleRoom,interact),{ok:false,code:'SPINDLE_REQUIRED'});
  const lift=next(advanceScenario,start,move('service'));
  assert.deepEqual(advanceScenario(lift,move('lens')),{ok:false,code:'LIFT_LOCKED'});

  let state=run(advanceScenario,start,route.slice(0,5));
  assert.equal(state.power,true);
  assert.equal(state.spindle,false);
  assert.equal(projectScenario(state).objective,'index');
  state=run(advanceScenario,state,route.slice(5,7));
  assert.equal(projectScenario(state).objective,'lens');
  state=run(advanceScenario,state,route.slice(7,10));
  assert.equal(state.core,true);
  assert.equal(projectScenario(state).objective,'extraction');
  state=run(advanceScenario,state,route.slice(10));
  assert.equal(state.result,'won');
  assert.equal(state.player,'dock');
  assert.ok(state.report.some(note=>note.code==='won'));
  assert.deepEqual(advanceScenario(state,wait),{ok:false,code:'SCENARIO_COMPLETE'});
});

test('a dark hidden player is not tracked, but a noisy decoy directs the Wisp to investigate',async()=>{
  const {createScenario,advanceScenario,projectScenario}=await engine;
  const start=createScenario({seed:0,companion:'none'});
  const altered={...start,player:'service',visited:['dock','service']};
  const first=next(advanceScenario,start,hide);
  const second=next(advanceScenario,altered,hide);
  assert.deepEqual(first.threat,second.threat);
  assert.equal(first.threat.mode,'patrol');
  assert.equal(projectScenario(first).threatCue,null);
  assert.ok(!('threat' in projectScenario(first)));
  const rotunda=next(advanceScenario,start,move('rotunda'));
  const decoy=next(advanceScenario,rotunda,{type:'decoy',room:'cloister'});
  assert.equal(decoy.decoys,1);
  assert.equal(decoy.threat.mode,'investigate');
  assert.equal(decoy.threat.target,'cloister');
  assert.equal(decoy.player,'rotunda');
  assert.notDeepEqual(decoy.threat,next(advanceScenario,rotunda,wait).threat);
  const unassisted=run(advanceScenario,rotunda,route.slice(1));
  assert.equal(unassisted.result,'won');
  const diverted=run(advanceScenario,decoy,route.slice(1));
  assert.equal(diverted.result,'won');
  assert.equal(diverted.strain,0);
  assert.ok(unassisted.strain>diverted.strain);
});

test('the lamp can trigger pursuit, drains truly, and the technician supplies only one pack',async()=>{
  const {createScenario,advanceScenario,projectScenario,LAMP_CAPACITY}=await engine;
  const dark=createScenario({seed:0,companion:'none'});
  // Controlled pair of identical positions to isolate visibility from patrol.
  const scene={...dark,player:'locker',visited:['dock','rotunda','locker'],threat:{...dark.threat,room:'rotunda',mode:'patrol',target:'cloister'}};
  const quiet=next(advanceScenario,scene,wait);
  const beam=next(advanceScenario,scene,{type:'lamp'});
  assert.equal(quiet.threat.room,'cloister');
  assert.equal(beam.threat.room,'locker');
  assert.equal(beam.charge,LAMP_CAPACITY-1);
  assert.ok(beam.report.some(note=>note.code==='contact'));
  const bare=run(advanceScenario,dark,[{type:'lamp'},...Array(5).fill(wait)]);
  assert.equal(bare.charge,0);
  assert.equal(bare.lamp,false);
  assert.deepEqual(advanceScenario(bare,{type:'lamp'}),{ok:false,code:'LAMP_EMPTY'});
  const staffed=run(advanceScenario,createScenario({seed:0,companion:'technician'}),[{type:'lamp'},...Array(4).fill(wait)]);
  assert.equal(staffed.charge,4);
  assert.equal(staffed.companionPack,0);
  assert.ok(staffed.report.some(note=>note.code==='technician'));
  assert.equal(projectScenario(run(advanceScenario,staffed,Array(4).fill(wait))).charge,0);
});

test('spotter reports an audible adjacent direction without revealing the entire map',async()=>{
  const {createScenario,advanceScenario,projectScenario}=await engine;
  const moved=[move('rotunda')];
  const scout=run(advanceScenario,createScenario({seed:1,companion:'spotter'}),moved);
  const alone=run(advanceScenario,createScenario({seed:1,companion:'none'}),moved);
  assert.deepEqual(projectScenario(scout).threatCue,{kind:'spotter',room:'cloister'});
  assert.equal(projectScenario(alone).threatCue,null);
  assert.ok(!projectScenario(scout).rooms.some(room=>room.id==='lens'));
});

test('winning plans are repeatable across varied seeds; contact and deadline are terminal failures',async()=>{
  const {createScenario,advanceScenario,TURN_LIMIT,STRAIN_LIMIT}=await engine;
  for(const seed of [0,1,2,44,0xffffffff]){
    const sequence=seed===1?[hide,...route]:route;
    const outcome=run(advanceScenario,createScenario({seed}),sequence);
    assert.deepEqual(outcome,run(advanceScenario,createScenario({seed}),sequence));
    assert.equal(outcome.result,'won');
  }
  const overwhelmed=run(advanceScenario,createScenario({seed:1}),route.slice(0,11));
  assert.equal(overwhelmed.result,'lost');
  assert.equal(overwhelmed.failure,'overwhelmed');
  assert.equal(overwhelmed.strain,STRAIN_LIMIT);
  const overdue=run(advanceScenario,createScenario({seed:0}),[hide,...Array(TURN_LIMIT-1).fill(wait)]);
  assert.equal(overdue.result,'lost');
  assert.equal(overdue.failure,'deadline');
  assert.equal(overdue.turn,TURN_LIMIT);
});

test('resume replays actions and refuses invalid or post-finish orders instead of trusting edited inventory',async()=>{
  const {createScenario,advanceScenario,saveScenario,loadScenario,projectScenario,TURN_LIMIT}=await engine;
  const sequence=[route[0],{type:'decoy',room:'cloister'},...route.slice(1)];
  const intermediate=run(advanceScenario,createScenario({seed:0,companion:'spotter'}),sequence.slice(0,7));
  const save=JSON.parse(JSON.stringify(saveScenario(intermediate)));
  save.core=true;
  save.power=false;
  save.threat={room:'dock'};
  const restored=loadScenario(save);
  assert.deepEqual(restored,intermediate);
  const continued=run(advanceScenario,restored,sequence.slice(7));
  assert.equal(continued.result,'won');
  const view=projectScenario(continued);
  view.visited.push('lake');view.report[0].text='edited';
  assert.ok(!continued.visited.includes('lake'));
  assert.notEqual(continued.report[0].text,'edited');
  for(const patch of [
    {version:99},{scenario:'nope'},{companion:null},{orders:[null]},{orders:[move('lens')]},
    {orders:Array(TURN_LIMIT+1).fill(wait)},{orders:[...sequence,wait]},
  ])assert.throws(()=>loadScenario({...save,...patch}),RangeError);
});

test('single-use hush field muffles local puzzle noise without suppressing a decoy',async()=>{
  const {createScenario,advanceScenario,previewAction,projectScenario,DAMPENER,saveScenario,loadScenario}=await engine;
  const start=createScenario({seed:0,companion:'none',version:1});
  const dynamo=run(advanceScenario,start,route.slice(0,4));
  const placed=next(advanceScenario,dynamo,{type:'dampen'});
  assert.deepEqual(projectScenario(placed).dampener,{room:'dynamo',remainingTurns:DAMPENER.turns});
  assert.equal(placed.dampenerCharges,0);
  assert.deepEqual(previewAction(placed,{type:'dampen'}),{ok:false,code:'NO_DAMPENER'});
  const resumed=loadScenario(JSON.parse(JSON.stringify(saveScenario(placed))));
  assert.deepEqual(resumed,placed);
  const initialThreat={...placed.threat,room:'rotunda',mode:'patrol',target:'cloister',cooldown:0};
  const normal=next(advanceScenario,{...resumed,dampener:null,threat:initialThreat},interact);
  const muffled=next(advanceScenario,{...resumed,threat:initialThreat},interact);
  assert.equal(normal.threat.mode,'investigate');
  assert.equal(normal.threat.target,'dynamo');
  assert.equal(muffled.threat.mode,'patrol');
  assert.equal(muffled.threat.room,'cloister');
  assert.ok(muffled.power);
  assert.ok(muffled.report.some(entry=>entry.code==='dampened'));
  const decoy={type:'decoy',room:'dynamo'};
  const inLocker={...muffled,player:'locker',threat:{...muffled.threat,room:'cloister',cooldown:0}};
  const thrown=next(advanceScenario,inLocker,decoy);
  assert.equal(thrown.threat.mode,'investigate');
  assert.equal(thrown.threat.target,'dynamo');
  assert.ok(!thrown.report.some(entry=>entry.code==='dampened'));
  const inDock=next(advanceScenario,start,{type:'dampen'});
  const expired=run(advanceScenario,inDock,Array(DAMPENER.turns).fill(wait));
  assert.equal(projectScenario(expired).dampener,null);
  assert.ok(expired.report.some(entry=>entry.code==='dampenerFaded'));
  assert.deepEqual(advanceScenario(expired,{type:'dampen'}),{ok:false,code:'NO_DAMPENER'});
});

test('v2 power forecasts a pulse; path-based hearing reacts to hush and decoy choices',async()=>{
  const {createScenario,advanceScenario,projectScenario}=await engine;
  const chamber=run(advanceScenario,createScenario({seed:0}),route.slice(0,4));
  const threat={...chamber.threat,mode:'patrol',room:'rotunda',target:'cloister',cooldown:0};
  const powered=next(advanceScenario,{...chamber,threat},interact);
  assert.equal(powered.version,2);
  assert.ok(powered.report.some(note=>note.code==='spindleWarning'));
  assert.ok(!powered.report.some(note=>note.code==='spindleHum'));
  assert.equal(powered.threat.mode,'patrol');
  assert.equal(powered.threat.room,'cloister');
  assert.deepEqual(projectScenario(powered).spindleHum,{phase:'primed',pulsesRemaining:3,muffled:false});
  const heard=next(advanceScenario,powered,wait);
  assert.equal(heard.threat.mode,'investigate');
  assert.equal(heard.threat.target,'dynamo');
  assert.equal(projectScenario(heard).spindleHum.pulsesRemaining,2);
  const muffled=next(advanceScenario,powered,{type:'dampen'});
  assert.ok(muffled.report.some(note=>note.code==='spindleMuffled'));
  assert.equal(muffled.threat.mode,'patrol');
  const decoy=next(advanceScenario,powered,{type:'decoy',room:'locker'});
  assert.equal(decoy.threat.target,'locker');
  assert.equal(projectScenario({...heard,player:'lens'}).spindleHum,null);
  assert.ok(!('threat' in projectScenario(heard)));
});

test('one alcove use relieves strain and covers a single listen or standing exit',async()=>{
  const {createScenario,advanceScenario,previewAction,projectScenario,loadScenario,saveScenario}=await engine;
  const powered=run(advanceScenario,createScenario({seed:0}),route.slice(0,5));
  const close={...powered,strain:6,threat:{...powered.threat,room:'dynamo',target:'dynamo',mode:'investigate',cooldown:0}};
  const rest=next(advanceScenario,close,interact);
  assert.equal(rest.strain,4);
  assert.ok(rest.hiding);
  assert.equal(projectScenario(rest).alcoveBreather,1);
  assert.deepEqual(previewAction(rest,interact),{ok:false,code:'NOTHING_TO_USE'});
  assert.equal(next(advanceScenario,rest,wait).strain,4);
  const stood=next(advanceScenario,rest,{type:'stand'});
  assert.ok(!stood.hiding);
  assert.equal(stood.strain,4);
  assert.ok(stood.report.some(note=>note.code==='alcoveHeld'));
  assert.ok(next(advanceScenario,{...rest,alcoveThrough:null},{type:'stand'}).strain>4);
  for(const seed of [0,1,2,15]){
    const recovered=run(advanceScenario,createScenario({seed}),[
      ...route.slice(0,5),{type:'dampen'},interact,{type:'stand'},...route.slice(5),
    ]);
    assert.equal(recovered.result,'won');
    assert.deepEqual(loadScenario(saveScenario(recovered)),recovered);
  }
});

test('RC14 v1 snapshot resumes with the released Wisp state and remains v1 after extraction',async()=>{
  const {advanceScenario,loadScenario,projectScenario,saveScenario}=await engine;
  const rc14={version:1,scenario:'nightglass',seed:0,companion:'spotter',orders:route.slice(0,5)};
  const state=loadScenario(JSON.parse(JSON.stringify(rc14)));
  assert.deepEqual(saveScenario(state),rc14);
  assert.equal(state.strain,3);
  assert.deepEqual(state.threat,{room:'dynamo',mode:'search',target:'dynamo',patrol:3,patience:1,cooldown:2});
  assert.deepEqual(state.report.map(entry=>entry.code),['power','contact']);
  assert.equal(projectScenario(state).spindleHum,null);
  assert.equal(projectScenario(state).interaction,null);
  const extracted=run(advanceScenario,state,route.slice(5));
  assert.equal(extracted.result,'won');
  assert.equal(extracted.turn,13);
  assert.equal(extracted.strain,3);
  assert.equal(saveScenario(extracted).version,1);
  assert.deepEqual(loadScenario(saveScenario(extracted)),extracted);
});
