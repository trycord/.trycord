// @username mention detection for channel posts. Resolves mentioned names
// to server members, skips the author and muted channels, and persists
// 'mention' notifications (the type already exists; nothing created them).
// Returns [{ userId, notification }] so routes can push realtime events.
const db = require('../db');
const notifications = require('./notifications');

const reserved = /^(everyone|here)\.*$/i;

function extractCandidates(content) {
  const found = new Set();
  // Formatting snippets and URLs are not a request to notify someone.
  const text = String(content || '').replace(/```[\s\S]*?```|`[^`\n]+`|(?:https?:\/\/|mailto:)[^\s<>]+/gi, ' ');
  for (const match of text.matchAll(/(?<![\w.@/\\-])@([A-Za-z0-9_.]{2,32})(?![\w.])/g)) {
    if (!reserved.test(match[1])) found.add(match[1].toLowerCase());
    if (found.size >= 50) break;
  }
  return [...found];
}

async function notifyMentions({ serverId, channelId, messageId, authorId, content }) {
  const candidates = extractCandidates(content);
  if (!candidates.length) return [];
  // Prefer an exact username (including its periods) before treating a
  // trailing full stop as punctuation. Each token can select only one person.
  const lookup = [...new Set(candidates.flatMap(name => [name, name.replace(/\.+$/, '')]))].filter(name => name.length >= 2);
  const placeholders = lookup.map(() => '?').join(',');
  // Named users who are actually members of this server (not the author).
  const rows = await db.all(
    `SELECT u.id, u.username FROM users u
     JOIN server_members sm ON sm.user_id = u.id AND sm.server_id = ?
     WHERE lower(u.username) IN (${placeholders})`,
    [serverId].concat(lookup)
  );
  const byName = new Map(rows.map(row => [row.username.toLowerCase(), row]));
  const resolved = candidates.flatMap(name => {
    const member = byName.get(name) || byName.get(name.replace(/\.+$/, ''));
    return member && String(member.id) !== String(authorId) ? [[member.id, member]] : [];
  });
  const members = [...new Map(resolved).values()];
  if (!members.length) return [];
  const muted = await db.all(
    `SELECT user_id FROM muted_channels WHERE channel_id = ? AND user_id IN (${members.map(() => '?').join(',')})`,
    [channelId].concat(members.map((m) => m.id))
  );
  const mutedSet = new Set(muted.map((r) => String(r.user_id)));
  const out = [];
  for (const m of members) {
    if (mutedSet.has(String(m.id))) continue;
    try {
      const { notification, held } = await notifications.create(m.id, 'mention', authorId, messageId);
      // Held or not, the notification is queued for the sender to deliver; `held` is
      // carried so the caller can skip the push rather than lose the record.
      out.push({ userId: m.id, notification, held });
    } catch { /* one bad mention never fails the post */ }
  }
  return out;
}

module.exports = { extractCandidates, notifyMentions };
