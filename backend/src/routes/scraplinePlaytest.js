'use strict';

const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { fail, wrap } = require('../errors');

const mount = '/playtest/scrapline';
const cookie = 'trycord_scrapline_preview';
const lifetime = 10 * 60 * 1000;
const maxGrants = 500;
const rolePrefix = 'playtest.scrapline.tester.';
const userIdPattern = /^[A-Za-z0-9_-]{1,64}$/;

function create({ dir, auth, db, admin, platformRoles, clock = Date.now }) {
  // The tenant role does not live in admins: older callers treat any admins
  // row as privileged. No community role or client-supplied claim is consulted.
  const grants = new Map();
  const api = express.Router();
  const files = express.Router();
  function noCache(req, res, next) {
    res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    next();
  }
  api.use(noCache);
  files.use(noCache);
  async function eligible(id) {
    if (!userIdPattern.test(id || '')) return false;
    const user = await db.get('SELECT is_bot FROM users WHERE id = ?', [id]);
    if (!user || user.is_bot) return false;
    const role = await platformRoles.get(id);
    return platformRoles.allows(role, 'platform.admin') ||
      !!(await db.get('SELECT 1 FROM instance_settings WHERE `key` = ?', [rolePrefix + id]));
  }
  async function requirePlaytester(req, res, next) {
    try {
      if (!(await eligible(req.user.id))) return fail(res, 'PERMISSION_DENIED', 'Scrapline playtest access required', 403);
      next();
    } catch (error) { next(error); }
  }
  api.get('/status', auth, wrap(async (req, res) => {
    res.json({
      allowed: await eligible(req.user.id),
      canManage: platformRoles.allows(await platformRoles.get(req.user.id), 'platform.admin'),
    });
  }));
  api.put('/testers/:id', admin, wrap(async (req, res) => {
    const id = req.params.id;
    if (!userIdPattern.test(id)) return fail(res, 'VALIDATION_ERROR', 'Invalid Trycord account ID', 400);
    const target = await db.get('SELECT is_bot FROM users WHERE id = ?', [id]);
    if (!target || target.is_bot) return fail(res, 'NOT_FOUND', 'Human account not found', 404);
    await db.run(
      `INSERT ${db.ignoreKeyword} INTO instance_settings (` + '`key`, value, updated_at, updated_by) VALUES (?, ?, ?, ?)',
      [rolePrefix + id, 'true', new Date(clock()).toISOString(), req.user.id],
    );
    res.json({ userId: id, role: 'TESTER' });
  }));
  api.delete('/testers/:id', admin, wrap(async (req, res) => {
    const id = req.params.id;
    if (!userIdPattern.test(id)) return fail(res, 'VALIDATION_ERROR', 'Invalid Trycord account ID', 400);
    await db.run('DELETE FROM instance_settings WHERE `key` = ?', [rolePrefix + id]);
    res.status(204).end();
  }));
  api.get('/entry', auth, requirePlaytester, (_req, res) => {
    if (!dir) return fail(res, 'NOT_FOUND', 'Playtest unavailable', 404);
    res.json({ activity: 'scrapline', mode: 'playtest' });
  });
  api.post('/session', auth, requirePlaytester, (req, res) => {
    if (!dir) return fail(res, 'NOT_FOUND', 'Playtest unavailable', 404);
    const bearer = req.get('authorization');
    if (!bearer || !bearer.startsWith('Bearer ')) return fail(res, 'AUTH_REQUIRED', 'Sign in to Trycord first', 401);
    const time = clock();
    for (const [key, grant] of grants) if (grant.until <= time) grants.delete(key);
    if (grants.size >= maxGrants) return fail(res, 'RATE_LIMITED', 'Playtest busy; try again shortly', 429);
    const key = randomBytes(32).toString('hex');
    grants.set(key, { bearer, until: time + lifetime });
    res.cookie(cookie, key, { path: mount, httpOnly: true, secure: true, sameSite: 'strict', maxAge: lifetime });
    res.json({ path: mount + '/home/scrapline' });
  });
  files.use((req, res, next) => {
    if (!dir) return fail(res, 'NOT_FOUND', 'Playtest unavailable', 404);
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.sendStatus(405);
    const fragment = String(req.get('cookie') || '').split(';').map(x => x.trim())
      .find(x => x.startsWith(cookie + '='));
    const key = fragment?.slice(cookie.length + 1);
    const grant = grants.get(key);
    if (!grant || grant.until <= clock()) return fail(res, 'AUTH_REQUIRED', 'Open the playtest from Trycord first', 401);
    req.headers.authorization = grant.bearer;
    next();
  }, auth, requirePlaytester);
  if (dir) {
    const index = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    if (!/<base href="[^"]*">/i.test(index)) throw new Error('Invalid Scrapline client entry');
    files.get(['/', '/index.html', '/home/scrapline'], (_req, res) =>
      res.type('html').send(index.replace(/<base href="[^"]*">/i, '<base href="' + mount + '/">')));
    files.get('/backend.json', (_req, res) => res.json({}));
    files.use('/assets', express.static(path.join(dir, 'assets'), {
      dotfiles: 'deny', index: false, redirect: false, cacheControl: false, fallthrough: true,
    }));
  }
  files.use((_req, res) => res.sendStatus(404));
  return { api, files, mount };
}

module.exports = { create };
