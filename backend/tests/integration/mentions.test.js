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
  const send = await author.post(post, { content: 'Hi @ana.dev. Not `@everyone` or me@bob or https://example.test/@bob or `@bob`.' });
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

test('mass mentions respect role grants, channel and category overrides, mutes and message edits', async t => {
  const instance = await startInstance();
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'owner');
  const staff = await registerUser(instance, 'staff');
  const member = await registerUser(instance, 'member');
  const muted = await registerUser(instance, 'muted');
  const outsider = await registerUser(instance, 'outsider');
  const { data: { serverId, joinCode } } = await owner.post('/api/servers', { name: 'Mass Mention Test' });
  const server = '/api/servers/' + serverId;
  for (const actor of [staff, member, muted]) {
    assert.ok((await actor.post('/api/servers/join/' + encodeURIComponent(joinCode), {})).ok);
  }
  const category = await owner.post(server + '/categories', { name: 'Updates' });
  assert.ok(category.ok, JSON.stringify(category.data));
  const ch = await owner.post(server + '/channels', { name: 'Updates', type: 'text', categoryId: category.data.id });
  assert.ok(ch.ok, JSON.stringify(ch.data));
  const channel = server + '/channels/' + ch.data.id;
  const override = channel + '/overrides/MENTION_EVERYONE';
  const post = '/api/channels/' + ch.data.id + '/messages';
  const inbox = async (actor) => (await actor.get('/api/notifications?category=mention')).data.items;
  const send = async (actor, content = '@everyone update') => {
    const response = await actor.post(post, { content });
    assert.ok(response.ok, JSON.stringify(response.data));
    return response.data;
  };
  assert.ok((await muted.post('/api/mutes', { channelId: ch.data.id })).ok);
  assert.equal((await member.put(override, { effect: 'allow' })).status, 403);
  await send(member);
  assert.deepEqual(await inbox(owner), []);
  assert.ok((await owner.put(override, { effect: 'allow' })).ok);
  await send(member); // A channel-wide Allow is not a role grant.
  assert.deepEqual(await inbox(owner), []);
  const role = await owner.post(server + '/roles', { name: 'Announcer', permissions: ['MENTION_EVERYONE'] });
  assert.ok(role.ok, JSON.stringify(role.data));
  assert.ok((await owner.post(server + '/roles/' + role.data.id + '/assign', { userId: staff.user.id })).ok);

  const first = await send(staff, '@everyone, welcome @member');
  assert.deepEqual((await inbox(member)).map(n => n.context.messageId), [first.id]);
  assert.deepEqual((await inbox(owner)).map(n => n.context.messageId), [first.id]);
  assert.ok((await staff.post(post, { content: '@everyone in a thread', replyToId: first.id })).ok);
  assert.equal((await inbox(member)).length, 1);
  for (const actor of [muted, staff, outsider]) assert.deepEqual(await inbox(actor), []);

  const catOverride = server + '/categories/' + category.data.id + '/overrides/MENTION_EVERYONE';
  assert.ok((await owner.put(catOverride, { effect: 'deny' })).ok);
  assert.ok((await owner.put(override, { effect: 'inherit' })).ok);
  await send(staff);
  assert.equal((await inbox(member)).length, 1);
  assert.ok((await owner.put(override, { effect: 'allow' })).ok);
  const restored = await send(staff, 'Now announcing @Everyone.');
  assert.equal((await inbox(member))[0].context.messageId, restored.id);
  assert.ok((await owner.put(override, { effect: 'deny' })).ok);
  await send(staff);
  const original = await send(staff, '`@everyone` and https://example.test/@everyone');
  assert.ok((await staff.patch(post + '/' + original.id, { content: '@everyone edited' })).ok);
  assert.equal((await inbox(member)).length, 2);
});

test('instance admins can disable mass mentions without disabling personal mentions', async t => {
  const instance = await startInstance({ env: { TRYCORD_MENTION_EVERYONE_ENABLED: 'off' } });
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'owner');
  const recipient = await registerUser(instance, 'recipient');
  const other = await registerUser(instance, 'other');
  const { data: { serverId, joinCode } } = await owner.post('/api/servers', { name: 'No mass pings' });
  for (const actor of [recipient, other]) assert.ok((await actor.post('/api/servers/join/' + joinCode, {})).ok);
  const channel = await owner.post('/api/servers/' + serverId + '/channels', { name: 'Chat', type: 'text' });
  assert.ok(channel.ok);
  const sent = await owner.post('/api/channels/' + channel.data.id + '/messages', { content: '@everyone and @recipient' });
  assert.ok(sent.ok);
  assert.equal((await recipient.get('/api/notifications?category=mention')).data.items.length, 1);
  assert.equal((await other.get('/api/notifications?category=mention')).data.items.length, 0);
});
