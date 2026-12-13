'use strict';

// This is a read-only projection of an existing account milestone. The
// server-issued creation date is already part of a visible global profile.
// Do not derive badges from verification, moderation, roles or other data.
function earnedProfileBadges({ username, created_at, is_bot }, now = Date.now()) {
  // Deleted accounts are anonymised in place, retaining historical dates for
  // integrity. Their reserved UUID-shaped usernames cannot earn profile awards.
  if (is_bot || /^deleted-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(username || '')) return [];
  if (!created_at || !Number.isFinite(now)) return [];
  const anniversary = new Date(created_at);
  if (!Number.isFinite(anniversary.getTime())) return [];
  anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
  return anniversary.getTime() <= now ? ['one-year'] : [];
}

module.exports = { earnedProfileBadges };
