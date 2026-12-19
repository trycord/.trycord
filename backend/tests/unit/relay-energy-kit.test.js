'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createMatch,setInput,stepMatch,matchSnapshot}=require('../../src/services/voice/relay-match');
const {createRoundSeries,purchaseRoundTagger,setRoundInput,tickRoundSeries,roundSnapshot}=require('../../src/services/voice/relay-rounds');
const profiles=require('../../src/services/voice/relay-loadouts.json');
const projectiles=import('../../src/services/voice/relay-projectiles.mjs');

const flat={width:500,height:300,walls:[]};
const kit=['arc-pistol','ion-pistol','coil-lmg','forge-hmg','arc-blade'];
const input=(seq,tagger)=>({seq,tagger,x:0,y:0,yaw:0,tag:true});

test('each new ranged kit is authoritative, travels at its own rate and incurs a distinct recharge',async()=>{
  const module=await projectiles;
  for(const name of kit.slice(0,4)){
    const game=createMatch([['ember'],['frost']],0,'ember-yard',null,false,true,module);
    const ember=game.players.get('ember'),frost=game.players.get('frost');
    frost.x=135;
    assert.equal(setInput(game,'ember',input(0,name)),true);
    stepMatch(game,20);
    const snapshot=matchSnapshot(game);
    assert.equal(snapshot.equipmentVersion,2);
    const shot=snapshot.bolts[0];
    assert.equal(frost.integrity,100,'no damage on launch');
    assert.ok(Math.abs(Math.hypot(shot.vx,shot.vy,shot.vz)-profiles[name].boltSpeed)<.02,name);
    assert.equal(ember.nextTagAt,20+profiles[name].cycleMs);
    assert.equal(shot.remaining,profiles[name].range);
    stepMatch(game,35);
    const moved=matchSnapshot(game).bolts[0];
    assert.ok(Math.abs((shot.remaining-moved.remaining)-profiles[name].boltSpeed*.015)<.015,name);
    assert.equal(game.players.get('ember').tagger,name);
  }
  assert.equal(matchSnapshot(createMatch([['a'],['b']],0,'ember-yard',null,false,false,module)).equipmentVersion,undefined);
  assert.equal(matchSnapshot(createMatch([['a'],['b']],0,'ember-yard',null,false,true)).equipmentVersion,undefined);
  assert.notEqual(profiles['arc-pistol'].damage,profiles['ion-pistol'].damage);
  assert.notEqual(profiles['coil-lmg'].cycleMs,profiles['forge-hmg'].cycleMs);
});

test('shared melee checks aim, range, geometry and stable tie ordering without returning a bolt',async()=>{
  const {resolveRelayMelee}=await projectiles;
  const aim={id:1,team:0,eye:{x:50,y:80,z:56},yaw:0,range:56,coneDegrees:42};
  const within=[{id:'b',x:84,y:84,z:50},{id:'a',x:84,y:76,z:50}];
  for(const candidates of [within,[...within].reverse()]){
    const cut=resolveRelayMelee(flat,aim,candidates);
    assert.deepEqual(cut,{hitId:'a',impact:{id:1,team:0,kind:'target',x:84,y:76,z:50}});
  }
  for(const target of [{id:'rear',x:25,y:80,z:56},{id:'flank',x:65,y:115,z:56},{id:'distant',x:108,y:80,z:56}]){
    assert.deepEqual(resolveRelayMelee(flat,aim,[target]),{});
  }
  assert.deepEqual(resolveRelayMelee({...flat,walls:[{x:70,y:68,w:1,h:24}]},aim,within),{});
  assert.deepEqual(resolveRelayMelee({...flat,relief:{x:60,y:70,w:50,h:20,run:4,rise:60}},aim,within),{});
});

test('Team Tag contact hits one eligible target immediately, not allies or protected targets, and swapping cannot skip recharge',async()=>{
  const module=await projectiles;
  const game=createMatch([['ember','ally','escort'],['shielded','valid','far']],0,'ember-yard',null,false,true,module);
  const position=(id,x,y=216,extra={})=>Object.assign(game.players.get(id),{x,y,...extra});
  position('ember',70);position('ally',81);position('escort',65,248);
  const shielded=position('shielded',90,216,{protectedUntil:900});
  const valid=position('valid',105),far=position('far',118);
  assert.equal(setInput(game,'ember',input(0,'arc-blade')),true);
  stepMatch(game,20);
  assert.equal(valid.integrity,100-profiles['arc-blade'].damage);
  assert.equal(shielded.integrity,100);
  assert.equal(far.integrity,100);
  assert.equal(game.players.get('ally').integrity,100);
  assert.equal(game.bolts.length,0);
  assert.equal(matchSnapshot(game).bolts,undefined);
  assert.equal(matchSnapshot(game).boltImpacts[0].kind,'target');
  assert.equal(setInput(game,'ember',input(1,'arc-pistol')),true);
  stepMatch(game,30);
  assert.equal(game.bolts.length,0,'switching weapons does not reset recharge');
  assert.equal(game.players.get('ember').nextTagAt,20+profiles['arc-blade'].cycleMs);
  stepMatch(game,690); // refresh input just before the cooldown boundary, as a live client would
  assert.equal(setInput(game,'ember',input(2,'arc-pistol')),true);
  stepMatch(game,700);
  assert.equal(game.bolts.length,1);
});

test('Round Tag cannot purchase or replace server-owned gear with any new Team Tag item',async()=>{
  const module=await projectiles;
  const game=createRoundSeries([['ember'],['frost']],0,'ember-yard',null,false,module);
  for(const name of kit)assert.equal(purchaseRoundTagger(game,'ember',name,10),false);
  assert.equal(roundSnapshot(game,'ember').match.equipmentVersion,undefined);
  assert.deepEqual(Object.keys(roundSnapshot(game,'ember').prices),['sidearm','compact','carbine','bullpup','scout']);
  assert.equal(purchaseRoundTagger(game,'ember','compact',10),true);
  tickRoundSeries(game,12000);
  assert.equal(setRoundInput(game,'ember',input(0,'arc-blade')),true);
  tickRoundSeries(game,12020);
  assert.equal(game.match.players.get('ember').tagger,'compact');
  assert.equal(game.match.bolts.length,1);
});
