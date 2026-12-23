// The diagnostics the operator asks for.
//
// Every subsystem is asked in its own terms whether it is healthy, and the
// answer is what it says. A subsystem that is configured but cannot prove
// itself says so; a subsystem that is switched off says that too. Nothing here
// reports a green tick because a setting was present.
//
// Administrative only, and audited: reading the diagnostics of an instance is
// an operator's business.

const express = require('express');
const adminGuard = require('../middleware/adminGuard');
const rateLimit = require('../middleware/ratelimit');
const { performance } = require('node:perf_hooks');
const diagnostics = require('../services/diagnostics');
const { wrap } = require('../errors');
const { createRestartController, SETTING } = require('../services/runtime-restart');
const disabledRestart = createRestartController();
const db = require('../db');
const { uuid, now } = require('../util');

const router = express.Router();
router.use(adminGuard);
const diagnosticLimit = rateLimit({ windowMs: 60000, max: 60 });
const resourceLimit = rateLimit({ windowMs: 60000, max: 60, key: 'admin-resource-metrics' });
// Polling the live dashboard must not exhaust the restart/diagnostics budget.
router.use((req,res,next) => (req.path === '/resources' || req.path === '/resources/' ? resourceLimit : diagnosticLimit)(req,res,next));

router.get('/', wrap(async (req, res) => {
  const report = await diagnostics.report();
  // Reading the diagnostics is an operator action, and it is written down.
  await require('../services/audit').record(
    req.user.id, 'read_diagnostics', 'instance', null,
    JSON.stringify({ overall: report.overall })
  ).catch(() => { /* the audit trail must never block the reading */ });
  res.json(report);
}));

// Live dashboard reads retain the first audit event per operator per minute.
// Ordinary explicit reads still audit every request. Bound the throttle in RAM;
// the same administrative guard and route rate limiter apply to both variants.
const liveAudit = new Map();
router.get('/resources', wrap(async (req, res) => {
  const snapshot = require('../services/runtime-metrics').snapshot();
  const live = req.query.live === '1';
  const actor = req.user.id, time = performance.now();
  if (!live || !liveAudit.has(actor) || time - liveAudit.get(actor) >= 60000) {
    if (live) {
      liveAudit.delete(actor);
      if (liveAudit.size >= 256) liveAudit.delete(liveAudit.keys().next().value);
      liveAudit.set(actor, time);
    }
    await require('../services/audit').record(actor, live ? 'read_resource_metrics_live' : 'read_resource_metrics', 'instance', null, null)
      .catch(() => { if (live && liveAudit.get(actor) === time) liveAudit.delete(actor); });
  }
  res.set('Cache-Control', 'no-store').json(snapshot);
}));

router.get('/restart', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await (req.app.locals.runtimeRestart || disabledRestart).refresh());
}));
router.put('/restart/policy', wrap(async (req, res) => {
  const controller = req.app.locals.runtimeRestart || disabledRestart;
  if (typeof req.body?.enabled !== 'boolean') throw {code:'VALIDATION_ERROR',message:'enabled must be a boolean'};
  const current = await controller.refresh();
  if (current.pending) throw {code:'CONFLICT',message:'Restart or shutdown already in progress.'};
  if (req.body.enabled && !current.supported) throw {code:'FEATURE_DISABLED',message:current.reason || 'A supported supervisor is required.'};
  const result = await require('../services/settings').save({[SETTING]: req.body.enabled}, req.user.id);
  if (!result.ok) throw {code:'VALIDATION_ERROR',message:result.problems.join('; ')};
  res.set('Cache-Control','no-store').json(await controller.refresh());
}));
router.post('/restart', wrap(async (req, res) => {
  const restart = req.app.locals.runtimeRestart || disabledRestart;
  const accepted = await restart.request(req.body?.confirmation, req.body?.nonce, () => require('../services/audit').record(
    req.user.id, 'request_backend_restart', 'instance', null, 'Confirmed backend restart'
  ));
  res.status(202).set('Cache-Control', 'no-store').json(accepted);
}));

module.exports = router;
