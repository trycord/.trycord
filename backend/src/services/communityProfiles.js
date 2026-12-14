'use strict';

const db = require('../db');
const privacy = require('./privacy');
const decoration = require('./profileDecoration');
const profileTags = require('./profileBadges');
const { earnedProfileBadges } = require('./earnedProfileBadges');

const MAX_BIO = 200;

function validateText(value, label, min, max) {
  if (value == null) return null;
  if (typeof value !== 'string') throw { code: 'VALIDATION_ERROR', message: label + ' must be plain text' };
  const clean = value.trim();
  if (clean && (Array.from(clean).length < min || Array.from(clean).length > max)) {
    throw { code: 'VALIDATION_ERROR', message: label + ' must be ' + min + '–' + max + ' characters' };
  }
  return clean || null;
}

async function read(serverId, viewer, target) {
  const row = await db.get(
    `SELECT sm.nickname, sm.community_bio, u.username, u.display_name, u.bio,
            u.avatar_url, u.banner_url, u.status_text, u.profile_badges, u.profile_decoration, u.created_at, u.is_bot
       FROM server_members sm JOIN users u ON sm.user_id = u.id
      WHERE sm.server_id = ? AND sm.user_id = ?
        AND EXISTS (SELECT 1 FROM server_members v WHERE v.server_id = sm.server_id AND v.user_id = ?)`,
    [serverId, target, viewer]
  );
  if (!row || await privacy.isBlocked(viewer, target)) {
    throw { code: 'NOT_FOUND', message: 'Community profile unavailable' };
  }

  const allowed = (await privacy.canViewProfile(viewer, target)).allowed;
  const tags = allowed ? profileTags.read(row.profile_badges) : [];
  return {
    userId: String(target),
    serverId: String(serverId),
    username: row.username,
    nickname: row.nickname === row.username ? null : row.nickname || null,
    bio: row.community_bio || null,
    global: allowed ? {
      displayName: row.display_name || row.username,
      bio: row.bio || null,
      avatarUrl: row.avatar_url || null,
      bannerUrl: row.banner_url || null,
      statusText: row.status_text || null,
      profileTags: tags,
      profileBadges: tags, // Deprecated interest-tag alias.
      decoration: decoration.read(row.profile_decoration),
      earnedBadges: earnedProfileBadges(row),
    } : null,
  };
}

async function update(serverId, userId, draft) {
  const nickname = validateText(draft.nickname, 'Nickname', 2, 32);
  const bio = validateText(draft.bio, 'Community bio', 1, MAX_BIO);
  await db.run(
    'UPDATE server_members SET nickname = ?, community_bio = ? WHERE server_id = ? AND user_id = ?',
    [nickname, bio, serverId, userId]
  );
  return read(serverId, userId, userId);
}

module.exports = { read, update };
