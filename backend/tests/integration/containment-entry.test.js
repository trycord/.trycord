'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {startInstance,registerUser} = require('../helpers/instance');

test('Containment is off by default and enforces the typed admin switch on direct launches', async t => {
  const instance = await startInstance({env:{ADMIN_USERNAMES:'containment_admin',VOICE_VIDEO_ENABLED:'false'}});
  t.after(() => instance.stop());
  const admin = await registerUser(instance,'containment_admin');
  const player = await registerUser(instance,'containment_player');
  const path = '/api/voice/activities/containment/scenario/entry';
  const directory = '/api/voice/activities';
  assert.equal((await fetch(instance.baseUrl+path)).status,401);
  assert.equal((await player.get(path)).status,403);
  assert.equal((await player.get(directory)).data.containmentSolo,undefined);
  assert.equal((await player.put('/api/admin/settings',{'activities.containmentSolo':true})).status,403);
  assert.equal((await admin.put('/api/admin/settings',{'activities.containmentSolo':true})).status,200);
  assert.equal((await player.get(directory)).data.containmentSolo,true);
  const entry=await player.get(path);
  assert.equal(entry.status,200);
  assert.deepEqual(entry.data,{activity:'containment',mode:'scenario'});
  assert.equal(entry.headers.get('Cache-Control'),'no-store');
  assert.equal((await player.get('/api/voice/activities/containment/multiplayer/entry')).status,404);
  assert.equal((await admin.put('/api/admin/settings',{'activities.containmentSolo':false})).status,200);
  assert.equal((await player.get(path)).status,403);
});
