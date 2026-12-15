'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, registerUser } = require('../helpers/instance');

test('sidebar activity is scoped to the reader, reflects genuine mentions, and respects cursors and mutes', async t => {
  const instance = await startInstance();
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'cue_owner');
  const reader = await registerUser(instance, 'cue_reader');
  const outsider = await registerUser(instance, 'cue_outsider');
  const { data: place } = await owner.post('/api/servers', { name: 'Channel Signal Practice' });
  assert.equal((await reader.post('/api/servers/join/' + place.joinCode, {})).status, 200);
  const channelId = place.channelId;
  const activity = '/api/servers/' + place.serverId + '/channels/activity';
  const chat = '/api/channels/' + channelId + '/messages';
  async function send(content) {
    const out = await owner.post(chat, { content });
    assert.equal(out.status, 200, JSON.stringify(out.data));
    return out.data.created_at;
  }
  async function counts() {
    const out = await reader.get(activity);
    assert.equal(out.status, 200, JSON.stringify(out.data));
    assert.match(out.headers.get('Cache-Control'), /no-store/);
    const rail = await reader.get('/api/servers/activity');
    assert.equal(rail.status, 200);
    assert.match(rail.headers.get('Cache-Control'), /no-store/);
    assert.deepEqual(rail.data.servers, out.data.channels.map(({ unread, mentions }) => ({ serverId: place.serverId, unread, mentions })));
    return out.data.channels;
  }

  assert.equal((await outsider.get(activity)).status, 403);
  assert.deepEqual(await counts(), []);
  await send('New message without a mention.');
  assert.deepEqual((await outsider.get('/api/servers/activity')).data.servers, []);
  assert.deepEqual((await owner.get('/api/servers/activity')).data.servers, []);
  assert.deepEqual(await counts(), [{ channelId, unread: true, mentions: 0 }]);
  await send('@cue_reader first mention');
  const latest = await send('@cue_reader second mention');
  assert.deepEqual(await counts(), [{ channelId, unread: true, mentions: 2 }]);
  assert.deepEqual((await owner.get(activity)).data.channels, []);
  assert.equal((await reader.post('/api/search/read-cursor', { channelId, readAt: latest })).status, 200);
  assert.deepEqual(await counts(), []);

  await new Promise(resolve => setTimeout(resolve, 10));
  await send('@cue_reader fresh mention');
  assert.deepEqual(await counts(), [{ channelId, unread: true, mentions: 1 }]);
  assert.equal((await reader.post('/api/notifications/read-all', {})).status, 200);
  assert.deepEqual(await counts(), [{ channelId, unread: true, mentions: 0 }]);
  assert.equal((await reader.post('/api/mutes', { channelId })).status, 200);
  await send('@cue_reader muted mention');
  assert.deepEqual(await counts(), []);
  assert.equal((await reader.delete('/api/mutes/' + channelId)).status, 200);
  assert.deepEqual(await counts(), [{ channelId, unread: true, mentions: 0 }]);
});
