'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createMatch,setInput,stepMatch,matchSnapshot}=require('../../src/services/voice/relay-match');
const shared=import('../../src/services/voice/relay-projectiles.mjs');

const flat={width:500,height:300,walls:[]};
const pearl=(id,x,y,z,other={})=>({id,x,y,z,radius:8,...other});
function bolt(module,other={}){
  return module.createRelayBolt({id:1,team:0,x:20,y:80,z:62,look:[1,0,0],range:200,radius:2,...other});
}

test('a pulse covers finite distance, expires at its range, and never hits merely by launching',async()=>{
  const module=await shared, target=pearl('near',75,80,62);
  const a=module.advanceRelayBolt(flat,bolt(module),.05,[target]);
  assert.ok(a.bolt);
  assert.equal(a.bolt.x,44);
  assert.equal(a.bolt.remaining,176);
  const hit=module.advanceRelayBolt(flat,a.bolt,.05,[target]);
  assert.equal(hit.hitId,'near');
  assert.equal(hit.bolt,null);
  assert.deepEqual(hit.impact,{id:1,team:0,kind:'target',x:65,y:80,z:62});
  assert.deepEqual(module.advanceRelayBolt(flat,bolt(module,{range:16}),.15,[target]),{bolt:null});
});

test('swept collisions stop at the earliest target or cover even on a slow tick',async()=>{
  const module=await shared, pulse=bolt(module);
  const arena={...flat,walls:[{x:60,y:70,w:1,h:20}]};
  const targets=[pearl('far',90,80,62),pearl('near',55,80,62)];
  assert.equal(module.advanceRelayBolt(arena,pulse,.17,targets).hitId,'near');
  const stopped=module.advanceRelayBolt(arena,pulse,.17,targets.slice(0,1));
  assert.equal(stopped.bolt,null);
  assert.deepEqual(stopped.impact,{id:1,team:0,kind:'cover',x:58,y:80,z:62});
  const tied=pearl('wall',68,80,62);
  assert.equal(module.advanceRelayBolt(arena,pulse,.17,[tied]).impact.kind,'cover');
  const over=bolt(module,{z:112});
  assert.equal(module.advanceRelayBolt(arena,over,.17,[pearl('above',91,80,112)]).hitId,'above');
});

test('the trace can intercept moving targets, and raised terrain blocks shots into its side',async()=>{
  const module=await shared;
  const pulse=bolt(module);
  const target=pearl('moving',68,53,62,{from:{x:68,y:107,z:62}});
  assert.equal(module.advanceRelayBolt(flat,pulse,.2,[target]).hitId,'moving');
  const arena={...flat,relief:{x:30,y:100,w:75,h:50,rise:32,run:18}};
  const low=bolt(module,{x:70,z:20,look:[0,1,0]});
  const high=bolt(module,{x:70,z:45,look:[0,1,0]});
  assert.equal(module.advanceRelayBolt(arena,low,.1,[]).impact.kind,'cover');
  assert.ok(module.advanceRelayBolt(arena,high,.1,[]).bolt);
});

test('a rotated and pitched lens projects to the same point as the first-person model',async()=>{
  const module=await shared;
  const eye={x:142,y:155,z:67};
  for(const yaw of [0,.45,Math.PI,4.7])for(const pitch of [-.7,0,.91]){
    const tip=module.relayBoltMuzzle(eye,yaw,pitch);
    const launch=module.launchRelayBolt(flat,{id:5,team:1,eye,yaw,pitch,range:95,radius:2});
    assert.deepEqual(launch.bolt.origin,tip);
    assert.deepEqual([launch.bolt.x,launch.bolt.y,launch.bolt.z],[tip.x,tip.y,tip.z]);
    const depth=(tip.x-eye.x)*Math.cos(yaw)+(tip.y-eye.y)*Math.sin(yaw);
    const right=(tip.x-eye.x)*Math.sin(yaw)-(tip.y-eye.y)*Math.cos(yaw);
    const up=(tip.z-eye.z)*Math.cos(pitch)-depth*Math.sin(pitch);
    const forward=depth*Math.cos(pitch)+(tip.z-eye.z)*Math.sin(pitch);
    const screen=module.relayBoltScreenAnchor(960,540);
    assert.ok(Math.abs(480+right/forward*960*.66-screen.x)<1e-8);
    assert.ok(Math.abs(540*.46-up/forward*960*.66-screen.y)<1e-8);
  }
});

