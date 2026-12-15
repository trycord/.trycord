'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const {startInstance,registerUser}=require('../helpers/instance');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('two verified accounts operate different stations of one authoritative ship and drain safely',async t=>{
  const instance=await startInstance({env:{
    ADMIN_USERNAMES:'fixture_bridgehost',VOICE_VIDEO_ENABLED:'true',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:'14092',
  }});
  t.after(()=>instance.stop());
  const host=await registerUser(instance,'fixture_bridgehost');
  const helmsman=await registerUser(instance,'fixture_helmsman');
  const outsider=await registerUser(instance,'fixture_outside');
  const place=(await host.post('/api/servers',{name:'Wayfarer Crew'})).data;
  assert.ok(place.serverId);
  assert.ok((await helmsman.post('/api/servers/join/'+place.joinCode,{})).status<300);
  const channel=(await host.post('/api/servers/'+place.serverId+'/channels',{name:'Wayfarer',type:'voice'})).data;
  const entry='/api/voice/channels/'+channel.id+'/bridge';
  const config='/api/admin/settings';
  assert.equal((await host.post(entry,{action:'create'})).status,403);
  assert.equal((await host.put(config,{'activities.bridgeMultiplayer':true})).status,200);
  assert.equal((await outsider.get(entry)).status,404);
  const created=await host.post(entry,{action:'create'});
  assert.equal(created.status,200,JSON.stringify(created.data));
  const {id,viewerId:hostId}=created.data.session;
  const url='/api/voice/bridge/sessions/'+id;
  assert.deepEqual((await helmsman.get(entry)).data.session,{id,status:'lobby'});
  assert.equal((await outsider.post(url,{action:'join'})).status,404);
  const joined=await helmsman.post(url,{action:'join'});
  assert.equal(joined.status,200,JSON.stringify(joined.data));
  const helmId=joined.data.session.viewerId;
  assert.equal((await helmsman.post(url,{action:'assign',station:'captain',userId:helmId})).status,403);
  assert.equal((await host.post(url,{action:'assign',station:'navigation',userId:helmId})).status,200);
  assert.equal((await host.post(url,{action:'start'})).status,200);
  assert.equal((await helmsman.post(url,{action:'act',sequence:0,input:{type:'order',value:'intercept'}})).status,403);
  await wait(1200);
  assert.equal((await host.post(url,{action:'act',sequence:0,input:{type:'order',value:'intercept'}})).status,200);
  assert.equal((await helmsman.post(url,{action:'act',sequence:0,input:{type:'course',value:'sheltered'}})).status,200);
  await wait(120);
  assert.equal((await helmsman.post(url,{action:'act',sequence:1,input:{type:'throttle',value:.63}})).status,200);
  const together=await host.get(url);
  assert.equal(together.data.session.ship.throttle,.63);
  assert.equal(together.data.session.seats.captain,hostId);
  assert.equal((await helmsman.get(url)).data.session.nextSequence,2);
  assert.equal((await host.put(config,{'activities.bridgeMultiplayer':false})).status,200);
  assert.equal((await helmsman.get(entry)).status,403);
  assert.equal((await host.post(entry,{action:'create'})).status,403);
  assert.equal((await helmsman.get(url)).status,200);
  assert.equal((await helmsman.post(url,{action:'leave'})).status,200);
  assert.equal((await host.get(url)).data.session.seats.navigation,null);
  assert.equal((await helmsman.get(url)).status,404);
});
