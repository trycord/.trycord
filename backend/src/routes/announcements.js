// Instance-wide notices. Existing announcements stay signed-in-only unless an
// administrator explicitly publishes their exact contents to the public site.
const express = require('express');
const { randomUUID, createHash } = require('node:crypto');
const db = require('../db');
const auth = require('../middleware/auth');
const adminGuard = require('../middleware/adminGuard');
const { fail } = require('../errors');
const { now } = require('../util');
const router = express.Router();
const LEVELS = new Set(['info', 'warning', 'critical']);
const MAX_BODY = 500;

function safePath(value) {
  if (typeof value !== 'string' || value.length > 512 || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(value)) return null;
  try { return new URL(value, 'https://trycord.invalid').origin === 'https://trycord.invalid' ? value : null; }
  catch { return null; }
}
function fingerprint(row) {
  return createHash('sha256').update(JSON.stringify([row.body, row.level, row.link_label || null, row.link_href || null, row.expires_at || null])).digest('hex');
}
function isPublic(row) {
  return !!row.fingerprint && row.fingerprint === fingerprint(row);
}
function shape(row) {
  return {
    id: row.id, body: row.body, level: row.level, linkLabel: safePath(row.link_href) ? row.link_label || null : null,
    linkHref: safePath(row.link_href), active: !!row.active, createdAt: row.created_at,
    updatedAt: row.updated_at || null, expiresAt: row.expires_at || null,
    showOnHomepage: isPublic(row),
  };
}
const SELECT = 'SELECT a.*, p.fingerprint FROM announcements a LEFT JOIN announcement_publications p ON p.announcement_id = a.id';
const LIVE = SELECT + ' WHERE a.active = 1 AND (a.expires_at IS NULL OR a.expires_at > ?)';
const BY_ID = SELECT + ' WHERE a.id = ?';

// Never turn a malformed legacy expiry into an indefinitely published notice.
function isLive(row) {
  return !!row.active && (!row.expires_at || (Number.isFinite(Date.parse(row.expires_at)) && Date.parse(row.expires_at) > Date.now()));
}
router.get('/public', async (_req, res, next) => {
  try {
    const rows = await db.all(LIVE + ' AND p.fingerprint IS NOT NULL ORDER BY a.created_at DESC', [now()]);
    // No author, internal settings, inactive notices or private copy. Content
    // consent is checked on every read so a rollback/edit cannot expose it.
    res.set('Cache-Control', 'no-store').json(rows.filter(row => isLive(row) && isPublic(row)).slice(0, 20).map(row => {
      const item = shape(row);
      return { id: item.id, body: item.body, level: item.level, linkLabel: item.linkLabel, linkHref: item.linkHref, expiresAt: item.expiresAt };
    }));
  } catch (e) { next(e); }
});

router.get('/', auth, async (_req, res, next) => {
  try {
    const rows = await db.all(LIVE + ' ORDER BY a.created_at DESC', [now()]);
    res.set('Cache-Control', 'no-store').json(rows.filter(isLive).map(shape));
  } catch (e) { next(e); }
});
router.get('/capabilities', adminGuard, (_req, res) => res.set('Cache-Control', 'no-store').json({ showOnHomepage: true }));
router.get('/all', adminGuard, async (_req, res, next) => {
  try {
    const rows = await db.all(SELECT + ' ORDER BY a.created_at DESC');
    res.set('Cache-Control', 'no-store').json(rows.map(shape));
  } catch (e) { next(e); }
});