test('the body-to-lens sweep blocks around-corner wall, arena boundary and low aimed floor launches',async()=>{
  const module=await shared;
  const aim={id:1,team:0,eye:{x:40,y:80,z:62},yaw:0,range:75,radius:2};
  for(const [arena,options] of [
    [{...flat,walls:[{x:63,y:70,w:1,h:20}]},aim],
    [flat,{...aim,eye:{x:486,y:80,z:62}}],
    [flat,{...aim,eye:{x:40,y:80,z:20},pitch:-1.1}],
    [{...flat,relief:{x:61,y:65,w:70,h:35,run:5,rise:57}},aim],
  ]){
    const shot=module.launchRelayBolt(arena,options);
    assert.equal(shot.bolt,null);
    assert.equal(shot.impact.kind,'cover');
    assert.ok(Math.hypot(shot.impact.x-options.eye.x,shot.impact.y-options.eye.y,shot.impact.z-options.eye.z)<32);
  }
});

test('production policy awards score and respawn only when an authoritative bolt arrives',async()=>{
  const module=await shared;
  const game=createMatch([['ember'],['frost']],0,'ember-yard',null,false,true,module);
  const victim=game.players.get('frost');
  Object.assign(victim,{x:135,y:216,integrity:1});
  assert.equal(setInput(game,'outside',{seq:0,x:0,y:0,yaw:0,tag:true}),false);
  assert.equal(setInput(game,'ember',{seq:0,x:0,y:0,yaw:0,tag:true,range:99_999}),true);
  stepMatch(game,20);
  let snapshot=matchSnapshot(game);
  assert.equal(snapshot.projectileVersion,1);
  assert.deepEqual(snapshot.scores,[0,0]);
  assert.deepEqual(snapshot.bolts[0].origin,{x:86,y:207,z:53});
  assert.equal(snapshot.bolts[0].x,86);
  assert.equal(snapshot.bolts[0].remaining,75);
  assert.equal(snapshot.bolts[0].id,1);
  assert.ok(!JSON.stringify(snapshot.bolts[0]).includes('ember'));
  stepMatch(game,60);
  snapshot=matchSnapshot(game);
  assert.deepEqual(snapshot.scores,[0,0]);
  assert.ok(snapshot.bolts[0].x>104 && snapshot.bolts[0].x<105);
  stepMatch(game,120);
  assert.deepEqual(game.scores,[1,0]);
  assert.equal(victim.respawnAt,1520);
  assert.ok(!matchSnapshot(game).bolts);
  const impacts=matchSnapshot(game).boltImpacts;
  assert.equal(impacts.length,1);
  assert.equal(impacts[0].kind,'target');
  assert.equal(impacts[0].id,1);
  assert.ok(!JSON.stringify(impacts).includes('frost'));
  stepMatch(game,301);
  assert.ok(!matchSnapshot(game).boltImpacts);
});

test('friendly players and respawn-protected players cannot take a tag in flight',async()=>{
  const module=await shared;
  const match=createMatch([['a','friendly'],['protected','b']],0,'ember-yard',null,false,true,module);
  Object.assign(match.players.get('a'),{x:54,y:216});
  Object.assign(match.players.get('friendly'),{x:66,y:216});
  Object.assign(match.players.get('protected'),{x:88,y:216,protectedUntil:400});
  Object.assign(match.players.get('b'),{x:135,y:216,integrity:1});
  setInput(match,'a',{seq:0,x:0,y:0,yaw:0,tag:true});
  stepMatch(match,20);
  stepMatch(match,120);
  assert.equal(match.players.get('friendly').respawnAt,null);
  assert.equal(match.players.get('protected').respawnAt,null);
  assert.equal(match.players.get('b').respawnAt,1520);
  assert.deepEqual(match.scores,[1,0]);
});

test('the virtual player submits standard input and scores through the same projectile simulation',async()=>{
  const module=await shared;
  const motion=await import('../../src/services/voice/relay-motion.mjs');
  const {createRelayBot}=require('../../src/services/voice/relay-bot-controller');
  const match=createMatch([['human'],['virtual']],0,'signal-ring',motion,false,true,module);
  const control=createRelayBot('virtual');
  let shots=0,lastScore=0;
  for(let at=60;at<16000;at+=60){
    control(match,at);
    stepMatch(match,at);
    const frame=matchSnapshot(match);
    if(frame.bolts?.length)shots++;
    if(frame.scores[1]>lastScore){
      assert.ok(shots>0);
      assert.ok(frame.boltImpacts?.some(event=>event.team===1&&event.kind==='target'));
      lastScore=frame.scores[1];
    }
  }
  assert.ok(lastScore>0);
});
