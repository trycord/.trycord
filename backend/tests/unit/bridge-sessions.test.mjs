import test from 'node:test';
import assert from 'node:assert/strict';
import {createBridgeSessions} from '../../src/services/activities/bridge/sessions.mjs';

function fixture(options={}){
  const access=new Set(['room:host','room:pilot','room:science','room:four','room:five','room:six','room:seven','other:host']);
  let now=1000;
  const store=createBridgeSessions({now:()=>now,canAccess:async(scope,user)=>access.has(`${scope}:${user}`),...options});
  return {store,access,jump:ms=>{now+=ms;}};
}
test('Bridge lobby bounds identities, seat ownership and action shape',async()=>{
  const {store,jump}=fixture({maxSessions:1});
  const {session:opened}=await store.create('room','host'),id=opened.id;
  assert.equal(opened.seats.captain,'host');
  assert.deepEqual(await store.create('other','host'),{ok:false,code:'capacity'});
  assert.deepEqual(await store.view(id,'pilot'),{ok:false,code:'not-found'});
  assert.deepEqual(await store.join(id,'stranger'),{ok:false,code:'not-found'});
  for(const name of ['pilot','science','four','five','six'])assert.equal((await store.join(id,name)).ok,true);
  assert.deepEqual(await store.join(id,'seven'),{ok:false,code:'capacity'});
  assert.deepEqual(await store.assign(id,'pilot','science','pilot'),{ok:false,code:'host-only'});
  assert.equal((await store.assign(id,'host','navigation','pilot')).session.seats.navigation,'pilot');
  const moved=await store.assign(id,'host','science','pilot');
  assert.equal(moved.session.seats.navigation,null);
  assert.equal(moved.session.seats.science,'pilot');
  assert.deepEqual(await store.start(id,'pilot'),{ok:false,code:'host-only'});
  assert.equal((await store.start(id,'host')).session.ship.time,0);
  assert.deepEqual(await store.act(id,'pilot',{type:'analyze',cheat:1},1),{ok:false,code:'invalid-action'});
  assert.deepEqual(await store.act(id,'pilot',{type:'order',value:'intercept'},1),{ok:false,code:'wrong-station'});
  assert.deepEqual(await store.act(id,'pilot',{type:'analyze'},1),{ok:false,code:'unavailable'});
  assert.deepEqual(await store.act(id,'pilot',{type:'analyze'},1),{ok:false,code:'stale-action'});
  assert.deepEqual(await store.act(id,'pilot',{type:'analyze'},2),{ok:false,code:'rate-limit'});
  jump(1200);
  const analyzed=await store.act(id,'pilot',{type:'analyze'},2);
  assert.equal(analyzed.session.ship.identified,true);
  const movedOff=await store.assign(id,'host','navigation','pilot');
  assert.equal(movedOff.session.seats.science,null);
  assert.deepEqual(await store.act(id,'pilot',{type:'throttle',value:1.01},3),{ok:false,code:'invalid-action'});
  assert.deepEqual(await store.act(id,'host',{type:'constructor'},3),{ok:false,code:'invalid-action'});
});

test('observer reads cannot mutate reference state or accelerate the authoritative clock',async()=>{
  const {store,jump}=fixture();
  const id=(await store.create('room','host')).session.id;
  await store.assign(id,'host','captain',null);
  const {session:start}=await store.start(id,'host');
  start.ship.power.drive=999;
  start.ship.log.push('forged');
  start.seats.captain='other';
  const steady=await store.view(id,'host');
  assert.equal(steady.session.ship.time,0);
  assert.equal(steady.session.ship.power.drive,2);
  assert.ok(!steady.session.ship.log.includes('forged'));
  assert.equal(steady.session.seats.captain,null);
  jump(1000);
  const t=(await store.view(id,'host')).session.ship.time;
  assert.ok(t>.99&&t<1.01);
  jump(-500);
  assert.equal((await store.view(id,'host')).session.ship.time,t);
  jump(40000);
  const result=(await store.view(id,'host')).session;
  assert.equal(result.status,'finished');
  assert.equal(result.ship.phase,'won');
  assert.equal(result.ship.identified,true);
  jump(121000);
  assert.equal(store.sweep(),0);
  assert.deepEqual(await store.view(id,'host'),{ok:false,code:'not-found'});
});

test('authorized reconciliation drops revoked humans and safely fills vacated seats',async()=>{
  const {store,access,jump}=fixture();
  const id=(await store.create('room','host')).session.id;
  await store.join(id,'pilot');
  await store.assign(id,'host','navigation','pilot');
  await store.start(id,'host');
  access.delete('room:host');
  assert.equal(await store.reconcile({userId:'host'}),1);
  assert.deepEqual(await store.view(id,'host'),{ok:false,code:'not-found'});
  const inherited=(await store.view(id,'pilot')).session;
  assert.equal(inherited.hostId,'pilot');
  assert.equal(inherited.seats.captain,null);
  assert.equal(inherited.seats.navigation,'pilot');
  await store.assign(id,'pilot','navigation',null);
  jump(50000);
  assert.equal((await store.view(id,'pilot')).session.ship.phase,'won');
  assert.equal(store.closeScope('other'),0);
  assert.equal(store.closeScope('room'),1);
  assert.equal(store.sweep(),0);
});

test('closing a scope while authorization is pending never resurrects its lobby',async()=>{
  let allow;
  const {store}=fixture({canAccess:(_scope,actor)=>actor==='host'||new Promise(resolve=>{allow=resolve;})});
  const id=(await store.create('room','host')).session.id;
  const pending=store.join(id,'pilot');
  store.closeScope('room');
  allow(true);
  assert.deepEqual(await pending,{ok:false,code:'not-found'});
});

test('discovery only discloses an eligible channel lobby id and phase, while reconnect restores the private sequence',async()=>{
  const {store,jump}=fixture();
  assert.deepEqual(await store.discover('room','stranger'),{ok:false,code:'not-found'});
  assert.deepEqual(await store.discover('room','pilot'),{ok:true,session:null});
  const id=(await store.create('room','host')).session.id;
  assert.deepEqual(await store.discover('room','pilot'),{ok:true,session:{id,status:'lobby'}});
  await store.join(id,'pilot');
  await store.assign(id,'host','science','pilot');
  await store.start(id,'host');
  jump(1200);
  assert.equal((await store.act(id,'pilot',{type:'analyze'},7)).ok,true);
  assert.equal((await store.view(id,'pilot')).session.nextSequence,8);
  assert.equal((await store.view(id,'host')).session.nextSequence,0);
  assert.deepEqual(await store.discover('room','pilot'),{ok:true,session:{id,status:'playing'}});
});

test('admission can close while access checks are in flight without admitting a new crew',async()=>{
  let enabled=true;
  const store=createBridgeSessions({canAccess:async()=>{enabled=false;return true;}});
  assert.deepEqual(await store.create('channel','captain',()=>enabled),{ok:false,code:'draining'});
  assert.equal((await store.discover('channel','captain')).session,null);
});
