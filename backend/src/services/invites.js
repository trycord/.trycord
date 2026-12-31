// Invite lifecycle: create, list, revoke, and validated consumption on join.
// Join flow: validate -> check expiry/uses -> create membership -> record use (atomic).
const crypto = require('crypto');
const db = require('../db');
const { now, uuid } = require('../util');
const memberships = require('./memberships');

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 7;

function newCode() {
  const buf = crypto.randomBytes(CODE_LENGTH);
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_CHARS[buf[i] % CODE_CHARS.length];
  return out;
}

// A code the creator chose, or null. Uppercased to match how codes are read
// back, and bounded so a stored code is always typeable and short.
function manualCode(code) {
  if (code === undefined || code === null || code === '') return null;
  const out = String(code).trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{1,22}[A-Z0-9]$/.test(out)) {
    throw { code: 'VALIDATION_ERROR', message: 'A code is 3-24 letters, digits or dashes.' };
  }
  return out;
}

function parseRow(r) {
  if (!r) return null;
  r.revoked = !!r.revoked;
  return r;
}

async function create(serverId, creatorId, { maxUses, expiresInHours, code } = {}) {
  if (maxUses !== undefined && maxUses !== null && maxUses !== '') {
    maxUses = Number(maxUses);
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100) {
      throw { code: 'VALIDATION_ERROR', message: 'MaxUses must be 1-100' };
    }
  } else {
    maxUses = null;
  }
  let expiresAt = null;
  if (expiresInHours !== undefined && expiresInHours !== null && expiresInHours !== '') {
    const h = Number(expiresInHours);
    if (!Number.isFinite(h) || h <= 0 || h > 24 * 30) {
      throw { code: 'VALIDATION_ERROR', message: 'Expiry must be between 1 hour and 30 days.' };
    }
    expiresAt = new Date(Date.now() + h * 3600 * 1000).toISOString();
  }
  // A code the creator chose is used as given; one that is already taken is
  // a conflict, not a retry. A rolled code retries on the rare collision.
  const chosen = manualCode(code);
  for (let attempt = 0; attempt < (chosen ? 1 : 5); attempt++) {
    const code = chosen || newCode();
    try {
      const id = uuid();
      await db.run(
        `INSERT INTO invites
         (id, code, server_id, creator_id, created_at, expires_at, max_uses, uses, revoked)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)`,
        [id, code, serverId, creatorId, now(), expiresAt, maxUses]
      );
      return parseRow(await db.get('SELECT * FROM invites WHERE id = ?', [id]));
    } catch (e) {
      const msg = String((e && e.message) || '');
      if (!/UNIQUE|unique|ER_DUP_ENTRY/i.test(msg) && e.code !== 'ER_DUP_ENTRY' && e.code !== 'SQLITE_CONSTRAINT_UNIQUE') throw e;
      if (chosen) {
        throw { code: 'CONFLICT', message: 'That code is already in use.' };
      }
    }
  }
  throw { code: 'CONFLICT', message: 'Could not generate an invite code. Try again.' };
}

async function list(serverId) {
  const rows = await db.all(
    `SELECT i.*, u.username AS creator_name
     FROM invites i JOIN users u ON u.id = i.creator_id
     WHERE i.server_id = ? ORDER BY i.created_at DESC`,
    [serverId]
  );
  return rows.map(parseRow);
}

async function getById(inviteId) {
  return parseRow(await db.get('SELECT * FROM invites WHERE id = ?', [inviteId]));
}

async function getByCode(code) {
  return parseRow(await db.get('SELECT * FROM invites WHERE code = ?', [String(code).toUpperCase().trim()]));
}

function stateOf(invite) {
  if (!invite || invite.revoked) return 'revoked';
  if (invite.expires_at && new Date(invite.expires_at).getTime() <= Date.now()) return 'expired';
  if (invite.max_uses !== null && invite.uses >= invite.max_uses) return 'exhausted';
  return 'valid';
}

// Minimal safe info for pre-join display (never leaks settings, members, or messages).
async function preview(code, { viewerId, gateway } = {}) {
  const invite = await getByCode(code);
  if (!invite) return null;
  const state = stateOf(invite);
  if (state !== 'valid') return { invite: { code: invite.code, state }, server: null };
  const srv = await db.get(
    `SELECT s.id, s.name, s.description, s.is_public, s.created_at, s.icon_url, s.banner_url,
      (SELECT COUNT(*) FROM server_members m WHERE m.server_id = s.id) AS member_count
    FROM servers s WHERE s.id = ? AND s.enforcement_state IS NULL`,
    [invite.server_id]
  );
  if (!srv) return null;
  const isMember = viewerId ? !!(await db.get('SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ?', [srv.id, viewerId])) : false;
  // Presence is aggregate only and for public communities or existing members.
  // Never publish invisible users; bound work and omit a count if it's not known.
  if ((Number(srv.is_public) === 1 || isMember) && gateway?.getPresence && Number(srv.member_count) <= 1000) {
    try {
      const members = await db.all(`SELECT m.user_id FROM server_members m JOIN users u ON u.id = m.user_id
        WHERE m.server_id = ? AND COALESCE(u.presence_status, 'online') <> 'invisible' LIMIT 1001`, [srv.id]);
      if (members.length <= 1000) {
        const ids = members.map(row => String(row.user_id));
        const statuses = gateway.getPresence(ids);
        if (statuses && ids.every(id => ['online', 'offline'].includes(statuses[id]))) {
          srv.online_count = ids.filter(id => statuses[id] === 'online').length;
        }
      }
    } catch { /* No fabricated online count if presence is unavailable. */ }
  }
  return { invite: { code: invite.code, state }, server: { ...srv, is_member: isMember } };
}

async function joinWithCode(code, user) {
  const invite = await getByCode(code);
  if (!invite) throw { code: 'INVITE_INVALID', message: 'Invite not found' };
  if (invite.revoked) throw { code: 'INVITE_REVOKED', message: 'Invite revoked' };
  if (invite.expires_at && new Date(invite.expires_at).getTime() <= Date.now()) {
    throw { code: 'INVITE_EXPIRED', message: 'Invite expired' };
  }
  if (invite.max_uses !== null && invite.uses >= invite.max_uses) {
    throw { code: 'INVITE_EXHAUSTED', message: 'Invite has no uses left' };
  }
  return db.transaction(async (t) => {
    const fresh = await t.get('SELECT * FROM invites WHERE id = ?', [invite.id]);
    if (!fresh || fresh.revoked) throw { code: 'INVITE_REVOKED', message: 'Invite revoked' };
    if (fresh.expires_at && new Date(fresh.expires_at).getTime() <= Date.now()) {
      throw { code: 'INVITE_EXPIRED', message: 'Invite expired' };
    }
    if (fresh.max_uses !== null && fresh.uses >= fresh.max_uses) {
      throw { code: 'INVITE_EXHAUSTED', message: 'Invite has no uses left' };
    }
    await memberships.joinIn(fresh.server_id, user, t);
    await t.run('UPDATE invites SET uses = uses + 1 WHERE id = ?', [fresh.id]);
    return { serverId: fresh.server_id };
  });
}

async function revoke(invite) {
  await db.run('UPDATE invites SET revoked = 1 WHERE id = ?', [invite.id]);
  return { ok: true };
}

module.exports = { create, list, getById, getByCode, stateOf, preview, joinWithCode, revoke };
