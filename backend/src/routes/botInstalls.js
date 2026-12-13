'use strict';

const express = require('express');
const auth = require('../middleware/auth');
const rateLimit = require('../middleware/ratelimit');
const { wrap } = require('../errors');
const installs = require('../services/developer/botInstalls');

const router = express.Router();
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
  next();
});
// This is always a person’s session, never a developer credential.
router.use(auth);
router.use(rateLimit({ windowMs: 60000, max: 90, key: 'bot-install-review' }));
const change = rateLimit({ windowMs: 60000, max: 25, key: 'bot-install-change' });
router.get('/applications/:appId/invites', wrap(async (req, res) => {
  res.json(await installs.listInvites(req.user.id, req.params.appId));
}));
router.post('/applications/:appId/invites', change, auth.requireVerified, wrap(async (req, res) => {
  res.status(201).json(await installs.createInvite(req.user.id, req.params.appId, req.body || {}));
}));
router.delete('/applications/:appId/invites/:id', change, wrap(async (req, res) => {
  await installs.revokeInvite(req.user.id, req.params.appId, req.params.id);
  res.json({ ok: true });
}));
router.get('/applications/:appId/installations', wrap(async (req, res) => {
  res.json({ installations: await installs.listSource(req.user.id, req.params.appId) });
}));
router.post('/applications/:appId/installations/:id/rotate', change, auth.requireVerified, wrap(async (req, res) => {
  res.json(await installs.rotate(req.user.id, req.params.appId, req.params.id));
}));
router.get('/communities/:serverId', wrap(async (req, res) => {
  res.json({ installations: await installs.listTarget(req.user.id, req.params.serverId) });
}));
router.delete('/installations/:id', change, wrap(async (req, res) => {
  await installs.remove(req.user.id, req.params.id);
  res.json({ ok: true });
}));
router.get('/:code', wrap(async (req, res) => res.json(await installs.preview(req.user.id, req.params.code))));
router.post('/:code/accept', change, auth.requireVerified, wrap(async (req, res) => {
  res.status(201).json({ installation: await installs.accept(req.user.id, req.params.code, req.body || {}) });
}));

module.exports = router;
