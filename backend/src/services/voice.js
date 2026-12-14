// Voice and video.
//
// This module owns every decision about who may speak: whether the instance has voice at
// all, whether this user is a member, whether they hold the permission, whether the
// channel is full, and whether they are banned. It also carries the Cloudflare
// transport - the calls that create a session on the SFU, move an SDP offer and close
// a track.
//
// The choice between the media providers is not made here. It is made in
// services/voice/adapters.js, which asks this module for the Cloudflare
// operations and services/voice-mesh.js for the mesh ones. Keeping the choice
// in one place is what lets an instance switch provider without a running call
// changing under it.
//
// A room is per-channel and outlives any one participant. A session is per-endpoint and
// belongs to the provider. The two are not the same thing, and the mapping between them
// lives in voice_participants.

const db = require('../db');
const { now, uuid } = require('../util');
const features = require('../features');
const permissions = require('./permissions');
const voiceConfig = require('./voice/config');

class SfuError extends Error {
  constructor(status, code, description) {
    super(description || code || 'the media server refused the request');
    this.name = 'SfuError';
    this.status = status;
    this.code = code;
  }
}

// The Cloudflare credentials, read at call time and never returned by any route.
//
// They used to be a module-level constant read from process.env once, which meant a
// credential saved in the configuration centre was ignored until the process restarted.
// Reading them from the configuration - which is rebuilt whenever settings are saved -
// makes the console authoritative, and keeps the secret out of a long-lived constant.
function credentials() {
  const cfg = voiceConfig.configuration('cloudflare');
  return {
    appId: cfg.appId,
    appSecret: cfg.resolved.appSecret.value,
    endpoint: String(cfg.endpoint || '').replace(/\/+$/, ''),
  };
}

// One authenticated call to the media server. The App Secret is sent here and nowhere
// else; a browser never sees it.
async function sfu(method, path, body) {
  const creds = credentials();
  const res = await fetch(creds.endpoint + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + creds.appSecret,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* a non-JSON body is treated as empty */ }

  if (!res.ok) {
    const err = json && json.error;
    throw new SfuError(
      res.status,
      (err && err.errorCode) || ('HTTP_' + res.status),
      (err && err.errorDescription) || text.slice(0, 200)
    );
  }
  return json;
}

const disabled = () => ({
  code: 'FEATURE_DISABLED',
  message: 'Voice and video are off on this instance.',
  status: 403,
});

// Is voice usable right now?
//
// The flag decides whether it can be, and a live probe decides whether it actually is.
// An instance whose credentials are wrong is broken, and finding that out at the first
// join is worse than finding it out when the console asks.
async function available() {
  const f = features.current;
  if (!f.voiceVideo.enabled) {
    return { available: false, reason: 'disabled', detail: 'Voice and video are off on this instance.' };
  }

  const provider = voiceConfig.selected();
  const missing = voiceConfig.missing(provider);
  if (missing.length) {
    return {
      available: false,
      reason: 'misconfigured',
      detail: 'Voice and video is on, but the ' + provider + ' provider is not ready.',
      problems: missing,
      provider,
    };
  }

  // The provider's own check, cached: this is asked by every client that
  // opens the application, and the answer is the same for all of them.
  const diagnostics = require('./voice/diagnostics');
  const check = await diagnostics.runCheck(provider);
  if (!check.ok) {
    return {
      available: false,
      reason: 'unreachable',
      detail: check.detail || 'The media path did not answer.',
      problems: [check.detail].filter(Boolean),
      provider,
    };
  }
  return { available: true, reason: check.degraded ? 'degraded' : 'ready', detail: check.degraded ? check.detail : '', provider };
}

