// The conversation list, and opening one conversation.
//
// listMine is the one query in the codebase that had to be rewritten rather than moved.
// It used to cost three round trips per conversation; it now costs three in total,
// whatever the count:
//
//   one membership query with index-backed scalar subqueries for peer id, latest message
//   id and unread count, then
//   two batched lookups - users and messages - issued together.
//
// The reason it is in its own file is that this shape is the answer to "how do I list N
// things that each need three related values". It is worth being able to point at.

const db = require('../../db');
const e2ee = require('../e2ee');
const { publicPeer, visibleConversation, shape } = require('./conversation');
const { history } = require('./history');
const groups = require('./groups');
const { shapePreferences } = require('./preferences');

// Pinned chats first, then the most recently active conversations.
async function listMine(userId) {
  const memberships = await db.all(
    `SELECT m.*, c.updated_at, c.created_at AS conv_created, c.name AS conv_name,
       c.avatar_url AS conv_avatar, c.owner_id AS conv_owner,
       (SELECT COUNT(*) FROM dm_members cm WHERE cm.conversation_id = m.conversation_id) AS member_count,
       (SELECT om.user_id FROM dm_members om
         WHERE om.conversation_id = m.conversation_id AND om.user_id != ? LIMIT 1) AS peer_id,
       (SELECT dm.id FROM dm_messages dm
         WHERE dm.conversation_id = m.conversation_id
         ORDER BY dm.created_at DESC, dm.id DESC LIMIT 1) AS last_id,
       (SELECT COUNT(*) FROM dm_messages um
         WHERE um.conversation_id = m.conversation_id AND um.author_id != ?
           AND (m.last_read_at IS NULL OR um.created_at > m.last_read_at)) AS unread_n
     FROM dm_members m JOIN dm_conversations c ON c.id = m.conversation_id
     WHERE m.user_id = ?`,
    [userId, userId, userId]
  );
  if (!memberships.length) return [];

  const peerIds = [...new Set(memberships.map((m) => m.peer_id).filter(Boolean))].slice(0, 500);
  const lastIds = [...new Set(memberships.map((m) => m.last_id).filter(Boolean))].slice(0, 500);
  const [peerRows, lastRows] = await Promise.all([
    peerIds.length
      ? db.all(
        // The picture and the kind come with the person. A conversation
        // list that shows a name and no face is a list of strangers.
        `SELECT id, username, display_name, created_at, avatar_url, is_bot
           FROM users WHERE id IN (${peerIds.map(() => '?').join(',')})`,
        peerIds
      )
      : [],
    lastIds.length
      ? db.all(
        `SELECT dm.*, u.username AS author_name, u.display_name AS author_display,
                u.avatar_url AS author_avatar, u.banner_url AS author_banner, u.is_bot AS author_is_bot
         FROM dm_messages dm JOIN users u ON u.id = dm.author_id
         WHERE dm.id IN (${lastIds.map(() => '?').join(',')})`,
        lastIds
      )
      : [],
  ]);

  const peers = {};
  for (const p of peerRows) peers[String(p.id)] = p;
  const lasts = {};
  for (const l of lastRows) lasts[String(l.id)] = l;

  const out = memberships.map((m) => {
    const last = (m.last_id && lasts[String(m.last_id)]) || null;
    // The preview of the last message in the list. An encrypted message is
    // an envelope: the list shows that it is one and no more, because the
    // server has nothing else to show.
    const preview = last ? e2ee.readMessageBody(last.content) : null;
    // A conversation of more than two people is a group, and a group is shown
    // by its name. The peer of a one-to-one conversation is unchanged, so a
    // client that knows nothing about groups still works.
    const group = Number(m.member_count || 0) > 2 || !!m.conv_name;
    return shape(
      {
        id: m.conversation_id,
        created_at: m.conv_created,
        // A conversation sorts by its latest message, not by when the row was touched -
        // otherwise the first message in a dormant chat floats it to the top.
        updated_at: last ? last.created_at : m.updated_at,
      },
      group ? null : publicPeer((m.peer_id && peers[String(m.peer_id)]) || null),
      last ? {
        id: last.id,
        content: preview.content,
        encrypted: preview.encrypted,
        envelopes: preview.envelopes,
        createdAt: last.created_at,
        editedAt: last.edited_at || null,
        authorId: last.author_id,
        authorName: last.author_display || last.author_name,
      } : null,
      m.unread_n || 0,
      {
        name: m.conv_name || null,
        isGroup: group,
        memberCount: Number(m.member_count || 0),
        avatarUrl: m.conv_avatar || null,
        ownerId: m.conv_owner || null,
        role: m.role || 'member',
        ...shapePreferences(m),
      }
    );
  });
  out.sort((a, b) => Number(b.pinned) - Number(a.pinned)
    || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return out;
}

// Everything needed to open a chat: peer, members' read positions (which drive Seen
// receipts) and the latest page of history.
async function detail(userId, conversationId, opts) {
  const seen = await visibleConversation(conversationId, userId);
  if (!seen) throw { code: 'NOT_A_MEMBER', message: 'Conversation not found' };
  // Peer, read positions and history are independent once membership is validated, so
  // they run concurrently rather than in sequence.
  const [peerRow, members, messages] = await Promise.all([
    db.get(
      `SELECT u.* FROM users u
       JOIN dm_members om ON om.user_id = u.id
       WHERE om.conversation_id = ? AND om.user_id != ? LIMIT 1`,
      [conversationId, userId]
    ),
    db.all(
      'SELECT user_id, last_read_at FROM dm_members WHERE conversation_id = ?',
      [conversationId]
    ),
    history(userId, conversationId, opts),
  ]);
  // The people in the conversation, and what they are called. A group is
  // shown by these, so they are part of the answer and not something the
  // client has to ask for separately.
  const people = await groups.members(conversationId);
  const group = groups.isGroup(seen.conv, people);
  const mine = people.find((person) => String(person.id) === String(userId));
  const myRole = mine ? mine.role : null;
  return {
    id: seen.conv.id,
    createdAt: seen.conv.created_at,
    updatedAt: seen.conv.updated_at,
    // A group has no single peer: naming one of its members as "the person
    // you are talking to" would be a lie about a group of five.
    peer: group ? null : publicPeer(peerRow),
    name: seen.conv.name || null,
    avatarUrl: seen.conv.avatar_url || null,
    ownerId: seen.conv.owner_id || null,
    isGroup: group,
    displayName: groups.displayName(seen.conv, people),
    memberCount: people.length,
    myRole,
    permissions: groups.permissions(myRole, group),
    ...shapePreferences(seen.member),
    people: people.map((person) => ({
      id: person.id, username: person.username, displayName: person.displayName,
      avatarUrl: person.avatarUrl || null, role: person.role,
    })),
    members: members.map((m) => ({ userId: m.user_id, lastReadAt: m.last_read_at })),
    messages,
  };
}

module.exports = { listMine, detail };