function readInput(body) {
  if (!body || typeof body.body !== 'string') return { err: 'announcement text is required' };
  const text = body.body.trim();
  if (!text) return { err: 'announcement text is required' };
  if (text.length > MAX_BODY) return { err: 'announcement is too long' };
  const level = String(body.level || 'info').toLowerCase();
  if (!LEVELS.has(level)) return { err: 'level must be info, warning or critical' };
  const href = String(body.linkHref || '').trim();
  if (href && !safePath(href)) return { err: 'link must be a same-instance relative path starting with /' };
  const label = String(body.linkLabel || '').trim();
  let expiresAt = null;
  if (body.expiresAt) {
    if (typeof body.expiresAt !== 'string' || !Number.isFinite(Date.parse(body.expiresAt))) return { err: 'expiry must be a valid date and time' };
    expiresAt = new Date(body.expiresAt).toISOString();
  }
  if ('showOnHomepage' in body && typeof body.showOnHomepage !== 'boolean') return { err: 'showOnHomepage must be boolean' };
  return { value: { body: text, level, linkHref: href || null, linkLabel: href ? (label || 'Open').slice(0, 64) : null, expiresAt } };
}
async function setPublication(t, id, publish) {
  await t.run('DELETE FROM announcement_publications WHERE announcement_id = ?', [id]);
  if (publish) {
    const row = await t.get('SELECT * FROM announcements WHERE id = ?', [id]);
    await t.run('INSERT INTO announcement_publications (announcement_id, fingerprint) VALUES (?, ?)', [id, fingerprint(row)]);
  }
}

router.post('/', adminGuard, async (req, res, next) => {
  try {
    const { err, value } = readInput(req.body);
    if (err) return fail(res, 'VALIDATION_ERROR', err);
    const id = randomUUID();
    const row = await db.transaction(async t => {
      await t.run('INSERT INTO announcements (id, body, level, link_label, link_href, active, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)',
        [id, value.body, value.level, value.linkLabel, value.linkHref, req.user.id, now(), value.expiresAt]);
      if (req.body.showOnHomepage === true) await setPublication(t, id, true);
      return t.get(BY_ID, [id]);
    });
    res.status(201).json(shape(row));
  } catch (e) { next(e); }
});
router.patch('/:id', adminGuard, async (req, res, next) => {
  try {
    const id = String(req.params.id || '');
    const body = req.body || {};
    const contentKeys = ['body', 'level', 'linkHref', 'linkLabel', 'expiresAt'];
    const contentChanged = contentKeys.some(key => Object.hasOwn(body, key));
    if ('showOnHomepage' in body && typeof body.showOnHomepage !== 'boolean') return fail(res, 'VALIDATION_ERROR', 'showOnHomepage must be boolean');
    if ('active' in body && typeof body.active !== 'boolean') return fail(res, 'VALIDATION_ERROR', 'active must be boolean');
    const result = await db.transaction(async t => {
      const existing = await t.get(BY_ID, [id]);
      if (!existing) return { missing: true };
      const patch = {};
      if ('active' in body) patch.active = body.active ? 1 : 0;
      if (contentChanged || body.showOnHomepage === true) {
        const merged = {
          body: 'body' in body ? body.body : existing.body,
          level: 'level' in body ? body.level : existing.level,
          linkHref: 'linkHref' in body ? body.linkHref : existing.link_href,
          linkLabel: 'linkLabel' in body ? body.linkLabel : existing.link_label,
          expiresAt: 'expiresAt' in body ? body.expiresAt : existing.expires_at,
        };
        const { err, value } = readInput(merged);
        if (err) return { err };
        Object.assign(patch, { body: value.body, level: value.level, link_href: value.linkHref, link_label: value.linkLabel, expires_at: value.expiresAt });
      }
      if (!Object.keys(patch).length && !('showOnHomepage' in body)) return { err: 'nothing to update' };
      patch.updated_at = now();
      const cols = Object.keys(patch);
      await t.run('UPDATE announcements SET ' + cols.map(c => c + ' = ?').join(', ') + ' WHERE id = ?', cols.map(c => patch[c]).concat(id));
      // Edits by old clients that don't include an explicit audience decision
      // revoke public publishing. Retiring/reactivating unchanged copy keeps it.
      if ('showOnHomepage' in body || contentChanged) await setPublication(t, id, body.showOnHomepage === true);
      return { row: await t.get(BY_ID, [id]) };
    });
    if (result.missing) return fail(res, 'NOT_FOUND', 'announcement not found');
    if (result.err) return fail(res, 'VALIDATION_ERROR', result.err);
    res.json(shape(result.row));
  } catch (e) { next(e); }
});
router.delete('/:id', adminGuard, async (req, res, next) => {
  try {
    const id = String(req.params.id || '');
    const existing = await db.get('SELECT id FROM announcements WHERE id = ?', [id]);
    if (!existing) return fail(res, 'NOT_FOUND', 'announcement not found');
    await db.run('DELETE FROM announcements WHERE id = ?', [id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});
module.exports = router;
