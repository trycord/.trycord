'use strict';

const db = require('../../db');
const { now, uuid } = require('../../util');
const identity = require('./identity');
const privacy = require('../privacy');
const enforcement = require('../enforcement');
const { pendingApproval } = require('../../auth/admission');
const { checkTimestamp } = require('./inbound');
const { FRIEND_REQUESTS, maySendToPeer, friendshipTransition } = require('./social-protocol');
const transport = require('./social-transport');
const continuum = require('../continuum');

const KIND = 'social.friendship';
const ACTIONS = new Set(['request', 'accept', 'remove']);
const isId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,63}$/.test(value);
const unavailable = () => ({ code: 'PERMISSION_DENIED', message: 'Cross-instance friendship is unavailable for this account or peer.' });
const conflict = () => ({ code: 'CONFLICT', message: 'This friendship no longer permits that operation.' });
const notFound = () => ({ code: 'NOT_FOUND', message: 'No such friendship.' });

function gate() {
  if (!continuum.socialEnabled()) throw { code: 'FEATURE_DISABLED', message: 'Cross-instance friends are disabled.' };
}

async function optedIn(userId) {
  return Boolean(await db.get('SELECT user_id FROM continuum_social_settings WHERE user_id = ?', [userId]));
}

async function assertAccount(userId, { receivingRequest = false, requireOptIn = true } = {}) {
  const user = await db.get('SELECT id, is_bot, approved_at, registration_pending, enforcement_state, enforcement_expires_at FROM users WHERE id = ?', [userId]);
  if (!user || user.id !== userId || user.is_bot || pendingApproval(user)
      || (requireOptIn && !(await optedIn(userId)))
      || enforcement.describeEffective(user)
      || await enforcement.isRestricted(userId, 'SEND_MESSAGES')
      || (receivingRequest && (await privacy.getPrivacy(userId)).friendRequests !== 'anyone')) throw unavailable();
}

async function ownSettings(userId) {
  gate();
  await assertAccount(userId, { requireOptIn: false });
  const enabled = await optedIn(userId);
  return { enabled, address: enabled ? { instanceId: identity.getInstanceId(), userId } : null };
}

async function setOptIn(userId, enabled) {
  gate();
  await assertAccount(userId, { requireOptIn: false });
  if (typeof enabled !== 'boolean') throw { code: 'VALIDATION_ERROR', message: 'enabled must be a boolean.' };
  if (enabled) {
    await db.run(`INSERT ${db.ignoreKeyword} INTO continuum_social_settings (user_id) VALUES (?)`, [userId]);
  } else {
    await db.run('DELETE FROM continuum_social_settings WHERE user_id = ?', [userId]);
  }
  return ownSettings(userId);
}

async function trustedPeer(peerId) {
  if (!isId(peerId) || peerId === identity.getInstanceId()) throw unavailable();
  const row = await db.get('SELECT * FROM continuum_instances WHERE id = ?', [peerId]);
  if (!row || row.id !== peerId || row.trust_status !== 'trusted') throw unavailable();
  return row;
}

const view = row => ({
  id: row.id, direction: row.direction, state: row.state, delivery: row.delivery,
  peer: { instanceId: row.peer_id, userId: row.remote_user_id },
});
const forPair = (user, peer, remote) => db.get(
  'SELECT * FROM continuum_social_friends WHERE local_user_id = ? AND peer_id = ? AND remote_user_id = ?',
  [user, peer, remote]
);

async function list(userId) {
  gate();
  await assertAccount(userId);
  return (await db.all(
    `SELECT f.* FROM continuum_social_friends f JOIN continuum_instances p ON p.id = f.peer_id
      WHERE f.local_user_id = ? AND p.trust_status = 'trusted'
      ORDER BY f.updated_at DESC, f.id LIMIT 100`, [userId]
  )).map(view);
}

function principals(row) {
  const local = { instanceId: identity.getInstanceId(), userId: row.local_user_id };
  const remote = { instanceId: row.peer_id, userId: row.remote_user_id };
  return row.direction === 'outgoing' ? { sender: local, recipient: remote } : { sender: remote, recipient: local };
}

function transition(row, action, actor) {
  const p = principals(row);
  const event = { action, requestId: row.id };
  const fresh = friendshipTransition({ id: row.id, state: row.state, ...p }, event, actor);
  if (fresh) return fresh;
  // A retry can recover a lost acknowledgement but may not move a terminal
  // row backwards, or turn the wrong principal into an accepted actor.
  const prior = { accept: ['pending', 'accepted'], remove: ['accepted', 'removed'] }[action];
  if (prior && row.state === prior[1]
      && friendshipTransition({ id: row.id, state: prior[0], ...p }, event, actor) === prior[1]) return prior[1];
  throw conflict();
}

async function apply(row, state, delivery) {
  const change = await db.run(
    'UPDATE continuum_social_friends SET state = ?, delivery = ?, updated_at = ? WHERE id = ? AND state = ?',
    [state, delivery, now(), row.id, row.state]
  );
  const current = await db.get('SELECT * FROM continuum_social_friends WHERE id = ?', [row.id]);
  if ((!change.changes && current?.state !== state) || !current) throw conflict();
  return current;
}

async function insert(id, local, peer, remote, direction, delivery) {
  try {
    await db.run(
      `INSERT INTO continuum_social_friends
        (id, local_user_id, peer_id, remote_user_id, direction, state, delivery, updated_at)
        VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`, [id, local, peer, remote, direction, delivery, now()]
    );
  } catch (e) {
    if (!db.isUniqueViolation(e)) throw e;
  }
  return forPair(local, peer, remote);
}

