'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, registerUser } = require('../helpers/instance');

test('Report button submissions are private to the instance Trust & Safety queue', async (t) => {
  const instance = await startInstance({ env: { ADMIN_USERNAMES: 'staff' } });
  t.after(() => instance.stop());
  const staff = await registerUser(instance, 'staff');
  const owner = await registerUser(instance, 'owner');
  const reporter = await registerUser(instance, 'reporter');
  const community = await owner.post('/api/servers', { name: 'Report routing fixture' });
  assert.equal(community.status, 200);
  const { serverId, channelId } = community.data;
  const invitation = await owner.post('/api/servers/' + serverId + '/invites', { maxUses: 1 });
  assert.equal((await reporter.post('/api/invites/' + invitation.data.code + '/join', {})).status, 200);
  const message = await owner.post('/api/channels/' + channelId + '/messages', { content: 'Synthetic evidence' });
  assert.ok(message.status < 400);
  const sent = await reporter.post('/api/reports/platform', {
    serverId, targetType: 'message', targetId: message.data.id, reason: 'Privacy routing check', category: 'PRIVACY',
    scope: 'community', platformOnly: false, // ignored: the endpoint owns visibility
  });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  assert.equal(sent.data.serverId, null);
  const { id, caseId } = sent.data;
  const seen = await staff.get('/api/admin/reports/' + id);
  assert.equal(seen.status, 200);
  assert.equal(seen.data.targetSnapshot.serverId, serverId);
  assert.equal(seen.data.case.scope, 'platform');
  const localQueue = '/api/servers/' + serverId + '/moderation';
  const list = await owner.get(localQueue + '/reports');
  assert.equal(list.status, 200);
  assert.ok(!list.data.some(report => report.id === id));
  assert.equal((await owner.get(localQueue + '/reports/' + id)).status, 404);
  assert.equal((await owner.get(localQueue + '/cases/' + caseId)).status, 404);
  const mine = await reporter.get('/api/reports/mine');
  assert.ok(mine.data.some(report => report.id === id));
});
