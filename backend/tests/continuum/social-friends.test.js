'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const sqlite = require('better-sqlite3');
const { discoveryOf, peerInstances, registerUser } = require('./helpers');
const { apiClient } = require('../helpers/instance');

const base = '/api/continuum/social';
async function expectStatus(pending, status) {
  const response = await pending;
  assert.equal(response.status, status, JSON.stringify(response.data));
  return response.data;
}

async function expectError(pending, status, code) {
  const { error } = await expectStatus(pending, status);
  assert.equal(error?.code, code);
  assert.ok(error.message);
}

async function instance(t, id) {
  const child = fork(path.join(__dirname, 'social-instance.cjs'), [id], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const exit = once(child, 'exit');
  t.after(async () => {
    if (child.connected) child.send('stop');
    const timer = setTimeout(() => child.kill('SIGTERM'), 5000);
    try { await exit; } finally { clearTimeout(timer); }
  });
  return Promise.race([
    once(child, 'message').then(([value]) => value),
    exit.then(([code]) => { throw new Error('Trycord instance exited: ' + code); }),
  ]);
}
function persistedState(peer, id) {
  const db = new sqlite(path.join(peer.dir, 'instance.db'), { readonly: true });
  try { return db.prepare('SELECT state FROM continuum_social_friends WHERE id = ?').get(id)?.state; }
  finally { db.close(); }
}

test('two instances persist an explicit consent-bound request, acceptance and removal', async t => {
  const a = await instance(t, 'friends-a');
  const adminA = await registerUser(a, 'operator');
  const alice = await registerUser(a, 'alice');
  const other = await registerUser(a, 'other');
  const b = await instance(t, 'friends-b');
  const adminB = await registerUser(b, 'operator');
  const bob = await registerUser(b, 'bob');
  const remote = { instanceId: 'friends-b', userId: bob.user.id };

  await peerInstances(a, b, adminA, adminB);
  assert.equal((await discoveryOf(a)).protocol_version, '1.2');
  await expectError(alice.get(base + '/me'), 403, 'FEATURE_DISABLED');
  await expectStatus(adminA.put('/api/admin/settings', {'continuum.crossInstanceFriends': true, __confirm: true}), 200);

  const discovery = await discoveryOf(a);
  assert.equal(discovery.protocol_version, '1.3');
  assert.ok(discovery.capabilities.includes('cross_instance_friends'));
  assert.ok(!discovery.capabilities.includes('cross_instance_dms'));
  assert.equal(discovery.communities.length, 0);
  assert.deepEqual(await expectStatus(alice.get(base + '/me'), 200), { enabled: false, address: null });
  await expectError(alice.put(base + '/me', { enabled: 'true' }), 400, 'VALIDATION_ERROR');
  assert.deepEqual(await expectStatus(alice.get(base + '/me'), 200), { enabled: false, address: null });
  await expectStatus(alice.post(base + '/friends', remote), 403);
  const own = await expectStatus(alice.put(base + '/me', { enabled: true }), 200);
  assert.deepEqual(own.address, { instanceId: 'friends-a', userId: alice.user.id });
  await expectStatus(alice.post(base + '/friends', remote), 403); // Old protocol.
  await expectStatus(adminB.put('/api/admin/settings', {'continuum.crossInstanceFriends': true, __confirm: true}), 200);
  await expectStatus(alice.post(base + '/friends', remote), 403); // No recipient opt-in.
  await expectStatus(bob.put(base + '/me', { enabled: true }), 200);
  await expectStatus(bob.patch('/api/me/privacy', { friendRequests: 'nobody' }), 200);
  await expectError(alice.post(base + '/friends', remote), 403, 'PERMISSION_DENIED');
  assert.deepEqual(await expectStatus(bob.get(base + '/friends'), 200), []);
  await expectStatus(bob.patch('/api/me/privacy', { friendRequests: 'anyone' }), 200);
  await expectStatus(other.put(base + '/me', { enabled: true }), 200);

  const pending = await expectStatus(alice.post(base + '/friends', remote), 201);
  assert.equal(pending.state, 'pending');
  assert.equal(pending.delivery, 'confirmed');
  assert.equal((await expectStatus(alice.post(base + '/friends', remote), 201)).id, pending.id);
  const incoming = await expectStatus(bob.get(base + '/friends'), 200);
  assert.deepEqual(incoming, [{ id: pending.id, state: 'pending', delivery: 'confirmed', direction: 'incoming', peer: own.address }]);
  assert.deepEqual(await expectStatus(other.get(base + '/friends'), 200), []);
  await expectStatus(other.post(base + '/friends/' + pending.id + '/accept'), 404);
  await expectStatus(alice.post(base + '/friends/' + pending.id + '/accept'), 409);
  await expectError(apiClient(b.baseUrl).get(base + '/friends'), 401, 'AUTH_REQUIRED');

  const accepted = await expectStatus(bob.post(base + '/friends/' + pending.id + '/accept'), 200);
  assert.equal(accepted.state, 'accepted');
  assert.equal((await expectStatus(alice.get(base + '/friends'), 200))[0].state, 'accepted');
  await expectStatus(bob.put(base + '/me', { enabled: false }), 200);
  await expectStatus(bob.get(base + '/friends'), 403);
  await expectStatus(bob.put(base + '/me', { enabled: true }), 200);
  await expectStatus(alice.post(base + '/friends/' + pending.id + '/remove'), 200);
  assert.equal((await expectStatus(bob.get(base + '/friends'), 200))[0].state, 'removed');
  assert.equal((await expectStatus(alice.get(base + '/friends'), 200))[0].state, 'removed');
  await expectStatus(bob.post(base + '/friends/' + pending.id + '/accept'), 409);
  await expectError(alice.post(base + '/friends', remote), 409, 'CONFLICT');
  assert.deepEqual(await expectStatus(alice.get('/api/friends'), 200), []);
  assert.equal(persistedState(a, pending.id), 'removed');
  assert.equal(persistedState(b, pending.id), 'removed');
});
