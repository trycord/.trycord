// Invite codes: rolled short when not chosen, used as given when chosen.
//
// A code is the whole of the share - a link carries nothing else - so the
// rolled one is short enough to read out, and a chosen one is validated
// before it is stored and refused, not retried, when it is already taken.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { startInstance, registerUser, apiClient } = require('../helpers/instance');

test('a rolled invite code is short and from the typeable alphabet', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());

  const owner = await registerUser(instance, 'owner');
  const api = apiClient(instance.baseUrl, owner.token);
  const community = await api.post('/api/servers', { name: 'Codes' });
  const serverId = community.data.serverId;

  const made = await api.post('/api/servers/' + serverId + '/invites', {});
  assert.equal(made.status, 200);
  assert.match(made.data.code, /^[A-HJ-KM-NP-Z2-9]{7}$/, '7 letters or digits, none confusable');
});

test('an invite code chosen by the creator is stored as given', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());

  const owner = await registerUser(instance, 'owner');
  const api = apiClient(instance.baseUrl, owner.token);
  const community = await api.post('/api/servers', { name: 'Chosen' });
  const serverId = community.data.serverId;

  const made = await api.post('/api/servers/' + serverId + '/invites', { code: 'launch-week' });
  assert.equal(made.status, 200);
  assert.equal(made.data.code, 'LAUNCH-WEEK');
});

test('a taken code is a conflict, not a silent second code', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());

  const owner = await registerUser(instance, 'owner');
  const api = apiClient(instance.baseUrl, owner.token);
  const community = await api.post('/api/servers', { name: 'Taken' });
  const serverId = community.data.serverId;

  await api.post('/api/servers/' + serverId + '/invites', { code: 'samecode' });
  const second = await api.post('/api/servers/' + serverId + '/invites', { code: 'samecode' });
  assert.equal(second.status, 409);
});

test('a code that is not letters and digits is refused', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());

  const owner = await registerUser(instance, 'owner');
  const api = apiClient(instance.baseUrl, owner.token);
  const community = await api.post('/api/servers', { name: 'Shapes' });
  const serverId = community.data.serverId;

  for (const bad of ['ab', 'has space', 'way-too-long-' + 'x'.repeat(24)]) {
    const made = await api.post('/api/servers/' + serverId + '/invites', { code: bad });
    assert.equal(made.status, 400, '"' + bad + '" is refused');
  }
});

test('an invitation can be sent to one person as a notification', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());

  const owner = await registerUser(instance, 'owner');
  const friend = await registerUser(instance, 'friend');
  const api = apiClient(instance.baseUrl, owner.token);
  const friendApi = apiClient(instance.baseUrl, friend.token);
  const community = await api.post('/api/servers', { name: 'Doors' });
  const serverId = community.data.serverId;
  const made = await api.post('/api/servers/' + serverId + '/invites', {});
  assert.equal(made.status, 200);
  const inviteId = made.data.id;

  const sent = await api.post('/api/servers/' + serverId + '/invites/' + inviteId + '/notify', { userId: friend.user.id });
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  assert.equal(sent.data.notified, true);

  // It is a durable row the recipient can read, in the community category,
  // carrying the code so the join route is already in their hands.
  const inbox = await friendApi.get('/api/notifications?category=community');
  assert.equal(inbox.status, 200);
  const invitation = inbox.data.items.find((entry) => entry.type === 'community_invite');
  assert.ok(invitation, 'the recipient has the invitation');
  assert.equal(invitation.referenceId, made.data.code);

  // Sending it twice is the same message, not a second one.
  const again = await api.post('/api/servers/' + serverId + '/invites/' + inviteId + '/notify', { userId: friend.user.id });
  assert.equal(again.status, 200);
  const after = await friendApi.get('/api/notifications?category=community');
  assert.equal(after.data.items.filter((entry) => entry.type === 'community_invite').length, 1);

  // Somebody already in, an unknown person, and a non-manager are each refused
  // for their own reason.
  const joined = await friendApi.post('/api/invites/' + made.data.code + '/join');
  assert.equal(joined.status, 200, JSON.stringify(joined.data));
  const memberNotify = await api.post('/api/servers/' + serverId + '/invites/' + inviteId + '/notify', { userId: friend.user.id });
  assert.equal(memberNotify.status, 400);
  assert.equal(memberNotify.data.error.code, 'ALREADY_MEMBER');
  const unknown = await api.post('/api/servers/' + serverId + '/invites/' + inviteId + '/notify', { userId: 'no-such-user' });
  assert.equal(unknown.status, 404);
  const outsider = await registerUser(instance, 'outsider');
  const outsiderApi = apiClient(instance.baseUrl, outsider.token);
  const refused = await outsiderApi.post('/api/servers/' + serverId + '/invites/' + inviteId + '/notify', { userId: outsider.user.id });
  assert.equal(refused.status, 403);
});