// The permission question, asked of Trycord's own data rather than of the provider.
//
// CONNECT lets a user enter a voice channel; SPEAK lets them publish audio; VIDEO is the
// same for a camera; STREAM is the same for screen sharing, and the master flag has to
// permit it as well.
//
// The participant limit is the one of the provider that will carry the session. A room
// that is already running keeps the provider it started on, and that provider's limit
// is the one that applies to it.
async function authorizeVoice(channelId, userId, { screen = false, video = false, maxParticipants = null } = {}) {
  const f = features.current;
  if (!f.voiceVideo.enabled) return { ok: false, ...disabled() };

  const ch = await db.get('SELECT id, server_id, type FROM channels WHERE id = ?', [channelId]);
  if (!ch) return { ok: false, code: 'NOT_FOUND', message: 'Channel not found', status: 404 };
  if (ch.type !== 'voice' && ch.type !== 'stage') {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'That is not a voice channel.', status: 400 };
  }

  const member = await db.get(
    'SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ?',
    [ch.server_id, userId]
  );
  if (!member) {
    return { ok: false, code: 'NOT_A_MEMBER', message: 'You are not a member of this community.', status: 403 };
  }

  // hasPermission is the gate the rest of this package already uses, and it carries the
  // owner short-circuit and the role/override precedence with it. A caller that built its
  // own permission set would have to get both of those right a second time.
  const need = screen ? 'STREAM' : 'CONNECT';
  const canNeed = await permissions.hasPermission(userId, ch.server_id, need);
  if (!canNeed) {
    return { ok: false, code: 'PERMISSION_DENIED', message: 'You cannot connect to this channel.', status: 403 };
  }
  if (screen && !f.voiceVideo.screenSharing) {
    return { ok: false, code: 'FEATURE_DISABLED', message: 'Screen sharing is off on this instance.', status: 403 };
  }
  if (video && !await permissions.hasPermission(userId, ch.server_id, 'VIDEO')) {
    return { ok: false, code: 'PERMISSION_DENIED', message: 'You cannot send video in this channel.', status: 403 };
  }

  // A banned member is a non-member as far as the media server is concerned. The expiry is
  // honoured the way the membership service honours it, so a ban that has lapsed does not
  // keep someone out of a channel they are allowed to be in.
  const ban = await db.get(
    'SELECT expires_at FROM server_bans WHERE server_id = ? AND user_id = ?',
    [ch.server_id, userId]
  );
  if (ban && (!ban.expires_at || new Date(ban.expires_at).getTime() > Date.now())) {
    return { ok: false, code: 'BANNED', message: 'You are banned from this community.', status: 403 };
  }

  const room = await db.get('SELECT id FROM voice_rooms WHERE channel_id = ?', [channelId]);
  const inRoom = room
    ? await db.get('SELECT COUNT(*) AS n FROM voice_participants WHERE room_id = ? AND left_at IS NULL', [room.id])
    : { n: 0 };
  const limit = maxParticipants || voiceConfig.limit(voiceConfig.selected());

  if (inRoom.n >= limit) {
    return {
      ok: false,
      code: 'ROOM_FULL',
      message: `This channel is full (${limit} participants)`,
      status: 409,
    };
  }

  return { ok: true, channel: ch, roomId: room ? room.id : null };
}

// A voice channel gets a room when its first participant arrives.
//
// A channel has one room, and two people arriving at the same moment would
// both decide the room does not exist yet. The second insert is refused by
// the uniqueness that keeps one room per channel, and the refusal is read
// back as the room that the first insert made - so the race is a room, not
// a failed join.
async function ensureRoom(channelId, serverId) {
  const existing = await db.get('SELECT id FROM voice_rooms WHERE channel_id = ?', [channelId]);
  if (existing) return existing.id;

  const id = uuid();
  try {
    await db.run(
      'INSERT INTO voice_rooms (id, channel_id, server_id, created_at) VALUES (?, ?, ?, ?)',
      [id, channelId, serverId, now()]
    );
    return id;
  } catch (error) {
    const again = await db.get('SELECT id FROM voice_rooms WHERE channel_id = ?', [channelId]);
    if (again) return again.id;
    throw error;
  }
}

