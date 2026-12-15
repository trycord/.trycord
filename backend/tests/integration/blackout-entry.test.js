'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {startInstance,registerUser} = require('../helpers/instance');

test('Blackout is off by default and enforces the typed admin switch on direct launches', async t => {
  const instance = await startInstance({env:{ADMIN_USERNAMES:'blackout_admin',VOICE_VIDEO_ENABLED:'false'}});
  t.after(() => instance.stop());
  const admin = await registerUser(instance,'blackout_admin');
  const player = await registerUser(instance,'blackout_player');
  const path = '/api/voice/activities/blackout/scenario/entry';
  const directory = '/api/voice/activities';
  assert.equal((await fetch(instance.baseUrl+path)).status,401);
  assert.equal((await player.get(path)).status,403);
  assert.equal((await player.get(directory)).data.blackoutSolo,undefined);
  assert.equal((await player.put('/api/admin/settings',{'activities.blackoutSolo':true})).status,403);
  assert.equal((await admin.put('/api/admin/settings',{'activities.blackoutSolo':true})).status,200);
  assert.equal((await player.get(directory)).data.blackoutSolo,true);
  const entry=await player.get(path);
  assert.equal(entry.status,200);
  assert.deepEqual(entry.data,{activity:'blackout',mode:'scenario'});
  assert.equal(entry.headers.get('Cache-Control'),'no-store');
  assert.equal((await player.get('/api/voice/activities/blackout/multiplayer/entry')).status,404);
  assert.equal((await admin.put('/api/admin/settings',{'activities.blackoutSolo':false})).status,200);
  assert.equal((await player.get(path)).status,403);
});
