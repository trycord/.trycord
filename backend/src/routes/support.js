const express = require('express');
const auth = require('../middleware/auth');
const adminGuard = require('../middleware/adminGuard');
const rateLimit = require('../middleware/ratelimit');
const { serviceError } = require('../errors');
const tickets = require('../services/support');

const router = express.Router();
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
const limit = rateLimit({ windowMs: 60_000, max: 120, key: 'support-reads' });
const writes = rateLimit({ windowMs: 60_000, max: 12, key: 'support-writes' });
const readStaff = adminGuard.permission('platform.support.view');
const writeStaff = adminGuard.permission('platform.support.manage');

function route(handler, status = 200) {
  return async (req, res) => {
    try { res.status(status).json(await handler(req)); }
    catch (error) { serviceError(res, error); }
  };
}
function filters(req) {
  const offset = Number(req.query.offset);
  return { status: req.query.status, offset: Number.isSafeInteger(offset) ? Math.min(20_000, Math.max(0, offset)) : 0 };
}
router.get('/tickets', auth, limit, route(req => tickets.list(req.user.id, filters(req))));
router.post('/tickets', auth, writes, route(req => tickets.create(req.user.id, req.body || {}), 201));
router.get('/tickets/:id', auth, limit, route(req => tickets.detail(req.params.id, req.user.id)));
router.post('/tickets/:id/replies', auth, writes, route(req => tickets.update(req.params.id, req.user.id, req.body || {})));

router.get('/staff/tickets', readStaff, limit, route(req => tickets.list(null, filters(req))));
router.get('/staff/tickets/:id', readStaff, limit, route(req => tickets.detail(req.params.id, null)));
router.post('/staff/tickets/:id/replies', writeStaff, writes, route(req => tickets.update(req.params.id, null, req.body || {})));

module.exports = router;
