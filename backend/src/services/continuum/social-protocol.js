'use strict';

// 1.3 social traffic is negotiated independently of community relay. Importing
// a remote community or enabling community federation grants neither right.
const VERSION = '1.3';
const FRIEND_REQUESTS = 'cross_instance_friends';
const DIRECT_MESSAGES = 'cross_instance_dms';

function supports(document, capability) {
  if (!document || document.enabled !== true || document.protocol !== 'trycord-continuum') return false;
  const version = /^1\.(0|[1-9]\d{0,3})$/.exec(String(document.protocol_version || ''));
  if (!version || Number(version[1]) < 3 || !Array.isArray(document.capabilities)) return false;
  if (capability !== FRIEND_REQUESTS && capability !== DIRECT_MESSAGES) return false;
  // DM support must not imply permission to bypass the friends handshake.
  return document.capabilities.includes(FRIEND_REQUESTS) && document.capabilities.includes(capability);
}

// A discovery document describes what a registered, trusted peer can do;
// it never registers a new peer, replaces its key, or grants account consent.
function maySendToPeer(peer, document, capability) {
  if (!peer || peer.trust_status !== 'trusted') return { ok: false, reason: 'peer_not_trusted' };
  const expectedKey = String(peer.public_key || '').trim();
  if (!expectedKey || document?.instance_id !== peer.id
      || String(document?.public_key || '').trim() !== expectedKey) {
    return { ok: false, reason: 'peer_identity_changed' };
  }
  return supports(document, capability)
    ? { ok: true }
    : { ok: false, reason: 'peer_does_not_support_social_operation' };
}

// Durable rows will bind the two principals as well as the request ID. This
// decision function is shared by the local API and the verified peer inbox.
// Both callers must bind actor from their own authentication context.
function friendshipTransition(row, event, actor) {
  if (!row || !actor || !event || !row.id || !row.sender || !row.recipient || event.requestId !== row.id) return null;
  const matches = (principal) => !!actor.instanceId && !!actor.userId
    && actor.instanceId === principal.instanceId && actor.userId === principal.userId;
  const sender = matches(row.sender);
  const recipient = matches(row.recipient);
  switch (event.action) {
    case 'accept': return row.state === 'pending' && recipient ? 'accepted' : null;
    case 'decline': return row.state === 'pending' && recipient ? 'declined' : null;
    case 'cancel': return row.state === 'pending' && sender ? 'cancelled' : null;
    case 'remove': return row.state === 'accepted' && (sender || recipient) ? 'removed' : null;
    default: return null;
  }
}

module.exports = { VERSION, FRIEND_REQUESTS, DIRECT_MESSAGES, supports, maySendToPeer, friendshipTransition };
