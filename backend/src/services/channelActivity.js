const db = require('../db');

// Return only this member's signals for one already-authorised community.
// The unread probe stops at one indexed message; mentions count existing
// notification rows, so muted/undelivered and encrypted text is not guessed.
async function forMember(serverId, userId) {
  const [unread, mentions] = await Promise.all([
    db.all(`
      SELECT c.id AS channel_id FROM channels c
      LEFT JOIN channel_read_cursors r ON r.channel_id = c.id AND r.user_id = ?
      LEFT JOIN muted_channels mute ON mute.channel_id = c.id AND mute.user_id = ?
      WHERE c.server_id = ? AND c.type NOT IN ('voice','stage') AND mute.channel_id IS NULL
        AND EXISTS (SELECT 1 FROM messages m WHERE m.channel_id = c.id
          AND m.created_at > COALESCE(r.last_read_at, '') AND m.author_id <> ?)
    `, [userId, userId, serverId, userId]),
    db.all(`
      SELECT c.id AS channel_id, COUNT(*) AS mention_count FROM notifications n
      JOIN messages m ON m.id = n.reference_id
      JOIN channels c ON c.id = m.channel_id
      LEFT JOIN channel_read_cursors r ON r.channel_id = c.id AND r.user_id = n.user_id
      LEFT JOIN muted_channels mute ON mute.channel_id = c.id AND mute.user_id = n.user_id
      WHERE n.user_id = ? AND n.type = 'mention' AND n.read_at IS NULL
        AND c.server_id = ? AND c.type NOT IN ('voice','stage') AND mute.channel_id IS NULL
        AND m.created_at > COALESCE(r.last_read_at, '')
      GROUP BY c.id
    `, [userId, serverId]),
  ]);
  const rows = new Map(unread.map(row => [String(row.channel_id), { channelId: String(row.channel_id), unread: true, mentions: 0 }]));
  for (const mention of mentions) {
    const channelId = String(mention.channel_id);
    const value = rows.get(channelId) || { channelId, unread: false, mentions: 0 };
    value.mentions = Number(mention.mention_count) || 0;
    rows.set(channelId, value);
  }
  return [...rows.values()];
}

module.exports = { forMember };
