'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {startInstance,registerUser} = require('../helpers/instance');

test('Andromeda is off by default and enforces the typed admin switch on direct launches', async t => {
  const instance = await startInstance({env:{ADMIN_USERNAMES:'andromeda_admin',VOICE_VIDEO_ENABLED:'false'}});
  t.after(() => instance.stop());
  const admin = await registerUser(instance,'andromeda_admin');
  const player = await registerUser(instance,'andromeda_player');
  const path = '/api/voice/activities/andromeda/campaign/entry';
  const directory = '/api/voice/activities';
  assert.equal((await fetch(instance.baseUrl+path)).status,401);
  assert.equal((await player.get(path)).status,403);
  assert.equal((await player.get(directory)).data.andromedaSolo,undefined);
  assert.equal((await player.put('/api/admin/settings',{'activities.andromedaSolo':true})).status,403);
  assert.equal((await admin.put('/api/admin/settings',{'activities.andromedaSolo':true})).status,200);
  assert.equal((await player.get(directory)).data.andromedaSolo,true);
  const entry=await player.get(path);
  assert.equal(entry.status,200);
  assert.deepEqual(entry.data,{activity:'andromeda',mode:'campaign'});
  assert.equal(entry.headers.get('Cache-Control'),'no-store');
  assert.equal((await player.get('/api/voice/activities/andromeda/multiplayer/entry')).status,404);
  assert.equal((await admin.put('/api/admin/settings',{'activities.andromedaSolo':false})).status,200);
  assert.equal((await player.get(path)).status,403);
});