async function send(peer, userId, remote, requestId, action) {
  const document = await transport.request(peer.origin, '/.well-known/trycord').catch(() => null);
  const permission = maySendToPeer(peer, document, FRIEND_REQUESTS);
  if (!permission.ok) throw unavailable();
  gate();
  await assertAccount(userId);
  const current = await trustedPeer(peer.id);
  if (current.public_key !== peer.public_key || current.origin !== peer.origin) throw unavailable();
  const envelope = { id: requestId, kind: KIND, actor: userId, target: remote, timestamp: now(),
    payload: JSON.stringify([action, identity.getInstanceId(), peer.id]) };
  envelope.signature = continuum.signEvent(envelope);
  envelope.key_id = identity.getInstanceId();
  const reply = await transport.request(peer.origin, '/api/continuum/social/inbox', envelope).catch(() => null);
  if (!reply || reply.ok !== true || reply.id !== requestId || reply.action !== action) throw unavailable();
}

async function create(userId, peerId, remoteUserId) {
  gate();
  if (!isId(peerId) || !isId(remoteUserId)) throw { code: 'VALIDATION_ERROR', message: 'An explicit instance and account address are required.' };
  await assertAccount(userId);
  const peer = await trustedPeer(peerId);
  const existing = await forPair(userId, peerId, remoteUserId);
  const row = existing || await insert(uuid(), userId, peerId, remoteUserId, 'outgoing', 'unconfirmed');
  if (!row || row.direction !== 'outgoing' || row.state !== 'pending') throw conflict();
  if (row.delivery === 'confirmed') return view(row);
  await send(peer, userId, remoteUserId, row.id, 'request');
  const current = await db.get('SELECT * FROM continuum_social_friends WHERE id = ?', [row.id]);
  return view(current.state === 'pending' ? await apply(current, 'pending', 'confirmed') : current);
}

async function act(userId, requestId, action) {
  gate();
  await assertAccount(userId);
  if (!isId(requestId) || !ACTIONS.has(action) || action === 'request') throw notFound();
  const row = await db.get('SELECT * FROM continuum_social_friends WHERE id = ? AND local_user_id = ?', [requestId, userId]);
  if (!row || row.id !== requestId || row.local_user_id !== userId) throw notFound();
  const peer = await trustedPeer(row.peer_id);
  const state = transition(row, action, { instanceId: identity.getInstanceId(), userId });
  if (row.state === state) return view(row);
  // Persist the recipient's choice before making the request. The sender
  // may observe acceptance and remove before this response is received.
  if (action === 'accept' && row.delivery !== 'accepting') await apply(row, 'pending', 'accepting');
  await send(peer, userId, row.remote_user_id, row.id, action);
  const current = await db.get('SELECT * FROM continuum_social_friends WHERE id = ?', [row.id]);
  if (!current) throw notFound();
  if (action === 'accept' && current.state === 'removed') return view(current);
  return view(await apply(current, state, 'confirmed'));
}

async function receive(envelope) {
  gate();
  if (!envelope || envelope.kind !== KIND || !isId(envelope.id) || !isId(envelope.actor)
      || !isId(envelope.target) || !isId(envelope.key_id) || typeof envelope.signature !== 'string'
      || envelope.signature.length > 128 || typeof envelope.payload !== 'string' || envelope.payload.length > 320
      || typeof envelope.timestamp !== 'string' || envelope.timestamp.length > 32
      || !checkTimestamp(envelope).ok) throw unavailable();
  const peer = await trustedPeer(envelope.key_id);
  let valid = false;
  try { valid = continuum.verifyEvent(envelope, peer.public_key); } catch { /* fail closed */ }
  if (!valid) throw unavailable();
  let payload;
  try { payload = JSON.parse(envelope.payload); } catch { throw unavailable(); }
  if (!Array.isArray(payload) || payload.length !== 3 || !ACTIONS.has(payload[0])
      || payload[1] !== peer.id || payload[2] !== identity.getInstanceId()) throw unavailable();
  const [action] = payload;
  await assertAccount(envelope.target, { receivingRequest: action === 'request' });
  if (action === 'request') {
    const row = await insert(envelope.id, envelope.target, peer.id, envelope.actor, 'incoming', 'confirmed');
    if (!row || row.id !== envelope.id || row.direction !== 'incoming') throw unavailable();
  } else {
    const row = await db.get(
      `SELECT * FROM continuum_social_friends
       WHERE id = ? AND local_user_id = ? AND peer_id = ? AND remote_user_id = ?`,
      [envelope.id, envelope.target, peer.id, envelope.actor]
    );
    if (!row || row.id !== envelope.id || row.local_user_id !== envelope.target
      || row.peer_id !== peer.id || row.remote_user_id !== envelope.actor) throw unavailable();
    const actor = { instanceId: peer.id, userId: envelope.actor };
    // A verified original sender may remove while the recipient is waiting
    // for the acknowledgement of their own explicit acceptance. Removal is
    // terminal; a delayed acceptance response cannot restore the relationship.
    const removingDuringAcceptance = action === 'remove' && row.direction === 'incoming'
      && row.state === 'pending' && row.delivery === 'accepting';
    const next = removingDuringAcceptance ? 'removed' : transition(row, action, actor);
    if (row.state !== next) await apply(row, next, 'confirmed');
  }
  return { ok: true, id: envelope.id, action };
}

module.exports = { ownSettings, setOptIn, list, create, act, receive };
