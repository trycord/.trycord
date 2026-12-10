import test from 'node:test';
import assert from 'node:assert/strict';

import { installDomStub, waitFor } from './helpers/dom-stub.js';

installDomStub();

const { State } = await import('../packages/store.js');
const Api = (await import('../packages/api.js')).default;
const { renderInvites } = await import('../js/features/community.js');

function find(node, predicate, found = []) {
  if (!node) return found;
  if (node.tagName && predicate(node)) found.push(node);
  for (const child of node.children || []) find(child, predicate, found);
  return found;
}

function byLabel(node, label) {
  return find(node, (candidate) => candidate.tagName === 'BUTTON'
    && (candidate.getAttribute?.('aria-label') || '') === label)[0] || null;
}

test('an invite can be sent to a friend as a notification from the invites page', async () => {
  const originals = { invites: Api.invites, notifyInvite: Api.notifyInvite };
  const calls = [];
  try {
    State.user = { id: 'me', username: 'ada', displayName: 'Ada' };
    State.servers = [{ id: 's1', name: 'Doors', permissions: ['MANAGE_INVITES'] }];
    State.friends = [{ id: 'friend-1', username: 'lin', displayName: 'Lin' }];
    Api.invites = async () => [{ id: 'invite-1', code: 'CODE123', uses: 0 }];
    Api.notifyInvite = async (...args) => {
      calls.push(args);
      return { notified: true };
    };

    const view = renderInvites({ serverId: 's1' });
    await view.onMount();
    const notify = byLabel(view.node, 'Notify somebody of invite CODE123');
    assert.ok(notify, 'a managed invite offers Notify');
    notify.click();

    const dialog = await waitFor(() => document.body.querySelector('.dialog'));
    assert.ok(dialog, 'the friend picker opened');
    const friend = byLabel(dialog, 'Notify Lin of the invitation');
    assert.ok(friend, 'the friend is offered');
    friend.click();

    assert.ok(await waitFor(() => calls.length === 1));
    assert.deepEqual(calls[0], ['s1', 'invite-1', 'friend-1']);
    view.cleanup();
  } finally {
    Api.invites = originals.invites;
    Api.notifyInvite = originals.notifyInvite;
  }
});
