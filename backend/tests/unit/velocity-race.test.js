const assert = require('node:assert/strict');
const { test } = require('node:test');
const engine = import('../../src/services/activities/velocity/race.mjs');

function next(advance, state, input) {
  const update = advance(state, input);
  assert.equal(update.ok, true, JSON.stringify(update));
  return update.state;
}
function tick(advance, state, count, input) {
  while (count-- > 0) state = next(advance,state,input);
  return state;
}

test('the authored course is a wide closed circuit with unique gates and fixed units', async () => {
  const { TRACKS, createRace } = await engine;
  const track = TRACKS[createRace().track];
  assert.ok(track.halfWidth > 9000);
  assert.ok(track.length > 500000);
  assert.equal(track.gates[0].name, 'Start / Finish');
  assert.equal(new Set(track.gates.map(gate => gate.name)).size, track.gates.length);
  assert.equal(new Set(track.gates.map(gate => gate.x + ':' + gate.z)).size, track.gates.length);
  assert.equal(track.gates.length, track.segments.length);
  let length = 0;
  for (const [index, segment] of track.segments.entries()) {
    assert.equal(segment.from,index);
    assert.equal(segment.to,(index + 1) % track.gates.length);
    assert.equal(segment.offset,length);
    assert.ok(segment.length > track.halfWidth);
    length += segment.length;
  }
  assert.equal(length,track.length);
  assert.ok(Object.isFrozen(track.gates[0]));
});

test('rejects invalid race options and controls, and advances only fixed 50ms steps', async () => {
  const { createRace, advanceRace, projectRace, TICK_MS } = await engine;
  for (const options of [{ track:'bad' }, { car:'__proto__' }, { laps:0 }, { laps:9 }, { laps:1.9 }, { rivals:6 }, { rivals:'3' }]) {
    assert.throws(() => createRace(options), RangeError);
  }
  const state=createRace();
  for (const input of [[], null, { steer:101 }, { throttle:1000 }, { brake:-1 }, { throttle:2.5 }, { brake:'5' }, { recover:1 }, { dt:10000 }]) {
    assert.deepEqual(advanceRace(state,input), { ok:false, code:'INVALID_INPUT' });
  }
  const step = next(advanceRace,state,{ throttle:100 });
  assert.equal(projectRace(step).elapsedMs,TICK_MS);
  assert.equal(projectRace(state).elapsedMs,0);
  const view = projectRace(step);
  view.standings[0].x = 0;
  assert.notEqual(projectRace(step).standings[0].x,0);
});

test('vehicles have meaningful acceleration, speed, steering and braking differences', async () => {
  const { createRace, advanceRace } = await engine;
  const fast = tick(advanceRace, createRace({ car:'cinder',rivals:0 }), 48, { throttle:100 });
  const nimble = tick(advanceRace, createRace({ car:'finch',rivals:0 }), 48, { throttle:100 });
  assert.ok(fast.cars[0].speed > nimble.cars[0].speed + 120);
  const bendA = next(advanceRace,fast,{ steer:100,throttle:50 });
  const bendB = next(advanceRace,nimble,{ steer:100,throttle:50 });
  assert.ok(bendB.cars[0].heading > bendA.cars[0].heading);
  const decelA = next(advanceRace,fast,{ brake:100 });
  const decelB = next(advanceRace,nimble,{ brake:100 });
  assert.ok(nimble.cars[0].speed - decelB.cars[0].speed > fast.cars[0].speed - decelA.cars[0].speed);
  assert.ok(bendA.cars[0].velocityZ > 0 && bendB.cars[0].velocityZ > bendA.cars[0].velocityZ);
});

test('directed finite gates reject crossing backwards, missing the gate and skipping forward', async () => {
  const { createRace, advanceRace, TRACKS } = await engine;
  const track = TRACKS['meridian-loop'];
  const state = createRace({ car:'cinder',rivals:0,laps:1 });
  const start = state.cars[0];
  const gate = track.gates[1];
  function approach(x,z,direction,nextGate=1) {
    return { ...state, cars:[{ ...start,x,z,heading:direction===1?0:128,velocityX:direction*1120,speed:1120,nextGate }] };
  }
  assert.equal(next(advanceRace,approach(gate.x-500,gate.z,1)).cars[0].nextGate,2);
  assert.equal(next(advanceRace,approach(gate.x+500,gate.z,-1)).cars[0].nextGate,1);
  assert.equal(next(advanceRace,approach(gate.x-500,gate.z+20000,1)).cars[0].nextGate,1);
  assert.equal(next(advanceRace,approach(gate.x-500,gate.z,1,3)).cars[0].nextGate,3);
  assert.equal(next(advanceRace,approach(gate.x-500,gate.z,1,3)).cars[0].laps,0);
});

test('run-off slows the car, recovers at the previous gate, and manual recovery cannot gain progression', async () => {
  const { createRace, advanceRace, TRACKS, RACE_LIMITS } = await engine;
  let state = createRace({ car:'cinder',rivals:0,laps:2 });
  let firstOff = null;
  let beforeRecovery = null;
  for (let i=0;i<650;i++) {
    const prior = state;
    state = next(advanceRace,state,{ throttle:100 });
    if (state.cars[0].offTrack && !firstOff) firstOff = state.cars[0];
    if (state.notices.some(event=>event.type==='runOffRecovery')) { beforeRecovery = prior.cars[0]; break; }
  }
  assert.ok(firstOff && beforeRecovery);
  assert.ok(beforeRecovery.speed < firstOff.speed);
  const restored = state.cars[0];
  assert.equal(restored.laps,beforeRecovery.laps);
  assert.equal(restored.nextGate,beforeRecovery.nextGate);
  assert.equal(restored.passedGates,beforeRecovery.passedGates);
  assert.equal(restored.recoveries,1);
  assert.equal(restored.speed,0);
  assert.equal(restored.offTrack,false);
  const priorGate=TRACKS[state.track].gates[restored.nextGate-1];
  assert.ok(Math.hypot(restored.x-priorGate.x,restored.z-priorGate.z)<1500);
  const blocked = next(advanceRace,state,{ recover:true });
  assert.equal(blocked.cars[0].recoveries,1);
  state = tick(advanceRace,blocked,RACE_LIMITS.resetCooldownTicks,{});
  state = next(advanceRace,state,{ recover:true });
  assert.equal(state.cars[0].recoveries,2);
  assert.equal(state.notices[0].type,'manualRecovery');
  assert.equal(state.cars[0].passedGates,restored.passedGates);
});

