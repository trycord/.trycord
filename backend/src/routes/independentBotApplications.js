'use strict';

const router = require('express').Router();
const auth = require('../middleware/auth');
const rateLimit = require('../middleware/ratelimit');
const { wrap } = require('../errors');
const apps = require('../services/developer/independentBotApplications');

router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
  next();
});
// Install links are shareable, not bearer credentials. Only a signed-in
// person may see destination choices or consent for a community.
router.use(auth);
router.use(rateLimit({ windowMs: 60000, max: 90, key: 'independent-app-review' }));
const change = rateLimit({ windowMs: 60000, max: 25, key: 'independent-app-change' });

router.get('/', wrap(async (req, res) => res.json(await apps.list(req.user.id))));
router.post('/', change, auth.requireVerified, wrap(async (req, res) =>
  res.status(201).json(await apps.create(req.user.id, req.body || {}))));
router.get('/install/:code', wrap(async (req, res) =>
  res.json(await apps.preview(req.user.id, req.params.code))));
router.post('/install/:code/accept', change, auth.requireVerified, wrap(async (req, res) =>
  res.status(201).json(await apps.install(req.user.id, req.params.code, req.body || {}))));
router.delete('/installations/:id', change, wrap(async (req, res) =>
  res.json(await apps.remove(req.user.id, req.params.id))));
router.get('/:id', wrap(async (req, res) => res.json(await apps.detail(req.user.id, req.params.id))));
router.patch('/:id', change, auth.requireVerified, wrap(async (req, res) =>
  res.json(await apps.setInstallEnabled(req.user.id, req.params.id, req.body?.installEnabled))));
router.post('/:id/rotate', change, auth.requireVerified, wrap(async (req, res) =>
  res.json(await apps.rotate(req.user.id, req.params.id))));

module.exports = router;
