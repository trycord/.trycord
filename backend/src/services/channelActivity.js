const db = require('../db');

// Use the same read and mute semantics for the channel list and the member's rail.
// The unread probe stops at one indexed message; mentions count existing
// notification rows, so muted/undelivered and encrypted text is not guessed.
async function signals(userId, serverId) {
  const aggregate = serverId === undefined;
  const group = aggregate ? 'c.server_id' : 'c.id';
  const scope = aggregate
    ? 'c.server_id IN (SELECT sm.server_id FROM server_members sm WHERE sm.user_id = ?)'
    : 'c.server_id = ?';
  const scopeValue = aggregate ? userId : serverId;
  const [unread, mentions] = await Promise.all([
    db.all(`
      SELECT DISTINCT ${group} AS signal_id FROM channels c
      LEFT JOIN channel_read_cursors r ON r.channel_id = c.id AND r.user_id = ?
      LEFT JOIN muted_channels mute ON mute.channel_id = c.id AND mute.user_id = ?
      WHERE ${scope} AND c.type NOT IN ('voice','stage') AND mute.channel_id IS NULL
        AND EXISTS (SELECT 1 FROM messages m WHERE m.channel_id = c.id
          AND m.created_at > COALESCE(r.last_read_at, '') AND m.author_id <> ?)
    `, [userId, userId, scopeValue, userId]),
    db.all(`
      SELECT ${group} AS signal_id, COUNT(*) AS mention_count FROM notifications n
      JOIN messages m ON m.id = n.reference_id
      JOIN channels c ON c.id = m.channel_id
      LEFT JOIN channel_read_cursors r ON r.channel_id = c.id AND r.user_id = n.user_id
      LEFT JOIN muted_channels mute ON mute.channel_id = c.id AND mute.user_id = n.user_id
      WHERE n.user_id = ? AND n.type = 'mention' AND n.read_at IS NULL
        AND ${scope} AND c.type NOT IN ('voice','stage') AND mute.channel_id IS NULL
        AND m.created_at > COALESCE(r.last_read_at, '')
      GROUP BY ${group}
    `, [userId, scopeValue]),
  ]);
  const idKey = aggregate ? 'serverId' : 'channelId';
  const rows = new Map(unread.map(row => [String(row.signal_id), { [idKey]: String(row.signal_id), unread: true, mentions: 0 }]));
  for (const mention of mentions) {
    const id = String(mention.signal_id);
    const value = rows.get(id) || { [idKey]: id, unread: false, mentions: 0 };
    value.mentions = Number(mention.mention_count) || 0;
    rows.set(id, value);
  }
  return [...rows.values()];
}

module.exports = {
  forMember: (serverId, userId) => signals(userId, serverId),
  forRail: userId => signals(userId),
};