// A second join answers with the session that already exists, so a client retrying a
// join it already made does not create a second participant record.
async function liveSession(channelId, userId) {
  return db.get(
    'SELECT * FROM voice_participants WHERE channel_id = ? AND user_id = ? AND left_at IS NULL',
    [channelId, userId]
  );
}

// The participant row, and the row that says which provider carries it.
//
// The two are written together because they answer one question: who is in
// this channel, and what is carrying them.
//
// The row for a person in a channel is *one* row: the table allows one per
// person per channel, and the time they were there is on the row. So a
// rejoin updates the row and clears the time they left, rather than adding a
// second one.
//
// It used to look only for a row with no leaving time, which meant that a
// person who had left could not come back: the row was there, the insert was
// not, and the insert was refused by the very uniqueness that was meant to
// keep one row per person. The refusal came back as a duplicate key, and the
// join failed with it.
//
// And two joins at the same time - a double tap, a retry after a timeout -
// raced the same way: both read "no row", and the second insert was refused.
// The row the first one made is the row, so it is read back and brought up to
// date rather than the join failing with a duplicate key.
async function recordParticipant({ channelId, userId, roomId, sessionId, provider }) {
  const participantId = await writeParticipantRow({ channelId, userId, roomId, sessionId });
  await recordProviderSession(channelId, userId, provider);
  return participantId;
}

