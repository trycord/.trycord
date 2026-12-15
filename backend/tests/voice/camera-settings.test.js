'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {startInstance,registerUser}=require('../helpers/instance');

test('mesh cameras are opt-in, controlled in voice admin, and rejected when disabled', async t=>{
  const instance=await startInstance({env:{
    ADMIN_USERNAMES:'fixture_camera_owner',VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:'14958',
  }});
  t.after(()=>instance.stop());
  const owner=await registerUser(instance,'fixture_camera_owner');
  const capabilities=async()=> (await owner.get('/api/voice/capabilities')).data.features.voiceVideo;
  assert.equal((await capabilities()).camera,false);
  const admin=(await owner.get('/api/admin/voice/settings')).data;
  assert.ok(admin.settings.some(entry=>entry.key==='voice.camera'));
  const server=(await owner.post('/api/servers',{name:'Camera settings'})).data;
  const room=(await owner.post('/api/servers/'+server.serverId+'/channels',{name:'studio',type:'voice'})).data;
  const signal='/api/voice/channels/'+room.id+'/mesh-signal';
  const tagged={to:'another-user',kind:'offer',payload:{cameraStreamId:'stream-123'}};
  assert.equal((await owner.post(signal,tagged)).status,403);
  const saved=await owner.put('/api/admin/voice/settings',{'voice.camera':true});
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  assert.equal((await capabilities()).camera,true);
  assert.equal((await owner.post(signal,{...tagged,payload:{cameraStreamId:'invalid id'}})).status,400);
  assert.equal((await owner.post(signal,tagged)).status,404,'enabled cameras still require both participants in the same live mesh');
});
