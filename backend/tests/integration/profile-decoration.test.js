'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, registerUser } = require('../helpers/instance');

test('decoration is opt-in, validated, exported and subject to existing profile visibility', async t => {
  const instance = await startInstance();
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'decoration_owner');
  const viewer = await registerUser(instance, 'decoration_viewer');
  const community = (await viewer.post('/api/servers', { name: 'Decoration fixture' })).data;
  await owner.post('/api/servers/join/' + community.joinCode, {});
  const global = '/api/users/' + owner.user.id;
  const scoped = '/api/servers/' + community.serverId + '/members/' + owner.user.id + '/profile';
  assert.equal((await viewer.get(global)).data.decoration, null);
  assert.equal((await owner.patch('/api/users/me', { decoration: 'https://example.invalid' })).status, 400);
  const updated = await owner.patch('/api/users/me', { decoration: 'ember' });
  assert.equal(updated.data.decoration, 'ember');
  assert.deepEqual(updated.data.earnedBadges, []);
  assert.equal((await viewer.get(global)).data.decoration, 'ember');
  assert.equal((await viewer.get(scoped)).data.global.decoration, 'ember');
  assert.equal((await owner.get('/api/me/export')).data.data.account.profile_decoration, 'ember');
  await owner.patch('/api/me/privacy', { profileVisibility: 'nobody' });
  assert.equal((await viewer.get(scoped)).data.global, null);
  assert.notEqual((await viewer.get(global)).status, 200);
  assert.equal((await owner.patch('/api/users/me', { decoration: null })).data.decoration, null);
});
