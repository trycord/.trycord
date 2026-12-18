'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startFederatedInstance, discoveryOf, startCapturePeer, registerUser, waitFor } = require('./helpers');

test('public is not federated by default; enabling is explicit, history stays private and withdrawal stops queued delivery', async (t) => {
  const instance = await startFederatedInstance('opt-in-home', {}, { jobs: false });
  const peer = await startCapturePeer('opt-in-peer');
  t.after(async () => { await peer.stop(); await instance.stop(); });
  const { db, continuum, feed } = instance.modules;
  const owner = await registerUser(instance, 'operator');
  const visitor = await registerUser(instance, 'visitor');
  const created = await owner.post('/api/servers', { name: 'Local by default', isPublic: true });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const { serverId, channelId } = created.data;
  const route = '/api/servers/' + serverId;
  const post = (content) => owner.post('/api/channels/' + channelId + '/messages', { content });
  const state = () => owner.get(route).then(r => r.data);
  const discovered = () => discoveryOf(instance).then(d => d.communities.some(c => c.id === serverId));
  const eventsFor = (id) => db.all("SELECT * FROM continuum_events WHERE kind = 'message.posted' AND payload LIKE ?", ['%' + id + '%']);

  assert.equal((await state()).federated, false);
  assert.equal(await discovered(), false);
  assert.ok(!(await visitor.patch(route, { federated: true })).ok);
  assert.ok(!(await owner.patch(route, { federated: 'true' })).ok);
  const local = await post('local only, never backfill');
  assert.equal(local.status, 200, JSON.stringify(local.data));
  assert.equal((await owner.patch(route, { federated: true })).status, 200);
  assert.equal((await state()).federated, true);
  assert.equal(await discovered(), true);
  await feed.run(continuum.publishEvent);
  assert.deepEqual(await eventsFor(local.data.id), []);

  const added = await owner.post('/api/continuum/instances', {
    id: peer.instanceId, name: 'capture', origin: peer.origin, public_key: peer.publicKey,
  });
  assert.equal(added.status, 201, JSON.stringify(added.data));
  assert.ok((await owner.patch('/api/continuum/instances/' + peer.instanceId + '/trust', { trust_status: 'trusted' })).ok);

  const first = await post('an opted-in message');
  assert.equal(first.status, 200, JSON.stringify(first.data));
  const [delivered] = await eventsFor(first.data.id);
  assert.ok(delivered);
  await waitFor(async () => {
    const pending = await db.all("SELECT id FROM continuum_events WHERE status = 'pending' ORDER BY created_at ASC");
    for (const event of pending) await continuum.deliverEvent({ eventId: event.id });
    return peer.envelopes().some(e => e.id === delivered.id);
  }, { message: 'the opted-in message to reach the peer' });

  const second = await post('queued, then withdrawn');
  assert.equal(second.status, 200, JSON.stringify(second.data));
  const [queued] = await eventsFor(second.data.id);
  assert.ok(queued);
  assert.ok((await owner.patch(route, { federated: false })).ok);
  assert.equal((await state()).is_public, true, 'withdrawal is independent from visibility');
  assert.equal(await discovered(), false);
  await continuum.deliverEvent({ eventId: queued.id });
  assert.equal((await continuum.getEvent(queued.id)).status, 'failed');
  assert.ok(!peer.envelopes().some(e => e.id === queued.id));

  assert.ok((await owner.patch(route, { isPublic: false })).ok);
  assert.ok(!(await owner.patch(route, { federated: true })).ok);
  assert.ok((await owner.patch(route, { isPublic: true })).ok);
  assert.equal((await state()).federated, false);
  assert.equal(await discovered(), false);
});
