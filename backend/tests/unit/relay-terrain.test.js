'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const match=require('../../src/services/voice/relay-match');
const relief=require('../../src/services/voice/relay-maps.json').find(row=>row.id==='signal-ring').relief;
const motion=()=>import('../../src/services/voice/relay-motion.mjs');

test('both ramps reach the same deck; steep sides block and walking off falls',async()=>{
  const {makeBody,moveBody,terrainHeight}=await motion();
  const lane=relief.y+relief.h/2, deck=relief.x+relief.w/2, open=()=>true;
  for(const [x,dir] of [[relief.x-20,1],[relief.x+relief.w+20,-1]]){
    const body=makeBody(x,lane);
    for(let i=0;i<34;i++)moveBody(body,1/30,dir,0,false,open,relief);
    assert.ok(Math.abs(body.x-deck)<50);
    assert.equal(body.lift,relief.rise);
    assert.equal(terrainHeight(relief,body.x,body.y),body.lift);
  }
  const low=makeBody(deck,relief.y-10);
  for(let i=0;i<25;i++)moveBody(low,1/30,0,1,false,open,relief);
  assert.ok(low.y<relief.y);
  assert.equal(low.lift,0);
  const high=makeBody(deck,lane);high.lift=relief.rise;
  for(let i=0;i<32;i++)moveBody(high,1/30,0,1,false,open,relief);
  assert.ok(high.y>relief.y+relief.h);
  assert.equal(high.lift,0);
});

test('terrain blocks through a slope or side but not above the deck',async()=>{
  const {terrainOccludes}=await motion();
  assert.equal(terrainOccludes(relief,{x:220,y:370,z:18},{x:500,y:370,z:18}),true);
  assert.equal(terrainOccludes(relief,{x:350,y:330,z:18},{x:350,y:420,z:18}),true);
  assert.equal(terrainOccludes(relief,{x:220,y:370,z:44},{x:500,y:370,z:44}),false);
  assert.equal(terrainOccludes(relief,{x:220,y:330,z:8},{x:500,y:330,z:8}),false);
});

test('authoritative match exposes and simulates terrain only in the opt-in enhanced variant',async()=>{
  const engine=await motion();
  const teams=[['a'],['b']];
  for(const [m,e] of [[null,true],[engine,false],[engine,true]]){
    const game=match.createMatch(teams,0,'signal-ring',m,e);
    const player=game.players.get('a');
    Object.assign(player,{x:212,y:390,body:m?.makeBody(212,390)});
    for(let i=1;i<=16;i++){
      assert.equal(match.setInput(game,'a',{seq:i,x:1,y:0,lift:2000}),true);
      match.stepMatch(game,i*60);
    }
    const snapshot=match.matchSnapshot(game);
    assert.equal(!!snapshot.arena.relief,m===engine&&e);
    assert.equal(snapshot.players[0].lift??0,m===engine&&e?32:0);
  }
});
