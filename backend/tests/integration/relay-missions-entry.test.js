const assert=require('node:assert/strict');
const test=require('node:test');
const {startInstance,registerUser}=require('../helpers/instance');

test('Relay standalone missions require authentication, opt-in and both master switches, not voice media',async t=>{
  const instance=await startInstance({env:{ADMIN_USERNAMES:'fixture_relay_mission',VOICE_VIDEO_ENABLED:'false'}});
  t.after(()=>instance.stop());
  const admin=await registerUser(instance,'fixture_relay_mission');
  const player=await registerUser(instance,'fixture_mission_player');
  const path='/api/voice/activities/relay/signal-recovery/entry',config='/api/admin/settings';
  assert.equal((await fetch(instance.baseUrl+path)).status,401);
  assert.equal((await player.get(path)).status,403);
  assert.equal((await player.put(config,{'activities.relayMissions':true})).status,403);
  const settings=await admin.get(config);
  const toggle=settings.data.categories.find(category=>category.id==='activities').settings.find(setting=>setting.key==='activities.relayMissions');
  assert.equal(toggle.activitySwitch,'mode');
  assert.deepEqual(toggle.activityGroup, { id: 'relay', name: 'Relay' });
  assert.equal(toggle.value,false);
  assert.equal((await admin.put(config,{'activities.relayMissions':true})).status,200);
  const entry=await player.get(path);
  assert.deepEqual(entry.data,{activity:'relay',mode:'signal-recovery'});
  assert.equal(entry.headers.get('Cache-Control'),'no-store');
  assert.equal((await player.get('/api/voice/activities')).data.relayMissions,true);
  assert.equal((await admin.put(config,{'activities.relayEnabled':false})).status,200);
  assert.equal((await player.get(path)).status,403);
  assert.equal((await admin.put(config,{'activities.relayEnabled':true,'activities.soloEnabled':false})).status,200);
  assert.equal((await player.get(path)).status,403);
});
