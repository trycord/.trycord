'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { startInstance, registerUser } = require('../helpers/instance');

async function communityWithVoice(owner, name) {
  const community = await owner.post('/api/servers', { name });
  assert.equal(community.status, 200);
  const channel = await owner.post('/api/servers/' + community.data.serverId + '/channels', { name: 'Voice', type: 'voice' });
  assert.ok(channel.data.id, JSON.stringify(channel.data));
  return { community, channel: channel.data.id };
}

test('voice sketches are opt-in, scoped to the current voice seat, and discarded when everyone leaves', async t => {
  const instance = await startInstance({ env: {
    VOICE_VIDEO_ENABLED: 'true', VOICE_VIDEO_PROVIDER: 'mesh', TRYCORD_TURN_PORT: '14027', TRYCORD_SKETCH_ENABLED: 'true',
  } });
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'sketch_owner');
  const peer = await registerUser(instance, 'sketch_peer');
  const guest = await registerUser(instance, 'sketch_guest');
  const { community, channel } = await communityWithVoice(owner, 'Sketch Lab');
  await peer.post('/api/servers/join/' + community.data.joinCode, {});
  const voice = '/api/voice/channels/' + channel;
  const sketch = voice + '/sketch';
  assert.equal((await owner.get(sketch)).status, 403);
  assert.equal((await guest.post(sketch + '/join', {})).status, 403);
  assert.equal((await owner.post(voice + '/mesh-join', {})).status, 201);
  assert.equal((await peer.post(voice + '/mesh-join', {})).status, 201);
  assert.deepEqual((await owner.get(sketch)).data, { enabled: true });

  const alice = (await owner.post(sketch + '/join', {})).data;
  assert.ok(alice.lease);
  const line = { id: randomUUID(), color: 'ember', wide: false, points: [[30, 40], [600, 700]] };
  assert.equal((await peer.post(sketch + '/sync', { lease: alice.lease })).status, 404);
  assert.equal((await guest.post(sketch + '/sync', { lease: alice.lease })).status, 403);
  assert.equal((await owner.post(sketch + '/sync', { lease: alice.lease, stroke: { ...line, points: [[1001, 0]] } })).status, 400);
  const sent = await owner.post(sketch + '/sync', { lease: alice.lease, stroke: line });
  assert.equal(sent.status, 200);
  assert.deepEqual(sent.data.strokes, [line]);
  assert.equal(sent.data.canUndo, true);

  const bob = (await peer.post(sketch + '/join', {})).data;
  assert.deepEqual(bob.strokes, [line]);
  assert.notEqual(bob.lease, alice.lease);
  assert.deepEqual((await peer.post(sketch + '/sync', { lease: bob.lease, version: bob.version })).data,
    { version: bob.version, count: 2, canUndo: false });
  await peer.post(sketch + '/sync', { lease: bob.lease, undo: true });
  assert.deepEqual((await owner.post(sketch + '/sync', { lease: alice.lease })).data.strokes, [line]);
  await owner.post(sketch + '/sync', { lease: alice.lease, stroke: line });
  assert.deepEqual((await peer.post(sketch + '/sync', { lease: bob.lease })).data.strokes, [line]);
  assert.deepEqual((await owner.post(sketch + '/sync', { lease: alice.lease, undo: true })).data.strokes, []);

  await instance.db.run('UPDATE server_members SET timeout_expires_at = ? WHERE server_id = ? AND user_id = ?',
    [new Date(Date.now() + 60000).toISOString(), community.data.serverId, peer.user.id]);
  assert.equal((await peer.post(sketch + '/sync', { lease: bob.lease, stroke: { ...line, id: randomUUID() } })).status, 403);

  await owner.post(sketch + '/sync', { lease: alice.lease, stroke: { ...line, id: randomUUID() } });
  assert.equal((await owner.post(voice + '/mesh-leave', {})).status, 200);
  assert.equal((await owner.post(sketch + '/sync', { lease: alice.lease })).status, 403);
  assert.equal((await peer.post(sketch + '/leave', { lease: bob.lease })).status, 204);
  const fresh = await peer.post(sketch + '/join', {});
  assert.notEqual(fresh.data.lease, bob.lease);
  assert.deepEqual(fresh.data.strokes, []);
  const originalNow = Date.now;
  Date.now = () => originalNow() + 26_000;
  try {
    assert.equal((await peer.post(sketch + '/sync', { lease: fresh.data.lease })).status, 404);
    const rejoined = await peer.post(sketch + '/join', {});
    assert.notEqual(rejoined.data.lease, fresh.data.lease);
    assert.deepEqual(rejoined.data.strokes, []);
  } finally { Date.now = originalNow; }
});

test('the client can detect when sketching is disabled by the instance', async t => {
  const instance = await startInstance({ env: { TRYCORD_SKETCH_ENABLED: 'off' } });
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'sketch_disabled');
  assert.deepEqual((await owner.get('/api/voice/channels/unused/sketch')).data, { enabled: false });
  assert.equal((await owner.post('/api/voice/channels/unused/sketch/join', {})).status, 403);
});

test('instance admins configure live activities independently with persisted typed settings', async t => {
  const instance = await startInstance({ env: {
    ADMIN_USERNAMES: 'activity_operator',
    VOICE_VIDEO_ENABLED: 'true', VOICE_VIDEO_PROVIDER: 'mesh', TRYCORD_TURN_PORT: '14028',
    TRYCORD_SKETCH_ENABLED: 'true',
  } });
  t.after(() => instance.stop());
  const staff = await registerUser(instance, 'activity_operator');
  const viewer = await registerUser(instance, 'activity_viewer');
  const flags = '/api/voice/activities';
  assert.equal((await fetch(instance.baseUrl + flags)).status, 401);
  const caps = async () => {
    const response = await viewer.get(flags);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    return response.data;
  };
  const config = '/api/admin/settings';
  assert.deepEqual(await caps(), { sketch: true, relayPractice: false, relayVersus: false });
  assert.deepEqual((await viewer.get('/api/voice/capabilities')).data.activities, await caps());
  assert.equal((await viewer.put(config, { 'activities.relayPractice': true })).status, 403);
  const updated = await staff.put(config, { 'activities.sketch': false, 'activities.relayPractice': true });
  assert.equal(updated.status, 200, JSON.stringify(updated.data));
  const read = await staff.get(config);
  const options = read.data.categories.find(category => category.id === 'activities').settings;
  const byKey = new Map(options.map(row => [row.key, row.value]));
  for (const [key, value] of [
    ['activities.sketch', false], ['activities.relayPractice', true],
    ['activities.relayVersus', false], ['activities.relayMaxTeamSize', 2],
  ]) assert.equal(byKey.get(key), value, key);
  assert.deepEqual(await caps(), { sketch: false, relayPractice: true, relayVersus: false });
  const persisted = await instance.db.get('SELECT value FROM instance_settings WHERE `key` = ?', ['activities.relayPractice']);
  assert.equal(JSON.parse(persisted.value), true);
  assert.deepEqual((await viewer.get('/api/voice/channels/missing/sketch')).data, { enabled: false });
  assert.equal((await staff.put(config, { 'activities.relayPractice': 'not-a-boolean' })).status, 400);
  assert.deepEqual(await caps(), { sketch: false, relayPractice: true, relayVersus: false });
});
