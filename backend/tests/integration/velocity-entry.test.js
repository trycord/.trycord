'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {startInstance,registerUser} = require('../helpers/instance');

test('Velocity is off by default and enforces the typed admin switch on direct launches', async t => {
  const instance = await startInstance({env:{ADMIN_USERNAMES:'velocity_admin',VOICE_VIDEO_ENABLED:'false'}});
  t.after(() => instance.stop());
  const admin = await registerUser(instance,'velocity_admin');
  const player = await registerUser(instance,'velocity_player');
  const path = '/api/voice/activities/velocity/race/entry';
  const directory = '/api/voice/activities';
  assert.equal((await fetch(instance.baseUrl+path)).status,401);
  assert.equal((await player.get(path)).status,403);
  assert.equal((await player.get(directory)).data.velocitySolo,undefined);
  assert.equal((await player.put('/api/admin/settings',{'activities.velocitySolo':true})).status,403);
  assert.equal((await admin.put('/api/admin/settings',{'activities.velocitySolo':true})).status,200);
  assert.equal((await player.get(directory)).data.velocitySolo,true);
  const entry=await player.get(path);
  assert.equal(entry.status,200);
  assert.deepEqual(entry.data,{activity:'velocity',mode:'race'});
  assert.equal(entry.headers.get('Cache-Control'),'no-store');
  assert.equal((await player.get('/api/voice/activities/velocity/multiplayer/entry')).status,404);
  assert.equal((await admin.put('/api/admin/settings',{'activities.velocitySolo':false})).status,200);
  assert.equal((await player.get(path)).status,403);
});
