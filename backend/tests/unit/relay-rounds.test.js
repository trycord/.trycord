'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createRoundSeries,purchaseRoundTagger,setRoundInput,tickRoundSeries,roundSnapshot}=require('../../src/services/voice/relay-rounds');

test('buy window validates membership and credits; gear selection affects the actual match',()=>{
  const s=createRoundSeries([['a'],['b']],0);
  assert.equal(purchaseRoundTagger(s,'a','scout',1),false);
  assert.equal(purchaseRoundTagger(s,'other','compact',1),false);
  assert.equal(purchaseRoundTagger(s,'a','carbine',1),true);
  assert.equal(roundSnapshot(s,'a').credits,100);
  assert.equal(purchaseRoundTagger(s,'a','compact',2),true);
  assert.equal(roundSnapshot(s,'a').credits,300);
  assert.equal(roundSnapshot(s,'b').credits,650);
  assert.equal(setRoundInput(s,'a',{seq:0,x:1,y:0}),false);
  assert.equal(purchaseRoundTagger(s,'a','sidearm',12000),false);
  tickRoundSeries(s,12000);
  assert.equal(setRoundInput(s,'a',{seq:0,x:0,y:0,tagger:'scout'}),true);
  assert.equal(roundSnapshot(s,'a').match.players[0].tagger,'compact');
  assert.equal(purchaseRoundTagger(s,'a','sidearm',12001),false);
  assert.equal(roundSnapshot(s,'other'),null);
});

test('out players do not respawn; victory pays credits and next round has a new buy window',()=>{
  const s=createRoundSeries([['a','mate'],['b','other']],0);
  tickRoundSeries(s,12000);
  const p=s.match.players;
  Object.assign(p.get('a'),{x:54,y:216});
  Object.assign(p.get('b'),{x:72,y:216,integrity:1});
  assert.equal(setRoundInput(s,'a',{seq:0,x:0,y:0,yaw:0,tag:true}),true);
  tickRoundSeries(s,12050);
  tickRoundSeries(s,14000);
  assert.equal(p.get('b').integrity,0);
  assert.equal(setRoundInput(s,'b',{seq:0,x:1,y:0}),false);
  Object.assign(p.get('other'),{x:72,y:216,integrity:1});
  setRoundInput(s,'a',{seq:1,x:0,y:0,yaw:0,tag:true});
  tickRoundSeries(s,14050);
  assert.equal(s.phase,'intermission');
  assert.deepEqual(s.scores,[1,0]);
  assert.equal(roundSnapshot(s,'a').credits,1250);
  assert.equal(roundSnapshot(s,'b').credits,1100);
  tickRoundSeries(s,18550);
  assert.equal(s.phase,'buy');
  assert.equal(s.round,2);
  assert.equal(s.match.players.get('b').integrity,100);
});

test('five timed draws terminate and wallet balances are capped',()=>{
  const s=createRoundSeries([['a'],['b']],0);
  for(let i=0;i<5;i++){
    tickRoundSeries(s,s.phaseEndsAt);
    tickRoundSeries(s,s.phaseEndsAt);
    if(i<4)tickRoundSeries(s,s.phaseEndsAt);
  }
  assert.equal(s.phase,'finished');
  assert.equal(s.winner,null);
  assert.equal(roundSnapshot(s,'a').credits,2400);
});
