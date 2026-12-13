const express = require('express');
const multer = require('multer');
const auth = require('../middleware/auth');
const rateLimit = require('../middleware/ratelimit');
const { fail, serviceError } = require('../errors');
const db = require('../db');
const { visibleChannel, uuid } = require('../util');
const { hasChannelPermission } = require('../services/permissions');
const privacy = require('../services/privacy');
const { cleanFilename } = require('../services/uploads/detect');
const { MAX_MUSIC_BYTES, detectMusic } = require('../services/music-codec');

const router = express.Router();
router.use((_req, res, next) => { privateResponse(res); next(); });
router.use(auth);
const limit = (max, key) => rateLimit({ windowMs: 60000, max, key });
const tables = { channel: 'channel_music', profile: 'profile_music' };
const allowedMime = new Set(['audio/wav', 'audio/mpeg']);
async function authority(req) {
  const { scope, owner } = req.params;
  if (scope === 'channel') {
    const channel = await visibleChannel(owner, req.user.id);
    if (!channel) return null;
    // Voice-room tracks also require the same admission permission as joining.
    if (['voice', 'stage'].includes(channel.type) &&
      !await hasChannelPermission(req.user.id, channel.server_id, channel.id, 'CONNECT')) return null;
    return { table: tables.channel, owner: channel.id,
      canManage: await hasChannelPermission(req.user.id, channel.server_id, channel.id, 'MANAGE_CHANNELS') };
  }
  if (scope === 'profile') {
    const subject = await db.get(
      `SELECT u.id FROM users u WHERE u.id = ? AND NOT EXISTS (
        SELECT 1 FROM account_deletion_requests r WHERE r.user_id = u.id AND r.status IN ('DELETION_PROCESSING', 'DELETED')
      )`, [owner]);
    if (!subject || !(await privacy.canViewProfile(req.user.id, subject.id)).allowed) return null;
    return { table: tables.profile, owner: subject.id, canManage: subject.id === req.user.id };
  }
  return null;
}
function authorize(manage = false) {
  return async (req, res, next) => {
    try {
      const grant = await authority(req);
      if (!grant) return fail(res, 'NOT_FOUND', 'Music is not available here.');
      if (manage && !grant.canManage) return fail(res, 'FORBIDDEN', 'You cannot change music here.', 403);
      req.musicScope = grant;
      next();
    } catch (e) { serviceError(res, e); }
  };
}
function musicUpload(req, res, next) {
  const max = Math.min(MAX_MUSIC_BYTES, require('../features').current.maxUploadBytes || MAX_MUSIC_BYTES);
  const parser = multer({ storage: multer.memoryStorage(), limits: { fileSize: max, files: 1, fields: 0, parts: 2 } }).single('file');
  parser(req, res, err => {
    if (err?.code === 'LIMIT_FILE_SIZE') return fail(res, 'PAYLOAD_TOO_LARGE', 'This track exceeds the upload limit.', 413);
    if (err || !req.file) return fail(res, 'VALIDATION_ERROR', 'Choose one audio file.');
    next();
  });
}
function privateResponse(res) {
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Content-Type-Options', 'nosniff');
}
function shape(row) {
  return row ? { revision: row.revision, filename: row.filename, contentType: row.content_type, sizeBytes: Number(row.size_bytes) } : null;
}

router.get('/:scope/:owner', limit(120, 'music-meta'), authorize(), async (req, res) => {
  try {
    const { table, owner, canManage } = req.musicScope;
    const track = await db.get(`SELECT revision, filename, content_type, size_bytes FROM ${table} WHERE owner_id = ?`, [owner]);
    privateResponse(res);
    res.json({ track: shape(track), canManage });
  } catch (e) { serviceError(res, e); }
});

router.get('/:scope/:owner/audio/:revision', limit(24, 'music-audio'), authorize(), async (req, res) => {
  try {
    const { table, owner } = req.musicScope;
    const row = await db.get(`SELECT content_type, size_bytes, content FROM ${table} WHERE owner_id = ? AND revision = ?
      AND size_bytes BETWEEN 1 AND ?`, [owner, req.params.revision, MAX_MUSIC_BYTES]);
    if (!row || !allowedMime.has(row.content_type) || !Buffer.isBuffer(row.content) ||
      row.content.length !== Number(row.size_bytes) || row.content.length > MAX_MUSIC_BYTES) {
      return fail(res, 'NOT_FOUND', 'This track is no longer available.');
    }
    privateResponse(res);
    res.set({ 'Content-Type': row.content_type, 'Content-Length': String(row.content.length),
      'Content-Disposition': 'attachment', 'Cross-Origin-Resource-Policy': 'same-site' });
    res.end(row.content);
  } catch (e) { serviceError(res, e); }
});
router.put('/:scope/:owner', auth.requireVerified, limit(8, 'music-write'), authorize(true), musicUpload, authorize(true), async (req, res) => {
  try {
    const { table, owner } = req.musicScope;
    const content = req.file.buffer;
    const max = Math.min(MAX_MUSIC_BYTES, require('../features').current.maxUploadBytes || MAX_MUSIC_BYTES);
    if (content.length > max) return fail(res, 'PAYLOAD_TOO_LARGE', 'This track exceeds the upload limit.', 413);
    const mime = detectMusic(content);
    if (!mime) return fail(res, 'VALIDATION_ERROR', 'Choose a valid MP3 or PCM WAV audio file.', 415);
    const revision = uuid();
    const filename = cleanFilename(req.file.originalname);
    const columns = ['owner_id', 'revision', 'filename', 'content_type', 'size_bytes', 'content'];
    // Track data is bounded and owned by the row; account/channel deletion removes it.
    await db.upsert(table, columns, [owner, revision, filename, mime, content.length, content], ['owner_id'],
      Object.fromEntries(columns.slice(1).map(column => [column, db.newRef(column)])));
    privateResponse(res);
    res.json({ track: shape({ revision, filename, content_type: mime, size_bytes: content.length }), canManage: true });
  } catch (e) { serviceError(res, e); }
});
router.delete('/:scope/:owner', auth.requireVerified, limit(8, 'music-write'), authorize(true), async (req, res) => {
  try {
    const { table, owner } = req.musicScope;
    await db.run(`DELETE FROM ${table} WHERE owner_id = ?`, [owner]);
    privateResponse(res);
    res.status(204).end();
  } catch (e) { serviceError(res, e); }
});

module.exports = router;
