// /api/reports — users file reports on content/users/servers. The reporter
// sees only their own contributions; the admin queue lives under /api/admin.
const express = require('express');
const auth = require('../middleware/auth');
const rateLimit = require('../middleware/ratelimit');
const { serviceError } = require('../errors');
const ts = require('../services/trustsafety');

const router = express.Router();

const submitBudget = rateLimit({ windowMs: 60000, max: 10, key: 'report-submit' });

// Preserve the existing community-report API. The ordinary Report buttons
// use the separate endpoint below so older instances fail closed, rather
// than silently sending a private report to a community queue.
router.post('/', auth, submitBudget, async (req, res) => {
  try {
    res.status(201).json(await ts.create(req.user.id, req.body || {}));
  } catch (e) { serviceError(res, e); }
});

router.post('/platform', auth, submitBudget, async (req, res) => {
  try {
    res.status(201).json(await ts.create(req.user.id, req.body || {}, { platformOnly: true }));
  } catch (e) { serviceError(res, e); }
});

router.get('/mine', auth, rateLimit({ windowMs: 60000, max: 30 }), async (req, res, next) => {
  try {
    res.json(await ts.mine(req.user.id));
  } catch (e) { next(e); }
});

module.exports = router;