'use strict';
const { randomUUID } = require('node:crypto');
const { verifyPm2 } = require('./pm2-restart-proof');
const RESTART_EXIT = 75;
const CONFIRMATION = 'restart backend';
const SETTING = 'runtime.dashboard_restart';

function supervisorPolicy(env) {
  const requested = env.TRYCORD_SELF_RESTART;
  if (requested === 'pm2' && env.PM2_HOME && /^\d+$/.test(env.NODE_APP_INSTANCE || env.pm_id || '')) return 'pm2';
  if (requested === 'systemd' && /^[a-f0-9]{32}$/i.test(env.INVOCATION_ID || '')) return 'systemd';
  return null;
}
async function inspectSupervisor(script, env = process.env) {
  const requested = env.TRYCORD_SELF_RESTART;
  if (requested && requested !== 'pm2' && requested !== 'systemd') return { supervisor: null, reason: 'Remote restarts are disabled by the host configuration.' };
  if (requested === 'systemd' && supervisorPolicy(env) === 'systemd') return { supervisor: 'systemd', reason: null };
  if (!requested || requested === 'pm2') {
    if (await verifyPm2(script, { env })) return { supervisor: 'pm2', reason: null };
  }
  return { supervisor: null, reason: 'No eligible supervisor confirmed this process can restart. PM2 must be online, manage this exact backend, automatically restart it, and permit exit code 75. Other supervisors require host configuration.' };
}
function createRestartController({ supervisor = null, restart = null, schedule = setTimeout, isDraining = () => false, inspect = null, enabled = () => true } = {}) {
  const nonce = randomUUID();
  let pending = false, inspecting = null, reason = null;
  const status = () => {
    const supported = !!supervisor && typeof restart === 'function', isEnabled = typeof restart === 'function' && enabled();
    return { available: supported && isEnabled, supported, enabled: isEnabled, pending: pending || isDraining(), supervisor, reason: supported ? null : reason, nonce: supported && isEnabled ? nonce : null };
  };
  async function refresh() {
    if (inspect && typeof restart === 'function') {
      if (!inspecting) inspecting = Promise.resolve().then(inspect).then(value => {
        supervisor = value.supervisor; reason = value.reason;
      }).catch(() => { supervisor = null; reason = 'Supervisor verification failed.'; }).finally(() => { inspecting = null; });
      await inspecting;
    }
    return status();
  }
  async function request(confirmation, expectedNonce, audit) {
    await refresh();
    if (!status().available) throw {code:'FEATURE_DISABLED',message:'Backend restart is disabled. Enable supervised restarts in Maintenance after supervisor verification.'};
    if (confirmation !== CONFIRMATION) throw {code:'VALIDATION_ERROR',message:'Explicit confirmation is required to restart the backend.'};
    if (expectedNonce !== nonce) throw {code:'CONFLICT',message:'Backend changed since restart status was read. Reload the page before confirming.'};
    if (pending || isDraining()) throw {code:'CONFLICT',message:'Backend restart or shutdown already in progress.'};
    pending = true;
    try { await audit(); } catch { pending = false; throw {code:'CONFLICT',message:'Restart not scheduled: the audit record could not be saved.'}; }
    if (isDraining()) { pending = false; throw {code:'CONFLICT',message:'Backend shutdown already in progress.'}; }
    schedule(() => {
      if (!inspect) { if (!isDraining()) restart(); else pending = false; return; }
      // A host may stop or reconfigure its supervisor after the initial check.
      void refresh().then(current => {
        if (current.available && !isDraining()) restart();
        else pending = false;
      });
    }, 750);
    return {...status(), nonce: null};
  }
  return { status, refresh, request };
}
module.exports = { RESTART_EXIT, CONFIRMATION, SETTING, supervisorPolicy, inspectSupervisor, createRestartController };
