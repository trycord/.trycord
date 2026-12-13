const express = require('express');
const auth = require('../middleware/auth');
const rateLimit = require('../middleware/ratelimit');
const { resolveServer, requireOwner } = require('../middleware/serverAccess');
const { fail, serviceError } = require('../errors');
const templates = require('../services/communityTemplates');

const publicRoutes = express.Router();
const ownerRoutes = express.Router({ mergeParams: true });
const marketEnabled = () => require('../features').current.communityDiscovery;
function requireMarket(req, res, next) {
  if (!marketEnabled()) return fail(res, 'FEATURE_DISABLED', 'Public templates are disabled on this instance.', 403);
  next();
}
publicRoutes.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
// Private file import does not expose a public directory or listing, so it
// remains available to authenticated accounts with public discovery disabled.
publicRoutes.post('/import/preview', auth, rateLimit({ windowMs: 60000, max: 30, key: 'community-template-import-preview' }), (req, res) => {
  try { res.json(templates.importPreview(req.body?.raw)); }
  catch (error) { serviceError(res, error); }
});
publicRoutes.post('/import', auth, auth.requireVerified, rateLimit({ windowMs: 60000, max: 10, key: 'community-template-import-create' }), async (req, res) => {
  try { res.status(201).json(await templates.importTemplate(req.user, req.body)); }
  catch (error) { serviceError(res, error); }
});
publicRoutes.use(requireMarket);
ownerRoutes.use(auth, resolveServer, requireOwner, (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

publicRoutes.get('/', rateLimit({ windowMs: 60000, max: 100 }), async (req, res, next) => {
  try { res.json(await templates.list(req.query)); } catch (error) { next(error); }
});
publicRoutes.get('/:id/download', rateLimit({ windowMs: 60000, max: 60 }), async (req, res) => {
  try {
    const template = await templates.download(req.params.id);
    res.attachment('trycord-community-template.json').json(template);
  } catch (error) { serviceError(res, error); }
});
publicRoutes.post('/:id/use', auth, auth.requireVerified, rateLimit({ windowMs: 60000, max: 10 }), async (req, res) => {
  try { res.status(201).json(await templates.useTemplate(req.params.id, req.user, req.body)); }
  catch (error) { serviceError(res, error); }
});
ownerRoutes.get('/', rateLimit({ windowMs: 60000, max: 40 }), async (req, res) => {
  try { res.json({ ...(await templates.manage(req.server.id, req.user.id)), marketEnabled: marketEnabled() }); }
  catch (error) { serviceError(res, error); }
});
ownerRoutes.put('/', requireMarket, auth.requireVerified, rateLimit({ windowMs: 60000, max: 10 }), async (req, res) => {
  try { res.json(await templates.publish(req.server.id, req.user.id, req.body)); }
  catch (error) { serviceError(res, error); }
});
ownerRoutes.delete('/', auth.requireVerified, rateLimit({ windowMs: 60000, max: 10 }), async (req, res) => {
  try { res.json(await templates.unpublish(req.server.id, req.user.id)); }
  catch (error) { serviceError(res, error); }
});

module.exports = { publicRoutes, ownerRoutes };
