'use strict';

// Anonymous invite unfurls are deliberately narrower than signed-in invite review.
// Only active invitations to communities that opt into public discovery qualify.
const db = require('../db');
const { stateOf } = require('./invites');
const codePattern = /^[a-z0-9][a-z0-9-]{1,22}[a-z0-9]$/i;
const identityPattern = /^\/api\/servers\/media\/(sv-[a-f0-9-]{1,64})$/i;
const kinds = ['icon', 'banner'];

async function publicCommunity(code) {
  if (!codePattern.test(String(code || ''))) return null;
  const row = await db.get(`
    SELECT i.revoked, i.expires_at, i.max_uses, i.uses, s.id, s.name, s.description,
      s.icon_url, s.banner_url,
      (SELECT COUNT(*) FROM server_members m WHERE m.server_id = s.id) AS member_count
    FROM invites i JOIN servers s ON s.id = i.server_id
    WHERE i.code = ? AND s.is_public = 1 AND s.is_discoverable = 1 AND s.enforcement_state IS NULL
  `, [String(code).toUpperCase()]);
  return row && stateOf(row) === 'valid' ? row : null;
}

function identityId(row, kind) {
  return kinds.includes(kind) ? identityPattern.exec(String(row[kind + '_url'] || ''))?.[1] : undefined;
}

async function metadata(code) {
  const row = await publicCommunity(code);
  if (!row) return null;
  return {
    name: String(row.name || 'Trycord community').slice(0, 100),
    description: String(row.description || '').slice(0, 240),
    memberCount: Number.isSafeInteger(Number(row.member_count)) && row.member_count != null ? Number(row.member_count) : null,
    icon: !!identityId(row, 'icon'),
    banner: !!identityId(row, 'banner'),
  };
}

// Never accept a raw media ID from the caller. Re-check the invitation and public
// visibility on EVERY image request, and bind both the owner and the media kind.
async function image(code, kind) {
  if (!kinds.includes(kind)) return null;
  const row = await publicCommunity(code);
  if (!row) return null;
  const id = identityId(row, kind);
  if (!id) return null;
  const uploads = require('./uploads');
  const media = await uploads.serverMedia(id);
  if (!media || String(media.server_id) !== String(row.id) || media.kind !== kind ||
      !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(media.mime) ||
      !Number.isSafeInteger(Number(media.size)) || Number(media.size) <= 0 ||
      Number(media.size) > uploads.MAX_SIZE) return null;
  return { media, open: () => uploads.openServerMedia(media) };
}
module.exports = { metadata, image, codePattern };
