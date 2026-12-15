const test=require('node:test');
const assert=require('node:assert/strict');
const lobby=require('../../src/services/voice/relay-defense-lobby');
const engine=require('../../src/services/activities/relay/defense.mjs');
const a={id:'a',name:'Ada'}, b={id:'b',name:'Bert'};
test('only the host starts, input cannot change server fields, and both viewers see live bolts',()=>{
  let t=1000;
  const {session:{id}}=lobby.act('test',a,{action:'create'},t);
  lobby.act('test',b,{action:'join',lobbyId:id},t);
  assert.throws(()=>lobby.act('test',b,{action:'start',lobbyId:id},t),{code:'PERMISSION_DENIED'});
  lobby.act('test',a,{action:'start',lobbyId:id},t,lobby.roster('test',a.id,t));
  lobby.act('test',b,{action:'input',lobbyId:id,input:{seq:1,x:1,y:0,aim:0,pulse:true,hp:500,beacon:{hp:0}}},t);
  const x=lobby.get('test',b.id,t).session.match.players[1].x;
  t+=50;
  const s=lobby.get('test',a.id,t).session.match;
  assert.equal(s.players[1].x,x+8);
  assert.equal(s.players[1].hp,engine.RELAY_DEFENSE.playerHp);
  assert.ok(s.beacon.hp>0);
  assert.equal(s.bolts[0].ownerId,b.id);
  assert.deepEqual(lobby.get('test',b.id,t).session.match.bolts,s.bolts);
  assert.equal(lobby.get('test',b.id,t).session.match.self.nextInputSequence,2);
  assert.ok(s.bolts[0].origin);
  const next=lobby.get('test',a.id,t+50).session.match;
  assert.ok(next.bolts[0].x>s.bolts[0].x);
});
test('nearby repair is bounded and stale input expires',()=>{
  const sim=engine.createDefense([a],0);
  sim.players[0].x=sim.beacon.x;sim.players[0].y=sim.beacon.y;
  sim.beacon.hp=100;
  assert.equal(engine.inputDefense(sim,a.id,{seq:1,repair:true}),true);
  assert.equal(engine.inputDefense(sim,a.id,{seq:1,x:1}),false);
  engine.stepDefense(sim,50);
  assert.equal(sim.beacon.hp,102);
  engine.stepDefense(sim,1000);
  assert.equal(sim.beacon.hp,102);
});
test('a solo crew can finish every wave through authoritative input and projectile travel',()=>{
  const sim=engine.createDefense([a],0);
  for(let seq=1;seq<=3600&&sim.phase!=='finished';seq++){
    const current=engine.snapshotDefense(sim,a.id);
    const p=current.players[0];
    const d=current.drones.sort((x,y)=>Math.hypot(x.x-p.x,x.y-p.y)-Math.hypot(y.x-p.x,y.y-p.y))[0];
    const dx=d?d.x-p.x:current.beacon.x-p.x,dy=d?d.y-p.y:current.beacon.y-p.y;
    const r=Math.hypot(dx,dy), approach=r>(d?185:55);
    engine.inputDefense(sim,a.id,{seq,x:approach?dx/r:0,y:approach?dy/r:0,aim:Math.atan2(dy,dx),pulse:!!d,repair:!d});
    engine.stepDefense(sim,seq*50);
  }
  const done=engine.snapshotDefense(sim,a.id);
  assert.equal(done.wave,done.waves);
  assert.equal(done.phase,'finished');
  assert.equal(done.outcome,'held');
});
test('spectators cannot advance or read a match and changed roster rejects stale start',()=>{
  lobby.stopAll();
  const t=1000;
  const {session:{id}}=lobby.act('private',a,{action:'create'},t);
  const old=lobby.roster('private',a.id,t);
  lobby.act('private',b,{action:'join',lobbyId:id},t);
  assert.throws(()=>lobby.act('private',a,{action:'start',lobbyId:id},t,old),{code:'CONFLICT'});
  lobby.act('private',a,{action:'start',lobbyId:id},t,lobby.roster('private',a.id,t));
  assert.equal(lobby.get('private','spectator',t+500).session.match,null);
  assert.equal(lobby.get('private',a.id,t).session.match.tick,0);
  lobby.remove('private',b.id,t);
  assert.equal(lobby.get('private',b.id,t).session.match,null);
  assert.equal(lobby.get('private',a.id,t+45_001).session,null);
});
