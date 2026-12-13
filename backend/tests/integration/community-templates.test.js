'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, registerUser } = require('../helpers/instance');

test('explicit public templates include reviewed structure only, and use creates an empty private community', async (t) => {
  const instance = await startInstance({ env: { COMMUNITY_DISCOVERY_ENABLED: 'on' } });
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'templateowner');
  const visitor = await registerUser(instance, 'templatevisitor');
  const market = '/api/community-templates';
  const guest = path => fetch(instance.baseUrl + path);
  const post = (who, path, body) => who.post(path, body);
  const created = await post(owner, '/api/servers', {
    name: 'Source Name', description: 'Never copy description', isPublic: false,
  });
  assert.equal(created.status, 200);
  const src = '/api/servers/' + created.data.serverId;
  await post(visitor, '/api/servers/join/' + created.data.joinCode, {});
  const privateDraft = await owner.get(src + '/template');
  assert.equal(privateDraft.data.publicSource, false);
  assert.deepEqual(privateDraft.data.layout.channels, []);
  assert.equal((await owner.put(src + '/template', { title: 'Private draft', fingerprint: privateDraft.data.fingerprint })).status, 403);
  assert.equal((await visitor.get(src + '/template')).status, 403);
  assert.equal((await visitor.put(src + '/template', { title: 'Not mine' })).status, 403);
  assert.equal((await visitor.delete(src + '/template')).status, 403);
  await owner.patch(src, { isPublic: true, isDiscoverable: false });
  assert.deepEqual((await (await guest(market)).json()).items, []);
  const secretCategory = (await post(owner, src + '/categories', { name: 'Secret Category' })).data.id;
  const secretChannel = (await post(owner, src + '/channels', { name: 'Secret Text', categoryId: secretCategory })).data.id;
  const restrictedVoice = (await post(owner, src + '/channels', { name: 'Restricted Voice', type: 'voice' })).data.id;
  assert.equal((await owner.put(src + '/categories/' + secretCategory + '/overrides/SEND_MESSAGES', { effect: 'deny' })).status, 200);
  assert.equal((await owner.put(src + '/channels/' + restrictedVoice + '/overrides/CONNECT', { effect: 'deny' })).status, 200);
  const forum = (await post(owner, src + '/channels', { name: 'Source Forum', type: 'forum', topic: 'Private topic' })).data.id;
  await post(owner, '/api/channels/' + created.data.channelId + '/messages', { content: 'Private post' });
  await post(owner, src + '/roles', { name: 'Private Staff', permissions: ['MANAGE_SERVER'] });
  const draft = (await owner.get(src + '/template')).data;
  assert.deepEqual(draft.layout.channels.map(row => row.type).sort(), ['forum', 'text']);
  assert.ok(draft.layout.categories.length === 1);
  const body = { title: 'Event Workshop', summary: 'Reusable event layout.', fingerprint: draft.fingerprint,
    labels: { categories: ['Planning Section'], channels: draft.layout.channels.map(row => row.type === 'text' ? 'Team Chat' : 'Event Forum') } };
  // The publish confirmation must refer to the displayed layout, not a stale one.
  await owner.put(src + '/channels/' + forum + '/overrides/SEND_MESSAGES', { effect: 'deny' });
  assert.equal((await owner.put(src + '/template', body)).status, 409);
  await owner.put(src + '/channels/' + forum + '/overrides/SEND_MESSAGES', { effect: 'inherit' });
  assert.equal((await owner.put(src + '/template', { ...body, summary: 'https://example.test/secret' })).status, 400);
  assert.equal((await owner.put(src + '/template', { ...body, labels: { ...body.labels, channels: ['@owner', 'Valid'] } })).status, 400);
  const published = await owner.put(src + '/template', body);
  assert.equal(published.status, 200, JSON.stringify(published.data));
  const id = published.data.id;
  const listed = await (await guest(market + '?q=workshop')).json();
  assert.equal(listed.items.length, 1);
  assert.equal(listed.items[0].id, id);
  const download = await guest(market + '/' + id + '/download');
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /attachment;.*\.json/);
  const doc = await download.json();
  assert.deepEqual(listed.items[0].document, doc);
  assert.deepEqual(doc.layout.channels.map(row => row.name).sort(), ['Event Forum', 'Team Chat']);
  assert.deepEqual(doc.layout.categories, [{ name: 'Planning Section' }]);
  assert.deepEqual(Object.keys(doc).sort(), ['format','layout','summary','title','version']);
  for (const hidden of [created.data.serverId, created.data.joinCode, created.data.channelId, secretChannel, restrictedVoice, forum,
    'Private post', 'Private Staff', 'Private topic', 'Secret Text', 'Restricted Voice', 'Secret Category', 'Source Name', 'Never copy description']) {
    assert.ok(!JSON.stringify(listed).includes(hidden), hidden + ' leaked');
  }
  const cloned = await visitor.post(market + '/' + id + '/use', { name: 'My Fresh Event' });
  assert.equal(cloned.status, 201, JSON.stringify(cloned.data));
  assert.notEqual(cloned.data.serverId, created.data.serverId);
  const dst = '/api/servers/' + cloned.data.serverId;
  const profile = (await visitor.get(dst)).data;
  assert.equal(profile.is_public, false);
  assert.equal(profile.is_discoverable, false);
  assert.equal(profile.federated, false);
  assert.equal(profile.member_count, 1);
  assert.deepEqual((await visitor.get(dst + '/roles')).data.map(role => role.name), ['@everyone']);
  assert.deepEqual((await visitor.get(dst + '/invites')).data, []);
  const safeChannels = (await visitor.get(dst + '/channels')).data.channels;
  assert.deepEqual(safeChannels.map(row => row.name).sort(), ['Event Forum', 'Team Chat']);
  for (const row of safeChannels) {
    assert.equal(row.topic, '');
    assert.deepEqual((await visitor.get('/api/channels/' + row.id + '/messages')).data, []);
  }
  assert.equal((await owner.delete(src + '/template')).status, 200);
  assert.equal((await guest(market + '/' + id + '/download')).status, 404);
  assert.equal((await visitor.post(market + '/' + id + '/use', { name: 'After unpublish' })).status, 404);
  const republished = await owner.put(src + '/template', body);
  assert.equal(republished.status, 200);
  await owner.patch(src, { isPublic: false });
  await owner.patch(src, { isPublic: true, isDiscoverable: false });
  assert.deepEqual((await (await guest(market)).json()).items, []);
});
