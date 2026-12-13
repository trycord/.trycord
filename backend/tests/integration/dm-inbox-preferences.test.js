'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, registerUser } = require('../helpers/instance');

test('DM inbox preferences are private, persist, and never hide messages', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());
  const ada = await registerUser(instance, 'dm_ada');
  const grace = await registerUser(instance, 'dm_grace');
  const alan = await registerUser(instance, 'dm_alan');

  const open = async (target) => {
    const reply = await ada.post('/api/dms', { userId: target.user.id });
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    return reply.data.id;
  };
  const id = await open(grace);
  const recent = await open(alan);
  const route = '/api/dms/' + id;
  const recentMessage = await alan.post('/api/dms/' + recent + '/messages', { content: 'Newer conversation' });
  assert.equal(recentMessage.status, 200);
  assert.deepEqual((await ada.get('/api/dms')).data.map(chat => chat.pinned), [false, false]);

  const pin = await ada.patch(route + '/preferences', { pinned: true });
  assert.equal(pin.status, 200);
  assert.deepEqual(pin.data, { pinned: true, muted: false });
  assert.deepEqual((await ada.get('/api/dms')).data.map(chat => chat.id), [id, recent]);

  const mute = await ada.patch(route + '/preferences', { muted: true });
  assert.equal(mute.status, 200);
  assert.deepEqual(mute.data, { pinned: true, muted: true });
  const adaState = (await ada.get(route)).data;
  assert.equal(adaState.pinned, true);
  assert.equal(adaState.muted, true);
  const graceState = (await grace.get(route)).data;
  assert.equal(graceState.pinned, false);
  assert.equal(graceState.muted, false);
  assert.equal(graceState.members.some(member => 'muted' in member || 'pinned' in member), false);

  const unauthorized = await alan.patch(route + '/preferences', { pinned: true, muted: false });
  assert.equal(unauthorized.status, 404);
  assert.equal((await alan.patch('/api/dms/no-such-dm/preferences', { pinned: true })).status, unauthorized.status);
  assert.equal((await ada.patch(route + '/preferences', { muted: 'false' })).status, 400);
  assert.equal((await ada.patch(route + '/preferences', { userId: grace.user.id, muted: false })).status, 400);

  const anchor = (await ada.post(route + '/messages', { content: 'First post from Ada' })).data;
  const reply = await grace.post(route + '/messages', { content: 'A muted reply', replyToId: anchor.id });
  assert.equal(reply.status, 200, JSON.stringify(reply.data));
  const history = (await ada.get(route + '/messages')).data;
  assert.ok(history.some(message => message.id === reply.data.id));
  const inbox = (await ada.get('/api/dms')).data.find(chat => chat.id === id);
  assert.ok(inbox.unreadCount > 0);
  assert.equal(inbox.muted, true);
  const mutedNotices = await instance.db.all(
    'SELECT type, reference_id FROM notifications WHERE user_id = ? AND actor_id = ?',
    [ada.user.id, grace.user.id]
  );
  assert.equal(mutedNotices.some(row => row.reference_id === id || row.reference_id === reply.data.id), false);

  assert.deepEqual((await ada.patch(route + '/preferences', { muted: false, pinned: false })).data,
    { muted: false, pinned: false });
  const after = await grace.post(route + '/messages', { content: 'An unmuted reply', replyToId: anchor.id });
  assert.equal(after.status, 200);
  const notices = await instance.db.all('SELECT type, reference_id FROM notifications WHERE user_id = ? AND actor_id = ?',
    [ada.user.id, grace.user.id]);
  assert.ok(notices.some(row => row.type === 'dm' && row.reference_id === id));
  assert.ok(notices.some(row => row.type === 'reply' && row.reference_id === after.data.id));
});

test('the inbox carries a group’s real uploaded avatar for its members', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'dm_group_owner');
  const member = await registerUser(instance, 'dm_group_member');
  const group = await owner.post('/api/dms/groups', { name: 'Group inbox', userIds: [member.user.id] });
  assert.equal(group.status, 201, JSON.stringify(group.data));
  const id = group.data.id;
  const form = new FormData();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64');
  form.append('file', new Blob([png], { type: 'image/png' }), 'group.png');
  const saved = await owner.post('/api/dms/' + id + '/avatar', form);
  assert.equal(saved.status, 201, JSON.stringify(saved.data));
  const row = (await member.get('/api/dms')).data.find(chat => chat.id === id);
  const detail = (await member.get('/api/dms/' + id)).data;
  assert.ok(row.isGroup && row.avatarUrl);
  assert.equal(row.avatarUrl, detail.avatarUrl);
});