test('five opponents complete a reproducible eight-lap race through every legal gate', async () => {
  const { createRace, advanceRace, projectRace, TRACKS, TICK_MS } = await engine;
  const options={ rivals:5,laps:8 };
  function run() {
    let state=createRace(options);
    const previous = new Map(state.cars.map(car => [car.id,car.nextGate]));
    const finishes = [];
    while (!state.cars.slice(1).every(car => car.finishTick!==null) && state.tick < 6500) {
      state=next(advanceRace,state);
      for(const event of state.notices) {
        const expected = (previous.get(event.carId)+1)%TRACKS[state.track].gates.length;
        assert.equal(event.nextGate,expected);
        previous.set(event.carId,event.nextGate);
        if(event.type==='finish') finishes.push(event.carId);
      }
    }
    const standings=projectRace(state).standings;
    assert.equal(finishes.length,5);
    assert.deepEqual(standings.slice(0,5).map(car=>car.id),finishes);
    for(const bot of standings.slice(0,5)) {
      assert.equal(bot.laps,8);
      assert.equal(bot.passedGates,8*TRACKS[state.track].gates.length);
      assert.equal(bot.recoveries,0);
      assert.equal(bot.finishMs,bot.finishTick*TICK_MS);
    }
    assert.equal(standings.at(-1).id,'player');
    assert.equal(standings.at(-1).finishTick,null);
    return state;
  }
  assert.deepEqual(run(),run());
});

test('idle races terminate as DNF within the tick bound', async () => {
  const { createRace, advanceRace, RACE_LIMITS, projectRace } = await engine;
  const state = tick(advanceRace,createRace({ rivals:0,laps:1 }),RACE_LIMITS.maxTicks,{});
  assert.equal(state.phase,'finished');
  assert.equal(projectRace(state).standings[0].didNotFinish,true);
  assert.deepEqual(advanceRace(state,{ throttle:100 }),{ok:false,code:'RACE_COMPLETE'});
});

test('Breakwater starts the entire grid facing its own first segment and all opponents finish', async () => {
  const { createRace, advanceRace, TRACKS } = await engine;
  const track=TRACKS['breakwater-run'];
  assert.equal(track.name,'Breakwater Run');
  assert.equal(track.gates[1].name,'North Pier');
  let state=createRace({track:track.id,rivals:5,laps:2});
  const start=track.gates[0];
  const nextGate=track.gates[1];
  assert.equal(new Set(state.cars.map(car=>car.x+':'+car.z)).size,6);
  for(const car of state.cars) {
    const heading=car.heading*Math.PI/128;
    assert.ok(Math.cos(heading)*(nextGate.x-start.x)+Math.sin(heading)*(nextGate.z-start.z)>100000);
    assert.ok((car.x-start.x)*(nextGate.x-start.x)+(car.z-start.z)*(nextGate.z-start.z)<0);
  }
  for(let i=0;i<2000&&state.cars.slice(1).some(car=>car.finishTick===null);i++)state=next(advanceRace,state);
  for(const car of state.cars.slice(1)){
    assert.equal(car.laps,2);
    assert.equal(car.passedGates,2*track.gates.length);
    assert.equal(car.recoveries,0);
    assert.ok(car.finishTick>0);
  }
});

for (const track of ['meridian-loop','breakwater-run']) test(`separately supplied player controls can finish a race on ${track}`, async () => {
  const { createRace, advanceRace, projectRace } = await engine;
  let state=createRace({ track,rivals:3,laps:1 });
  for (let i=0;i<2000 && state.phase==='racing';i++) {
    // Drive exclusively through the projected game surface, using this
    // external controller as a repeatable substitute for keyboard inputs.
    const view=projectRace(state);
    const player=view.standings.find(driver=>driver.id==='player');
    const gate=view.track.gates[player.nextGate], after=view.track.gates[(player.nextGate+1)%view.track.gates.length];
    const distance=Math.hypot(gate.x-player.x,gate.z-player.z);
    const bias=distance<10000?0.12:0;
    const heading=Math.round(Math.atan2(gate.z-player.z+(after.z-gate.z)*bias,gate.x-player.x+(after.x-gate.x)*bias)*128/Math.PI)&255;
    const offset=((heading-player.heading+128)&255)-128;
    const target=distance<16000?14000:20200;
    state=next(advanceRace,state,{
      throttle:player.speedMmPerSecond<target?100:10,
      brake:player.speedMmPerSecond>target+1900?65:0,
      steer:Math.max(-100,Math.min(100,offset*11)),
    });
  }
  assert.equal(state.phase,'finished');
  const player=projectRace(state).standings.find(driver=>driver.id==='player');
  assert.equal(player.laps,1);
  assert.ok(player.finishMs>0);
  assert.equal(player.recoveries,0);
  assert.equal(player.didNotFinish,false);
});
