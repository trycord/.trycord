'use strict';

const db = require('../db');
const rules = require('./communityRules');

const MAX_CARDS = 3;
const MAX_FIELDS = 6;
const MAX_TEXT = 2500;
const KIND = 'bot-card';

function invalid(message, code = 'VALIDATION_ERROR', status = 400) {
  throw Object.assign(new Error(message), { code, status });
}
const allowedObject = (value, names) => value && typeof value === 'object'
  && !Array.isArray(value) && Object.keys(value).every(key => names.includes(key));

function copy(value, limit, label) {
  if (typeof value !== 'string' || value.length > limit || !value.trim() ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) {
    invalid(label + ' must be nonempty plain text with at most ' + limit + ' characters.');
  }
  return value.trim();
}

function normalize(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_CARDS) invalid('Send one to three embed cards.');
  let count = 0;
  const cards = [];
  for (const value of raw) {
    if (!allowedObject(value, ['title', 'description', 'fields'])) invalid('Embed cards only accept title, description and fields.');
    const card = {};
    if (Object.hasOwn(value, 'title')) card.title = copy(value.title, 128, 'Embed title');
    if (Object.hasOwn(value, 'description')) card.description = copy(value.description, 1000, 'Embed description');
    if (Object.hasOwn(value, 'fields')) {
      if (!Array.isArray(value.fields) || value.fields.length > MAX_FIELDS) invalid('An embed card may have up to six fields.');
      card.fields = value.fields.map(field => {
        if (!allowedObject(field, ['name', 'value'])) invalid('An embed field only accepts name and value.');
        return { name: copy(field.name, 80, 'Embed field name'), value: copy(field.value, 240, 'Embed field value') };
      });
    }
    const parts = cardText(card);
    if (!parts.length) invalid('Each embed card needs a title, description, or field.');
    count += parts.reduce((sum, item) => sum + item.length, 0);
    if (count > MAX_TEXT) invalid('Embeds must contain at most 2,500 characters in total.');
    cards.push(card);
  }
  return cards;
}

function cardText(card) {
  return [card.title, card.description, ...(card.fields || []).flatMap(field => [field.name, field.value])].filter(Boolean);
}

function shape(cards) { return cards.map(card => ({ kind: KIND, ...card })); }

// Card sends preserve community post rules. Existing text-only paths are
// intentionally unchanged, and no card field is passed to the preview resolver.
async function checkPost(channel, userId, content, cards) {
  if (channel.type !== 'text') invalid('Embed cards can only be sent in a text channel.');
  const terms = await rules.checkTerms(channel.server_id, [content, ...cards.flatMap(cardText)].join('\n'));
  if (!terms.ok) invalid(terms.reason, 'BLOCKED_TERM');
  const slow = await rules.checkSlowMode(channel, userId);
  if (!slow.ok) invalid(slow.reason, 'SLOW_MODE', 429);
}

// Run immediately before the text+cards transaction writes. Refuse enrollment
// and rekey states as well as finalized encryption; never infer plaintext on a
// lookup error. The legacy bot-text path keeps its existing behavior.
async function checkEncryption(conn, channelId) {
  if (await conn.get('SELECT 1 FROM e2ee_group_sessions WHERE id=?', [channelId])
      || await conn.get('SELECT 1 FROM e2ee_group_keys WHERE conversation_id=? LIMIT 1', [channelId])) {
    invalid('An application cannot post an embed into an encrypted conversation.', 'E2EE_VALIDATION_ERROR');
  }
}

async function insert(conn, messageId, cards) {
  await conn.run('INSERT INTO message_bot_cards (message_id, cards) VALUES (?, ?)', [messageId, JSON.stringify(cards)]);
}

async function listForMessages(messageIds) {
  const ids = messageIds.slice(0, 100);
  if (!ids.length) return new Map();
  const rows = await db.all('SELECT b.message_id,b.cards FROM message_bot_cards b'
    + ' JOIN messages m ON m.id=b.message_id JOIN users u ON u.id=m.author_id AND u.is_bot=1'
    + ' WHERE b.message_id IN (' + ids.map(() => '?').join(',') + ')', ids);
  const out = new Map();
  for (const row of rows) {
    try { out.set(row.message_id, shape(normalize(JSON.parse(row.cards)))); }
    catch { /* an invalid retained row is not a renderable card */ }
  }
  return out;
}

module.exports = { normalize, shape, checkPost, checkEncryption, insert, listForMessages };
