'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const {startInstance,registerUser}=require('../helpers/instance');

test('activity switches enforce both mode classes without losing existing settings', async t=>{
  const instance=await startInstance({env:{ADMIN_USERNAMES:'fixture_activities_admin',VOICE_VIDEO_ENABLED:'false'}});
  t.after(()=>instance.stop());
  const admin=await registerUser(instance,'fixture_activities_admin');
  const player=await registerUser(instance,'fixture_activities_player');
  const config='/api/admin/settings', directory='/api/voice/activities';
  const launch='/api/voice/activities/blackout/scenario/entry';
  const queue='/api/voice/relay/quick-play';
  const change=async values=>assert.equal((await admin.put(config,values)).status,200);
  assert.equal((await player.put(config,{'activities.enabled':false})).status,403);
  await change({'activities.blackoutSolo':true,'activities.relayQuickPlay':true});
  assert.equal((await player.get(launch)).status,200);
  assert.equal((await player.post(queue,{action:'status'})).status,200);
  await change({'activities.soloEnabled':false});
  assert.equal((await player.get(launch)).status,403);
  assert.equal((await player.post(queue,{action:'status'})).status,200);
  assert.equal((await player.get(directory)).data.blackoutSolo,undefined);
  await change({'activities.soloEnabled':true,'activities.multiplayerEnabled':false});
  assert.equal((await player.get(launch)).status,200);
  assert.equal((await player.post(queue,{action:'join'})).status,409);
  await change({'activities.enabled':false,'activities.multiplayerEnabled':true});
  assert.equal((await player.get(launch)).status,403);
  assert.equal((await player.post(queue,{action:'join'})).status,409);
  assert.deepEqual((await player.get(directory)).data,{sketch:false,relayPractice:false,relayVersus:false});
  await change({'activities.enabled':true});
  assert.equal((await player.get(launch)).status,200);
  assert.equal((await player.post(queue,{action:'status'})).status,200);
});