async function writeParticipantRow({ channelId, userId, roomId, sessionId }) {
  const update = async (id) => {
    await db.run(
      'UPDATE voice_participants SET room_id = ?, session_id = ?, joined_at = ?, left_at = NULL WHERE id = ?',
      [roomId, sessionId, now(), id]
    );
    return id;
  };

  const existing = await db.get(
    'SELECT id FROM voice_participants WHERE channel_id = ? AND user_id = ?',
    [channelId, userId]
  );
  if (existing) return update(existing.id);

  const participantId = uuid();
  try {
    await db.run(
      `INSERT INTO voice_participants (id, room_id, channel_id, user_id, session_id, joined_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [participantId, roomId, channelId, userId, sessionId, now()]
    );
    return participantId;
  } catch (error) {
    const again = await db.get(
      'SELECT id FROM voice_participants WHERE channel_id = ? AND user_id = ?',
      [channelId, userId]
    );
    if (!again || !db.isUniqueViolation(error)) throw error;
    return update(again.id);
  }
}

// Which provider carries each live session.
//
// A call does not change provider halfway through: the session it started on
// is the session it finishes on. This is the row that remembers it, and it is
// what lets a room that is already running keep its provider while the
// instance is configured to use another one.
async function recordProviderSession(channelId, userId, provider) {
  const update = async (id) => {
    await db.run(
      'UPDATE voice_provider_sessions SET provider = ?, joined_at = ?, left_at = NULL WHERE id = ?',
      [provider, now(), id]
    );
    return id;
  };

  const existing = await db.get(
    'SELECT id FROM voice_provider_sessions WHERE channel_id = ? AND user_id = ?',
    [channelId, userId]
  );
  if (existing) return update(existing.id);

  const id = uuid();
  try {
    await db.run(
      `INSERT INTO voice_provider_sessions (id, channel_id, user_id, provider, joined_at)
       VALUES (?, ?, ?, ?, ?)`,
      [id, channelId, userId, provider, now()]
    );
    return id;
  } catch (error) {
    // The same race as the participant row: the row the other join made is
    // the row.
    const again = await db.get(
      'SELECT id FROM voice_provider_sessions WHERE channel_id = ? AND user_id = ?',
      [channelId, userId]
    );
    if (!again || !db.isUniqueViolation(error)) throw error;
    return update(again.id);
  }
}

// The provider carrying the call in this channel, or null when nobody is in one.
async function providerOfRoom(channelId) {
  const row = await db.get(
    `SELECT provider FROM voice_provider_sessions
      WHERE channel_id = ? AND left_at IS NULL ORDER BY joined_at DESC LIMIT 1`,
    [channelId]
  );
  return row ? row.provider : null;
}

// The participant is gone: from the roster, and from the provider's count.
async function endParticipant(channelId, userId) {
  const row = await liveSession(channelId, userId);
  await db.run(
    'UPDATE voice_participants SET left_at = ? WHERE channel_id = ? AND user_id = ? AND left_at IS NULL',
    [now(), channelId, userId]
  );
  await db.run(
    'UPDATE voice_provider_sessions SET left_at = ? WHERE channel_id = ? AND user_id = ? AND left_at IS NULL',
    [now(), channelId, userId]
  );
  require('./voice/sketch').leaveVoice(channelId, userId);
  return row;
}

// The rows a previous run of the process left behind.
//
// The mesh keeps its rooms in memory, so a restart empties them; the database
// would otherwise still say the room is full and refuse every join.
async function clearStaleParticipants(channelId) {
  await db.run(
    'UPDATE voice_participants SET left_at = ? WHERE channel_id = ? AND left_at IS NULL',
    [now(), channelId]
  );
  await db.run(
    'UPDATE voice_provider_sessions SET left_at = ? WHERE channel_id = ? AND left_at IS NULL',
    [now(), channelId]
  );
}

// A session on the Cloudflare SFU.
async function createSession() {
  const created = await sfu('POST', `/apps/${encodeURIComponent(credentials().appId)}/sessions/new`);
  if (typeof created?.sessionId !== 'string' || !created.sessionId.trim()) {
    throw new SfuError(502, 'VOICE_PROVIDER_INVALID_RESPONSE', 'Cloudflare did not return a voice session.');
  }
  return created.sessionId;
}

// The provider has no "delete session" call: a session ends by closing its tracks, and
// that means knowing which tracks it has. An empty track list is a request that does
// nothing, not a way to end a session.
async function endSession(sessionId) {
  if (!sessionId) return { ok: true };

  try {
    const state = await sfu('GET', `/apps/${credentials().appId}/sessions/${sessionId}`);
    const local = (state.tracks || []).filter((t) => t.location === 'local' && t.mid !== undefined);
    if (!local.length) return { ok: true };

    await sfu('PUT', `/apps/${credentials().appId}/sessions/${sessionId}/tracks/close`, {
      tracks: local.map((t) => ({ mid: t.mid, location: 'local' })),
    });
    return { ok: true, closed: local.length };
  } catch (e) {
    // The provider failing is not a reason to keep a participant who has left. The
    // session expires on its own; a stale participant row would not.
    if (e instanceof SfuError && e.status === 404) return { ok: true };
    throw e;
  }
}

// Publish or subscribe, by relaying an SDP offer and taking an answer back.
//
// location decides direction: 'local' is this endpoint publishing, 'remote' is this
// endpoint receiving from a named publisher session.
async function negotiate({ sessionId, tracks, sessionDescription }) {
  if (!sessionId) throw new SfuError(400, 'NO_SESSION', 'a session id is required');

  const out = await sfu('POST', `/apps/${credentials().appId}/sessions/${sessionId}/tracks/new`, {
    tracks: tracks.map((t) => ({
      location: t.location || 'local',
      sessionId: t.sessionId,
      trackName: t.trackName,
      mid: t.mid,
    })),
    sessionDescription,
  });

  return {
    sessionDescription: out && out.sessionDescription,
    tracks: (out && out.tracks) || [],
    requiresAnswer: !!(out && out.sessionDescription && out.sessionDescription.type === 'offer'),
  };
}

async function answer({ sessionId, sessionDescription }) {
  if (!sessionId) throw new SfuError(400, 'NO_SESSION', 'a session id is required');
  await sfu('PUT', `/apps/${credentials().appId}/sessions/${sessionId}/renegotiate`, { sessionDescription });
  return { ok: true };
}

async function publishScreenShare({ sessionId }) {
  return negotiate({ sessionId, tracks: [{ location: 'local', trackName: 'screen' }] });
}

// The provider's own view of a session. "A media track marked active does not prove that
// packets are arriving" is the provider's warning, so this is resource state and not a
// speaking indicator: speaking is signalled by the clients, and the two are reported
// separately.
async function sessionState({ sessionId }) {
  if (!sessionId) return { tracks: [], dataChannels: [] };
  const out = await sfu('GET', `/apps/${credentials().appId}/sessions/${sessionId}`);
  return { tracks: (out && out.tracks) || [], dataChannels: (out && out.dataChannels) || [] };
}

// Moderation applied through the provider: close a participant's track. Trycord's own
// record of the action is written by the caller, because this module knows nothing about
// what a moderation action means.
async function closeTrack({ sessionId, mid }) {
  if (!sessionId || !mid) throw new SfuError(400, 'BAD_TARGET', 'a session and a track are required');
  await sfu('PUT', `/apps/${credentials().appId}/sessions/${sessionId}/tracks/close`, {
    tracks: [{ mid, location: 'local' }],
  });
  return { ok: true };
}

// The participants Trycord knows about, which is a different question from the ones the
// provider knows about.
async function participants(channelId, userId) {
  const ch = await db.get('SELECT server_id FROM channels WHERE id = ?', [channelId]);
  if (!ch) throw { code: 'NOT_FOUND', message: 'Channel not found', status: 404 };
  const member = await db.get(
    'SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ?',
    [ch.server_id, userId]
  );
  if (!member) throw { code: 'NOT_A_MEMBER', message: 'You are not a member', status: 403 };

  const rows = await db.all(
    `SELECT p.id, p.user_id, p.session_id, p.joined_at, p.muted, p.deafened,
       u.username, u.display_name, u.avatar_url
     FROM voice_participants p JOIN users u ON u.id = p.user_id
      WHERE p.channel_id = ? AND p.left_at IS NULL
      ORDER BY p.joined_at`,
    [channelId]
  );

  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url || null,
    sessionId: r.session_id,
    joinedAt: r.joined_at,
    muted: !!r.muted,
    deafened: !!r.deafened,
    speaking: false,
  }));
}

// This user's own mute and deafen state. A moderator forcing one is a different call.
async function setSelfState(channelId, userId, { muted, deafened }) {
  const sets = [];
  const params = [];
  if (muted !== undefined) { sets.push('muted = ?'); params.push(muted ? 1 : 0); }
  if (deafened !== undefined) { sets.push('deafened = ?'); params.push(deafened ? 1 : 0); }
  if (!sets.length) return { ok: true };

  params.push(channelId, userId);
  await db.run(
    `UPDATE voice_participants SET ${sets.join(', ')} WHERE channel_id = ? AND user_id = ? AND left_at IS NULL`,
    params
  );
  return { ok: true };
}

// A moderator forcing a participant's state, or disconnecting them. Permission is checked
// here rather than in the route, so a second entry point cannot become the one that
// forgot.
//
// The disconnect is recorded here and carried out by the caller, which is the one
// that knows which provider is carrying the session.
async function moderate(channelId, actorId, targetUserId, { mute, deafen, disconnect }) {
  const ch = await db.get('SELECT server_id FROM channels WHERE id = ?', [channelId]);
  if (!ch) throw { code: 'NOT_FOUND', message: 'Channel not found', status: 404 };

  const canMove = await permissions.hasPermission(actorId, ch.server_id, 'MOVE_MEMBERS');
  const canMute = await permissions.hasPermission(actorId, ch.server_id, 'MUTE_MEMBERS');
  if (!canMove && !canMute) {
    throw { code: 'PERMISSION_DENIED', message: 'You cannot moderate voice in this channel.', status: 403 };
  }

  const target = await db.get(
    'SELECT * FROM voice_participants WHERE channel_id = ? AND user_id = ? AND left_at IS NULL',
    [channelId, targetUserId]
  );
  if (!target) throw { code: 'NOT_FOUND', message: 'That person is not in this channel.', status: 404 };

  let sessionId = target.session_id;
  if (disconnect) {
    await db.run('UPDATE voice_participants SET left_at = ? WHERE id = ?', [now(), target.id]);
    require('./voice/sketch').leaveVoice(channelId, targetUserId);
    await db.run(
      'UPDATE voice_provider_sessions SET left_at = ? WHERE channel_id = ? AND user_id = ? AND left_at IS NULL',
      [now(), channelId, targetUserId]
    );
  } else {
    const sets = [];
    const params = [];
    if (mute !== undefined) { sets.push('muted = ?'); params.push(mute ? 1 : 0); }
    if (deafen !== undefined) { sets.push('deafened = ?'); params.push(deafen ? 1 : 0); }
    if (sets.length) {
      params.push(target.id);
      await db.run(`UPDATE voice_participants SET ${sets.join(', ')} WHERE id = ?`, params);
    }
  }

  await require('./audit').record(
    actorId, disconnect ? 'voice_disconnect' : 'voice_moderate', 'user', targetUserId, null
  );

  return { ok: true, disconnected: !!disconnect, sessionId };
}

// A stage channel's speaker list is separate from its audience: an audience member can
// connect and listen but cannot publish.
async function requestSpeak(channelId, userId) {
  const ch = await db.get('SELECT type FROM channels WHERE id = ?', [channelId]);
  if (!ch || ch.type !== 'stage') {
    throw { code: 'VALIDATION_ERROR', message: 'That is not a stage channel', status: 400 };
  }
  await db.run(
    'INSERT INTO voice_speak_requests (id, channel_id, user_id, created_at) VALUES (?, ?, ?, ?)',
    [uuid(), channelId, userId, now()]
  );
  return { ok: true };
}

// The people in a voice channel, with their names.
//
// The mesh keeps its rooms in memory and knows who is in them; the names are
// in the users table. This joins the two, so a client that asks who is in a
// room gets the names and not only the ids - a room that lists "Unknown" for
// everybody is a room nobody can recognise anyone in.
//
// The caller decides who may ask. The members list is a different question
// and is answered by the route that asks it.
async function occupants(channelId) {
  const rows = await db.all(
    `SELECT p.user_id, u.username, u.display_name, u.avatar_url, p.muted, p.deafened
       FROM voice_participants p JOIN users u ON u.id = p.user_id
      WHERE p.channel_id = ? AND p.left_at IS NULL
      ORDER BY p.joined_at`,
    [channelId]
  );
  return rows.map((row) => ({
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url || null,
    muted: !!row.muted,
    deafened: !!row.deafened,
  }));
}

// The people in every voice channel of a community, by channel id.
//
// One query for the whole community: the channel list is asked on every
// navigation, and a query per voice channel would be a round trip per room.
async function occupantsOf(serverId) {
  const rows = await db.all(
    `SELECT p.channel_id, p.user_id, u.username, u.display_name, u.avatar_url, p.muted
       FROM voice_participants p
       JOIN users u ON u.id = p.user_id
       JOIN channels c ON c.id = p.channel_id
      WHERE p.left_at IS NULL AND c.server_id = ? AND c.type IN ('voice', 'stage')
      ORDER BY p.joined_at`,
    [serverId]
  );
  const out = new Map();
  for (const row of rows) {
    if (!out.has(row.channel_id)) out.set(row.channel_id, []);
    out.get(row.channel_id).push({
      userId: row.user_id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url || null,
      muted: !!row.muted,
    });
  }
  return out;
}

module.exports = {
  available, authorizeVoice,
  participants, occupants, occupantsOf, setSelfState, moderate, requestSpeak,
  // The roster and the bookkeeping a session needs. The provider that carries a
  // session is remembered beside it, so a call finishes on the provider it
  // started on.
  ensureRoom, liveSession, recordParticipant, endParticipant, clearStaleParticipants,
  providerOfRoom, recordProviderSession,
  // The Cloudflare transport. The other providers have their own; the caller
  // chooses between them.
  createSession, endSession, negotiate, answer, publishScreenShare, sessionState, closeTrack,
};
