import test from 'node:test';
import assert from 'node:assert/strict';

import { installDomStub, waitFor } from './helpers/dom-stub.js';

installDomStub();

const { State } = await import('../packages/store.js');
const Api = (await import('../packages/api.js')).default;
const { renderDms, renderDmConversation } = await import('../js/features/dms.js');

function find(node, predicate, found = []) {
  if (!node) return found;
  if (node.tagName && predicate(node)) found.push(node);
  for (const child of node.children || []) find(child, predicate, found);
  return found;
}

function buttonWithText(node, text) {
  return find(node, (candidate) => candidate.tagName === 'BUTTON'
    && (candidate.textContent || '').includes(text))[0] || null;
}

function buttonWithLabel(node, label) {
  return find(node, (candidate) => candidate.tagName === 'BUTTON'
    && (candidate.getAttribute?.('aria-label') || '') === label)[0] || null;
}

test('desktop group invitations can be accepted and declined', async () => {
  const invitation = {
    id: 'invite-1',
    conversationId: 'group-1',
    displayName: 'Weekend plans',
    memberCount: 3,
    inviter: { id: 'friend-1', username: 'lin', displayName: 'Lin' },
  };
  let answered = '';
  let accepted = false;
  const originalDms = Api.dms;
  const originalInvites = Api.dmInvites;
  const originalAccept = Api.acceptDmInvite;
  const originalDecline = Api.declineDmInvite;

  try {
    State.user = { id: 'me', username: 'ada', displayName: 'Ada' };
    State.dms = [];
    State.dmInvites = [];
    State.friends = [];
    Api.dms = async () => [];
    Api.dmInvites = async () => (answered === 'accepted' || answered === 'declined' ? [] : [invitation]);
    Api.acceptDmInvite = async (id) => {
      answered = 'accepted';
      accepted = id === invitation.id;
      return { conversation: { id: invitation.conversationId } };
    };
    Api.declineDmInvite = async (id) => {
      answered = 'declined';
      accepted = false;
      return { id };
    };

    const view = renderDms();
    await view.onMount();
    const accept = buttonWithLabel(view.node, 'Accept invitation to Weekend plans');
    assert.ok(accept, 'an incoming invitation has an Accept action');
    accept.click();
    assert.ok(await waitFor(() => answered === 'accepted'));
    assert.equal(accepted, true);
    assert.ok(await waitFor(() => !find(view.node, (node) => node.tagName === 'BUTTON'
      && node.getAttribute?.('aria-label') === 'Accept invitation to Weekend plans').length));
    view.cleanup();

    answered = '';
    const second = renderDms();
    await second.onMount();
    const decline = buttonWithLabel(second.node, 'Decline invitation to Weekend plans');
    assert.ok(decline, 'an incoming invitation has a Decline action');
    decline.click();
    assert.ok(await waitFor(() => answered === 'declined'));
    second.cleanup();
  } finally {
    Api.dms = originalDms;
    Api.dmInvites = originalInvites;
    Api.acceptDmInvite = originalAccept;
    Api.declineDmInvite = originalDecline;
  }
});

test('desktop conversations expose pinned messages and pin history from the server', async () => {
  let pinsRead = false;
  const originalDm = Api.dm;
  const originalPins = Api.dmPins;
  const originalRead = Api.dmRead;
  try {
    State.user = { id: 'me', username: 'ada', displayName: 'Ada' };
    State.dms = [{ id: 'dm-1', isGroup: true, name: 'Weekend', people: [] }];
    Api.dm = async () => ({
      id: 'dm-1',
      isGroup: true,
      name: 'Weekend',
      people: [],
      messages: [{
        id: 'message-1', authorId: 'friend-1', authorName: 'Lin', content: 'Keep this',
        createdAt: new Date().toISOString(), pinned: true,
      }],
    });
    Api.dmRead = async () => ({});
    Api.dmPins = async () => {
      pinsRead = true;
      return [{
        id: 'message-1', authorId: 'friend-1', authorName: 'Lin', content: 'Keep this',
        createdAt: new Date().toISOString(), pinned: true,
      }];
    };

    const view = renderDmConversation({ params: { id: 'dm-1' } });
    await view.onMount();
    const pinnedMessage = find(view.node, (node) => node.tagName === 'ARTICLE'
      && node.getAttribute?.('data-id') === 'message-1')[0];
    assert.ok(pinnedMessage);
    assert.ok(find(pinnedMessage, (node) => (node.className || '').includes('msg-pinflag')).length);

    const pinned = buttonWithText(view.head, 'Pinned');
    assert.ok(pinned, 'the conversation has a Pinned action');
    pinned.click();
    assert.ok(await waitFor(() => pinsRead), 'pinned messages are read from the real pin endpoint');
    view.cleanup();
  } finally {
    Api.dm = originalDm;
    Api.dmPins = originalPins;
    Api.dmRead = originalRead;
  }
});
