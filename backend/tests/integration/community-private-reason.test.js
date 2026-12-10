'use strict';

// Reason for enforcement: not capped; sent privately to the punished member;
// still required; never in the reason-free public notice.

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, registerUser } = require('../helpers/instance');

async function createCommunity(owner, name) {
  const res = await owner.post('/api/servers', { name, description: name });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data;
}
async function invite(owner, communityId, user) {
  const inv = await owner.post('/api/servers/' + communityId + '/invites', { maxUses: 5 });
  const joined = await user.post('/api/invites/' + inv.data.code + '/join', {});
  assert.equal(joined.status, 200, JSON.stringify(joined.data));
}

test('moderation reason', async (t) => {
  const instance = await startInstance({ env: { ADMIN_USERNAMES: 'admin' } });
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'owner');
  const member = await registerUser(instance, 'member');
  const community = await createCommunity(owner, 'Reason test');
  const id = community.serverId || community.id;
  await invite(owner, id, member);
  const warnings = '/api/servers/' + id + '/moderation/warnings';

  await t.test('a blank reason is refused', async () => {
    const res = await owner.post(warnings, { userId: member.user.id });
    assert.equal(res.status, 400, JSON.stringify(res.data));
  });

  await t.test('no reason length cap; private reason copy; public notice stays reason-free', async () => {
    const longReason = 'A'.repeat(1200) + ' tail-that-must-survive';
    const sent = await owner.post(warnings, { userId: member.user.id, reason: longReason });
    assert.equal(sent.status, 201, JSON.stringify(sent.data));

    const notifications = await member.get('/api/notifications');
    const items = (notifications.data && notifications.data.items) || [];
    const publicNotice = items.find((n) => n.type === 'community_moderation');
    const privateReason = items.find((n) => n.type === 'community_moderation_reason');
    assert.ok(publicNotice, 'member was not told of the action');
    assert.ok(!String(publicNotice.detail || '').includes(longReason.slice(0, 50)),
      'reason leaked into the public notice');
    assert.ok(privateReason, 'no private reason copy was sent');
    assert.ok(String(privateReason.detail || '').includes(longReason.slice(0, 50)),
      'private copy does not carry the reason');
    assert.ok(String(privateReason.detail || '').includes('tail-that-must-survive'),
      'reason was truncated; length is no longer capped');
  });
});
