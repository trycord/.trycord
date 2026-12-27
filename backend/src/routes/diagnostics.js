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
const { createStressController } = require('../services/runtime-stress');
const disabledStress = createStressController({ draining: () => true });
const stressReadLimit = rateLimit({ windowMs: 60000, max: 90, key: 'stress-read' });
const stressActionLimit = rateLimit({ windowMs: 60000, max: 8, key: 'stress-start' });
const stressStopLimit = rateLimit({ windowMs: 60000, max: 30, key: 'stress-stop' });
const db = require('../db');
const { uuid, now } = require('../util');

const systemMonitor = require('../services/system-monitor');
const {createSmpController} = require('../services/smp-control');
const smpController = createSmpController();
const systemReadLimit = rateLimit({windowMs:60000,max:36,key:'system-monitor-read'});
const smpReadLimit = rateLimit({windowMs:60000,max:24,key:'smp-status-read'});
const smpActionLimit = rateLimit({windowMs:60000,max:12,key:'smp-action'});

const smpManageReadLimit=rateLimit({windowMs:60000,max:30,key:'smp-manage-read'});
const smpManageWriteLimit=rateLimit({windowMs:60000,max:10,key:'smp-manage-write'});
const router = express.Router();
router.use(adminGuard);
const diagnosticLimit = rateLimit({ windowMs: 60000, max: 60 });
const resourceLimit = rateLimit({ windowMs: 60000, max: 60, key: 'admin-resource-metrics' });
// Polling the live dashboard must not exhaust the restart/diagnostics budget.
router.use((req,res,next) => (req.path.startsWith('/stress-test') || req.path.startsWith('/system-monitor')) ? next() : (req.path === '/resources' || req.path === '/resources/' ? resourceLimit : diagnosticLimit)(req,res,next));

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

router.get('/system-monitor', systemReadLimit, wrap(async (req,res) => {
  res.set('Cache-Control','no-store').json(await systemMonitor.snapshot());
}));
router.get('/system-monitor/smp', smpReadLimit, wrap(async (req,res) => {
  res.set('Cache-Control','no-store').json(await (req.app.locals.smpController || smpController).status());
}));
router.post('/system-monitor/smp', smpActionLimit, wrap(async (req,res) => {
  const result=await (req.app.locals.smpController || smpController).act(req.body,details=>require('../services/audit').record(req.user.id,'manage_trycord_smp','instance',null,JSON.stringify(details)));
  res.status(202).set('Cache-Control','no-store').json(result);
}));

router.get('/system-monitor/smp/manage/:kind',smpManageReadLimit,wrap(async(req,res)=>{
  res.set('Cache-Control','no-store').json(await (req.app.locals.smpController||smpController).readManagement(req.params.kind,req.query.id));
}));
router.post('/system-monitor/smp/manage/:kind',smpManageWriteLimit,wrap(async(req,res)=>{
  const result=await (req.app.locals.smpController||smpController).manage(req.params.kind,req.body,details=>require('../services/audit').record(req.user.id,'manage_trycord_smp','instance',null,JSON.stringify(details)));
  res.set('Cache-Control','no-store').json(result);
}));

const stress = req => req.app.locals.runtimeStress || disabledStress;
router.get('/stress-test', stressReadLimit, wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store').json(stress(req).status());
}));
router.post('/stress-test', stressActionLimit, wrap(async (req, res) => {
  const result = await stress(req).start(req.body, details => require('../services/audit').record(
    req.user.id, 'start_local_stress_test', 'instance', null, JSON.stringify(details)
  ));
  res.status(202).set('Cache-Control', 'no-store').json(result);
}));
router.post('/stress-test/stop', stressStopLimit, wrap(async (req, res) => {
  // Stop first: an audit outage may never prevent the emergency stop.
  const result = stress(req).stop(req.body?.id);
  await require('../services/audit').record(req.user.id, 'stop_local_stress_test', 'instance', null, null).catch(() => {});
  res.set('Cache-Control', 'no-store').json(result);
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
