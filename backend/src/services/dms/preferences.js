const db = require('../../db');

function shapePreferences(member) {
  return {
    pinned: Number(member?.inbox_pinned) === 1,
    muted: Number(member?.inbox_muted) === 1,
  };
}

async function update(userId, conversationId, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw { code: 'VALIDATION_ERROR', message: 'Send a pinned or muted setting.' };
  }
  const fields = Object.keys(patch);
  const columns = { pinned: 'inbox_pinned', muted: 'inbox_muted' };
  if (!fields.length || fields.some(key => !Object.hasOwn(columns, key) || typeof patch[key] !== 'boolean')) {
    throw { code: 'VALIDATION_ERROR', message: 'Pinned and muted settings must be true or false.' };
  }
  return db.transaction(async conn => {
    await conn.run(
      'UPDATE dm_members SET ' + fields.map(key => columns[key] + ' = ?').join(', ')
      + ' WHERE conversation_id = ? AND user_id = ?',
      [...fields.map(key => patch[key] ? 1 : 0), conversationId, userId]
    );
    const member = await conn.get('SELECT inbox_pinned, inbox_muted FROM dm_members WHERE conversation_id = ? AND user_id = ?',
      [conversationId, userId]);
    if (!member) throw { code: 'NOT_FOUND', message: 'Conversation not found.' };
    return shapePreferences(member);
  });
}

async function mutedMembers(conversationId) {
  const members = await db.all('SELECT user_id FROM dm_members WHERE conversation_id = ? AND inbox_muted = 1', [conversationId]);
  return new Set(members.map(member => String(member.user_id)));
}

module.exports = { shapePreferences, update, mutedMembers };
