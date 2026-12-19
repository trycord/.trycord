'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const social = require('../../src/services/continuum/social-protocol');

const peer = { id: 'peer', public_key: 'registered test key', trust_status: 'trusted' };
const discovery = { instance_id: 'peer', public_key: peer.public_key, enabled: true, protocol: 'trycord-continuum',
  protocol_version: social.VERSION, capabilities: [social.FRIEND_REQUESTS] };

test('only a trusted matching peer with advertised social capability is eligible', () => {
  assert.equal(social.maySendToPeer(peer, discovery, social.FRIEND_REQUESTS).ok, true);
  assert.equal(social.maySendToPeer(peer, discovery, social.DIRECT_MESSAGES).ok, false);
  for (const protocol_version of ['1.2', '1.03', '2.0', '1.3-preview']) {
    assert.equal(social.maySendToPeer(peer, { ...discovery, protocol_version }, social.FRIEND_REQUESTS).ok, false);
  }
  assert.equal(social.maySendToPeer({ ...peer, trust_status: 'pending' }, discovery, social.FRIEND_REQUESTS).ok, false);
  for (const document of [{...discovery, instance_id:'other'}, {...discovery, public_key:'changed'}, {...discovery, enabled:false}]) {
    assert.equal(social.maySendToPeer(peer, document, social.FRIEND_REQUESTS).ok, false);
  }
  assert.equal(social.supports({...discovery, capabilities:[social.DIRECT_MESSAGES]}, social.DIRECT_MESSAGES), false);
});

test('same account IDs on other instances cannot act on a friendship', () => {
  const sender = { instanceId: 'home', userId: 'person' };
  const recipient = { instanceId: 'peer', userId: 'person' };
  const outsider = { instanceId: 'other', userId: 'person' };
  const row = { id: 'request-1', sender, recipient, state: 'pending' };
  const action = (action, actor, current = row, requestId = row.id) =>
    social.friendshipTransition(current, { action, requestId }, actor);
  assert.equal(action('accept', sender), null);
  assert.equal(action('accept', recipient), 'accepted');
  assert.equal(action('decline', recipient), 'declined');
  assert.equal(action('cancel', sender), 'cancelled');
  assert.equal(action('cancel', recipient), null);
  assert.equal(action('accept', outsider), null);
  assert.equal(action('accept', recipient, row, 'different-request'), null);
  assert.equal(action('accept', recipient, {...row, state:'removed'}), null);
  assert.equal(action('remove', outsider, {...row, state:'accepted'}), null);
  assert.equal(action('remove', sender, {...row, state:'accepted'}), 'removed');
});
