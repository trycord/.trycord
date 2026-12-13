'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, registerUser } = require('../helpers/instance');

test('channel mentions reach the filtered inbox without pinging emails, pasted URLs or code', async t => {
  const instance = await startInstance();
  t.after(() => instance.stop());
  const author = await registerUser(instance, 'author');
  const recipient = await registerUser(instance, 'ana.dev');
  const spare = await registerUser(instance, 'bob');
  const created = await author.post('/api/servers', { name: 'Mention Test' });
  assert.equal(created.status, 200);
  const { serverId, joinCode } = created.data;
  for (const actor of [recipient, spare]) {
    const joined = await actor.post('/api/servers/join/' + encodeURIComponent(joinCode), {});
    assert.ok(joined.ok);
  }
  const made = await author.post('/api/servers/' + serverId + '/channels', { name: 'Mentions', type: 'text' });
  assert.ok(made.ok);
  const channelId = made.data.id;
  const post = '/api/channels/' + channelId + '/messages';
  const send = await author.post(post, { content: 'Hi @ana.dev. Not @everyone or me@bob or https://example.test/@bob or `@bob`.' });
  assert.ok(send.ok, JSON.stringify(send.data));
  const recipientInbox = await recipient.get('/api/notifications?category=mention');
  assert.equal(recipientInbox.status, 200);
  assert.equal(recipientInbox.data.items.length, 1);
  const [notice] = recipientInbox.data.items;
  assert.equal(notice.type, 'mention');
  assert.equal(notice.context.messageId, send.data.id);
  assert.equal(notice.context.channelId, channelId);
  assert.equal(notice.context.serverId, serverId);
  const spareInbox = await spare.get('/api/notifications?category=mention');
  assert.deepEqual(spareInbox.data.items, []);
  const thread = await recipient.get(post + '/' + notice.context.messageId + '/thread');
  assert.equal(thread.status, 200);
  assert.equal(thread.data.root.id, send.data.id);
});
