'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {startInstance,registerUser} = require('../helpers/instance');

test('Bridge discovery and direct launch are gated by live admin configuration', async t => {
  const instance = await startInstance({env:{ADMIN_USERNAMES:'bridge_admin',VOICE_VIDEO_ENABLED:'false'}});
  t.after(() => instance.stop());
  const admin = await registerUser(instance,'bridge_admin');
  const player = await registerUser(instance,'bridge_player');
  const path = '/api/voice/activities/bridge/rescue/entry';
  const directory = '/api/voice/activities';
  assert.equal((await fetch(instance.baseUrl+path)).status,401);
  assert.equal((await player.get(path)).status,403);
  assert.equal((await player.get(directory)).data.bridgeSolo,undefined);
  assert.equal((await player.put('/api/admin/settings',{'activities.bridgeSolo':true})).status,403);
  assert.equal((await admin.put('/api/admin/settings',{'activities.bridgeSolo':true})).status,200);
  assert.equal((await player.get(directory)).data.bridgeSolo,true);
  const entry=await player.get(path);
  assert.deepEqual(entry.data,{activity:'bridge',mode:'rescue'});
  assert.equal(entry.headers.get('Cache-Control'),'no-store');
  assert.equal((await player.get('/api/voice/activities/bridge/multiplayer/entry')).status,404);
  assert.equal((await admin.put('/api/admin/settings',{'activities.bridgeSolo':false})).status,200);
  assert.equal((await player.get(path)).status,403);
});
